import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const supabaseDir = path.join(root, 'supabase');
const migrationDir = path.join(supabaseDir, 'migrations');

const expected = [
  '20261210133704_20261210000100_core_identity_catalog.sql',
  '20261210133711_20261210000200_commerce_finance_fulfillment.sql',
  '20261210133712_20261210000300_integrations_support_admin.sql',
  '20261210133713_20261210000400_admin_financial_operations.sql',
  '20261210133715_20261210000500_application_compatibility_and_security.sql',
  '20261210135027_20261210000600_profile_privileges_and_rls_policy_cleanup.sql',
  '20261210135051_20261210000700_finish_rls_policy_cleanup.sql',
  '20261210232500_add_profile_preferred_currency.sql',
  '20261210234000_persist_signup_currency_in_profile.sql',
  '20261210235000_telegram_account_linking_and_order_notification_outbox.sql',
  '20261211000100_fix_usd_syp_exchange_rate.sql',
  '20261211000100_provider_logs_admin_insert_policy.sql',
  '20261211000200_admin_gift_balance_notification.sql',
  '20261211010000_provider_worker_queue_reliability.sql',
  '20261211020000_admin_list_provider_jobs.sql',
  '20261211132000_central_media_upload_permissions.sql',
  '20261211171000_products_manage_rls_and_provider_product_removal.sql',
  '20261212070212_enforce_single_active_user_session.sql',
  '20261213001911_disable_provider_api_and_fix_currency_checkout.sql',
  '20261213002409_atomic_stock_code_checkout_delivery.sql',
  '20261213002638_fix_stock_code_inventory_summary.sql',
  '20261213002728_disable_unpriced_eur_currency_until_rate_support.sql',
  '20261213002927_record_manual_order_completion_timestamp.sql',
  '20261213003250_enforce_minimum_checkout_amount_for_usd_wallet_precision.sql',
  '20261213003342_align_local_order_total_with_wallet_rounding.sql',
  '20261213041000_order_fulfillment_responses_and_wallet_history.sql',
  '20261213042500_add_product_short_descriptions.sql',
  '20261213043700_add_custom_fields_purchase_model.sql',
  '20261216124300_identity_verification_and_deposit_eligibility.sql',
  '20261216124318_identity_verification_profile_guard.sql',
  '20261216124330_identity_verification_file_path_regex_fix.sql',
  '20261216124345_identity_documents_staff_only_deletion.sql',
  '20261216124355_identity_verification_single_pending_request.sql',
  '20261216235320_professional_notifications_system.sql',
  '20261216235533_notifications_realtime_delivery.sql',
  '20261216235826_notification_submission_and_staff_alerts.sql',
  '20261217000010_restore_order_notification_response_persistence.sql',
  '20261217000020_optional_profile_avatars.sql',
  '20261217151454_add_product_availability_status.sql',
  '20261217151828_enforce_product_availability_on_checkout.sql',
  '20261218161630_alzaeem_allowed_quantity_checkout_guard.sql',
  '20261218170942_expand_quantity_columns_to_bigint.sql',
  '20261218171147_support_micro_unit_pricing_precision.sql',
];

const errors = [];
const migrations = (await readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort();
if (JSON.stringify(migrations) !== JSON.stringify(expected)) {
  errors.push('Migration directory does not exactly match the ordered, tracked migrations.');
  errors.push(`Found: ${migrations.join(', ') || '(none)'}`);
}

const rootEntries = await readdir(supabaseDir, { withFileTypes: true });
for (const entry of rootEntries) {
  if (entry.isFile() && /^\d{3}_.+\.sql$/.test(entry.name)) {
    errors.push(`Legacy root migration must not remain: supabase/${entry.name}`);
  }
  if (entry.isDirectory() && entry.name === 'bundles') {
    errors.push('Legacy supabase/bundles directory must not remain.');
  }
}

for (const name of expected) {
  try {
    const content = await readFile(path.join(migrationDir, name), 'utf8');
    if (!content.trim()) errors.push(`${name} is empty`);
    if (!/create\s+(table|policy|index|unique\s+index|or\s+replace\s+function)|alter\s+(table|publication)|update\s+|grant\s+|revoke\s+/i.test(content)) {
      errors.push(`${name} does not appear to contain schema changes`);
    }
  } catch {
    errors.push(`Missing migration: ${name}`);
  }
}

const requiredTests = [
  '001_schema_contract.sql',
  '002_financial_checkout_atomicity.sql',
  '003_order_responses_and_provider_fulfillment.sql',
  '004_identity_verification_and_deposit_eligibility.sql',
  '005_notifications_security_and_delivery.sql',
  '006_optional_profile_avatars.sql',
  '007_large_quantity_support.sql',
  '008_micro_unit_pricing_precision.sql',
];
for (const name of requiredTests) {
  try {
    const content = await readFile(path.join(supabaseDir, 'tests', name), 'utf8');
    if (!content.trim()) errors.push(`supabase/tests/${name} is empty`);
  } catch {
    errors.push(`Missing SQL regression test: supabase/tests/${name}`);
  }
}

if (errors.length) {
  console.error('Migration package verification FAILED:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Migration package verification passed: ${expected.length} tracked migrations and ${requiredTests.length} SQL regression tests.`);
console.log('This checks repository consistency; it does not apply SQL or replace live Supabase security/integration tests.');
