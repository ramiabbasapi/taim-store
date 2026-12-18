import { createClient } from '@supabase/supabase-js';
import { checkProviderOrder, executeProviderOrder } from './provider-adapter.mjs';
import { checkMegaOrder, executeMegaOrder } from './mega-api-adapter.mjs';
import { checkDhruOrder, executeDhruOrder } from './dhru-fusion-adapter.mjs';
import { checkAlzaeemOrder, executeAlzaeemOrder } from './alzaeem-api-adapter.mjs';
import { syncAlzaeemCatalog } from './alzaeem-catalog-sync.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Worker requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const idleMs = Math.max(1000, Number(process.env.WORKER_IDLE_MS) || 5000);
const leaseSeconds = Math.max(60, Number(process.env.WORKER_LEASE_SECONDS) || 180);
let stopping = false;
const catalogSyncIntervalMs = Math.max(5 * 60 * 1000, Number(process.env.ALZAEEM_CATALOG_SYNC_INTERVAL_MS) || 15 * 60 * 1000);
let lastAlzaeemCatalogSync = 0;

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; });

async function logProvider({ providerId, orderId, ok, durationMs, requestSummary, responseSummary, error, httpStatus }) {
  await db.from('provider_logs').insert({
    provider_id: providerId, order_id: orderId, action: 'place_order', ok,
    duration_ms: durationMs ?? null, http_status: httpStatus ?? null,
    request_summary: requestSummary || {}, response_summary: responseSummary || {},
    error: error ? String(error).slice(0, 1500) : null,
  });
}

async function processOne() {
  const { data: jobs, error: claimError } = await db.rpc('claim_provider_job');
  if (claimError) throw claimError;
  const job = jobs?.[0];
  if (!job) return false;

  const fail = async (message, ambiguous = true, retryable = false, retryDelaySeconds = null) => {
    const { error } = await db.rpc('fail_provider_job', {
      p_queue_id: job.queue_id, p_lock_token: job.lock_token,
      p_error: message, p_retryable: retryable, p_final_failure: !ambiguous, p_retry_delay_seconds: Number.isFinite(Number(retryDelaySeconds)) ? Math.max(10, Math.min(3600, Number(retryDelaySeconds))) : Math.min(3600, 30 * (2 ** Math.max(0, job.attempt - 1))),
    });
    if (error) throw error;
  };

  try {
    const { data: queueState, error: queueReadError } = await db.from('provider_queue').select('external_ref,request_idempotency_key,attempts').eq('id', job.queue_id).single();
    if (queueReadError || !queueState) throw new Error('Unable to load provider polling state');
    const { data: order, error: orderError } = await db.from('orders').select('*, products:products(id,name,provider_sku,provider_field_map,provider_product_id,required_fields,optional_fields), providers:providers(*)').eq('id', job.order_id).single();
    if (orderError || !order) throw new Error('Order or linked product not found');
    const provider = order.providers;
    if (!provider || !provider.active) {
      await fail('Provider missing or disabled; administrative review required', true, false);
      return true;
    }
    let providerProduct = null;
    const providerProductId = order.products?.provider_product_id;
    if (providerProductId) {
      const { data } = await db.from('provider_products').select('id,external_product_id,external_sku,external_name,raw_catalog,raw_meta,min_qty,max_qty').eq('id', providerProductId).maybeSingle();
      providerProduct = data;
    }

    let result;
    if (provider.adapter_code === 'dhru_fusion') {
      result = queueState.external_ref
        ? await checkDhruOrder({ provider, externalRef: queueState.external_ref })
        : await executeDhruOrder({ provider, order, product: order.products, providerProduct });
    } else if (provider.adapter_code === 'alzaeem_api') {
      result = queueState.external_ref
        ? await checkAlzaeemOrder({ provider, externalRef: queueState.external_ref, requestUuid: queueState.request_idempotency_key })
        : queueState.attempts > 1
          ? await (async () => {
              const lookup = await checkAlzaeemOrder({ provider, externalRef: null, requestUuid: queueState.request_idempotency_key });
              return lookup.outcome === 'not_found'
                ? executeAlzaeemOrder({ provider, order, product: order.products, providerProduct, requestUuid: queueState.request_idempotency_key })
                : lookup;
            })()
          : await executeAlzaeemOrder({ provider, order, product: order.products, providerProduct, requestUuid: queueState.request_idempotency_key });
    } else if (provider.adapter_code === 'mega_api') {
      result = queueState.external_ref
        ? await checkMegaOrder({ provider, externalRef: queueState.external_ref, requestUuid: queueState.request_idempotency_key })
        : queueState.attempts > 1
          ? await (async () => {
              const lookup = await checkMegaOrder({ provider, externalRef: null, requestUuid: queueState.request_idempotency_key });
              return lookup.outcome === 'not_found'
                ? executeMegaOrder({ provider, order, product: order.products, providerProduct, requestUuid: queueState.request_idempotency_key })
                : lookup;
            })()
          : await executeMegaOrder({ provider, order, product: order.products, providerProduct, requestUuid: queueState.request_idempotency_key });
    } else {
      result = queueState.external_ref
        ? await checkProviderOrder({ provider, order, product: order.products, providerProduct, externalRef: queueState.external_ref })
        : await executeProviderOrder({ provider, order, product: order.products, providerProduct });
    }
    await logProvider({ providerId: provider.id, orderId: order.id, ok: result.outcome === 'completed', ...result });
    if (result.outcome === 'completed') {
      const { error } = await db.rpc('complete_provider_job', { p_queue_id: job.queue_id, p_lock_token: job.lock_token, p_external_ref: result.externalRef });
      if (error) throw error;
    } else if (result.outcome === 'pending') {
      const { error } = await db.rpc('defer_provider_job', { p_queue_id: job.queue_id, p_lock_token: job.lock_token, p_external_ref: result.externalRef, p_delay_seconds: result.pollDelaySeconds || 30 });
      if (error) throw error;
    } else if (result.outcome === 'failed') {
      await fail(result.error, false, Boolean(result.retryable), result.retryDelaySeconds);
    } else {
      await fail(result.error, true, false);
    }
    await db.from('providers').update({
      connection_status: result.outcome === 'completed' ? 'ok' : result.outcome === 'pending' ? provider.connection_status : 'failed',
      last_checked_at: new Date().toISOString(),
      last_error: result.outcome === 'completed' || result.outcome === 'pending' ? null : result.error,
      consecutive_failures: result.outcome === 'completed' || result.outcome === 'pending' ? 0 : (provider.consecutive_failures || 0) + 1,
    }).eq('id', provider.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected worker error';
    try { await fail(message, true, false); } catch (queueError) { console.error('Unable to safely finalize claimed job:', queueError); }
    console.error(`Provider job ${job.queue_id} moved to manual review:`, message);
  }
  return true;
}


const telegramToken = process.env.TELEGRAM_BOT_TOKEN;

async function processTelegramNotification() {
  if (!telegramToken) return false;
  const { data: events, error } = await db.from('telegram_notification_outbox')
    .select('id,user_id,order_no,product_name,order_status,attempts')
    .is('sent_at', null).order('created_at', { ascending: true }).limit(5);
  if (error) throw error;
  if (!events?.length) return false;

  const statusLabels = {
    pending_confirmation: 'بانتظار تأكيد الطلب',
    queued: 'قيد الانتظار',
    processing: 'قيد التنفيذ',
    awaiting_response: 'بانتظار رد مزود الخدمة',
    completed: 'مكتمل بنجاح ✅',
    failed: 'تعذر تنفيذ الطلب',
    cancelled: 'ملغي',
    refunded: 'تم استرداد المبلغ',
    manual_review: 'يحتاج إلى مراجعة الدعم',
  };

  for (const event of events) {
    const { data: profile, error: profileError } = await db.from('profiles')
      .select('telegram_chat_id').eq('id', event.user_id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.telegram_chat_id) {
      await db.from('telegram_notification_outbox').update({
        sent_at: new Date().toISOString(),
        last_error: 'Telegram account was not linked when the event was processed',
      }).eq('id', event.id).is('sent_at', null);
      continue;
    }

    const message = [
      '🔔 إشعار من TAIM STORE',
      '',
      `رقم الطلب: ${event.order_no}`,
      `المنتج: ${event.product_name}`,
      `الحالة: ${statusLabels[event.order_status] || event.order_status}`,
      '',
      'يمكنك متابعة تفاصيل الطلب من صفحة «طلباتي» في المتجر.',
    ].join('\\n');

    try {
      const response = await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: profile.telegram_chat_id, text: message }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.description || 'Telegram send failed');
      await db.from('telegram_notification_outbox').update({
        sent_at: new Date().toISOString(), attempts: event.attempts + 1, last_error: null,
      }).eq('id', event.id).is('sent_at', null);
    } catch (sendError) {
      const attempts = event.attempts + 1;
      await db.from('telegram_notification_outbox').update({
        attempts,
        last_error: String(sendError).slice(0, 500),
        ...(attempts >= 5 ? { sent_at: new Date().toISOString() } : {}),
      }).eq('id', event.id).is('sent_at', null);
      console.error('Telegram notification delivery failed:', sendError);
    }
  }
  return true;
}

async function syncAlzaeemCatalogIfDue() {
  if (Date.now() - lastAlzaeemCatalogSync < catalogSyncIntervalMs) return false;
  lastAlzaeemCatalogSync = Date.now();
  const { data: providers, error } = await db.from('providers')
    .select('id,name,base_url,adapter_code,active,auth_type,secret_ref,headers_config,request_config')
    .eq('adapter_code', 'alzaeem_api').eq('active', true).limit(1);
  if (error) throw error;
  const provider = providers?.[0];
  if (!provider) return false;
  try {
    const result = await syncAlzaeemCatalog(db, provider);
    console.log('Alzaeem catalog sync completed:', JSON.stringify(result));
  } catch (error) {
    console.error('Alzaeem catalog auto-sync failed; previous catalog remains available:', error);
  }
  return true;
}

async function main() {
  console.log('TAIM STORE provider worker started');
  while (!stopping) {
    try {
      await syncAlzaeemCatalogIfDue();
      const { error: recoveryError } = await db.rpc('review_stale_provider_jobs', { p_age_seconds: leaseSeconds });
      if (recoveryError) throw recoveryError;
      const didWork = await processOne();
      if (!didWork) await new Promise(resolve => setTimeout(resolve, idleMs));
    } catch (error) {
      console.error('Worker loop error:', error);
      await new Promise(resolve => setTimeout(resolve, Math.max(idleMs, 10000)));
    }
  }
  console.log('TAIM STORE provider worker stopped');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
