import { createClient } from '@supabase/supabase-js';
import { checkProviderOrder, executeProviderOrder } from './provider-adapter.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Worker requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const idleMs = Math.max(1000, Number(process.env.WORKER_IDLE_MS) || 5000);
const leaseSeconds = Math.max(60, Number(process.env.WORKER_LEASE_SECONDS) || 180);
let stopping = false;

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

  const fail = async (message, ambiguous = true, retryable = false) => {
    const { error } = await db.rpc('fail_provider_job', {
      p_queue_id: job.queue_id, p_lock_token: job.lock_token,
      p_error: message, p_retryable: retryable, p_ambiguous: ambiguous, p_retry_delay_seconds: Math.min(3600, 30 * (2 ** Math.max(0, job.attempt - 1))),
    });
    if (error) throw error;
  };

  try {
    const { data: queueState, error: queueReadError } = await db.from('provider_queue').select('external_ref,poll_attempts,max_poll_attempts').eq('id', job.queue_id).single();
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
      const { data } = await db.from('provider_products').select('id,external_sku,external_name').eq('id', providerProductId).maybeSingle();
      providerProduct = data;
    }

    const result = queueState.external_ref
      ? await checkProviderOrder({ provider, order, product: order.products, providerProduct, externalRef: queueState.external_ref })
      : await executeProviderOrder({ provider, order, product: order.products, providerProduct });
    await logProvider({ providerId: provider.id, orderId: order.id, ok: result.outcome === 'completed', ...result });
    if (result.outcome === 'completed') {
      const { error } = await db.rpc('complete_provider_job', { p_queue_id: job.queue_id, p_lock_token: job.lock_token, p_external_ref: result.externalRef });
      if (error) throw error;
    } else if (result.outcome === 'pending') {
      const { error } = await db.rpc('defer_provider_job', { p_queue_id: job.queue_id, p_lock_token: job.lock_token, p_external_ref: result.externalRef, p_delay_seconds: result.pollDelaySeconds || 30 });
      if (error) throw error;
    } else if (result.outcome === 'failed') {
      await fail(result.error, false, false);
    } else {
      await fail(result.error, true, false);
    }
    await db.from('providers').update({
      connection_status: result.outcome === 'completed' ? 'ok' : result.outcome === 'pending' ? provider.connection_status : 'failed',
      last_checked_at: new Date().toISOString(), health_checked_at: new Date().toISOString(),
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

async function main() {
  console.log('TAIM STORE provider worker started');
  while (!stopping) {
    try {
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
