import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationDir = path.join(root, 'supabase');
const expected = Array.from({ length: 27 }, (_, i) => String(i).padStart(3, '0'));
const entries = await readdir(migrationDir, { withFileTypes: true });
const migrations = entries
  .filter(entry => entry.isFile() && /^\d{3}_.+\.sql$/.test(entry.name))
  .map(entry => entry.name)
  .sort();
const errors = [];
const actualPrefixes = migrations.map(name => name.slice(0, 3));

for (const prefix of expected) {
  const matches = migrations.filter(name => name.startsWith(`${prefix}_`));
  if (matches.length !== 1) errors.push(`Expected exactly one migration ${prefix}_*.sql; found ${matches.length}`);
}
for (const prefix of actualPrefixes) {
  if (!expected.includes(prefix)) errors.push(`Unexpected migration prefix ${prefix}`);
}

for (const name of migrations) {
  const content = await readFile(path.join(migrationDir, name), 'utf8');
  if (!content.trim()) errors.push(`${name} is empty`);
  if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name)) errors.push(`${name} does not follow the migration filename convention`);
}

const requiredSqlTests = [
  'tests/013_rbac_privilege_escalation_guard.sql',
  'tests/014_merchant_api_quota.sql',
  'tests/015_financial_integrity.sql',
  'tests/016_provider_payment_methods.sql',
  'tests/018_favorites.sql',
  'tests/019_financial_operations.sql',
  'tests/020_stock_code_fulfillment.sql',
  'tests/021_legacy_rpc_security.sql',
  'tests/022_dynamic_checkout_recipient.sql',
  'tests/023_explicit_purchase_models.sql',
  'tests/024_provider_status_polling.sql',
  'tests/025_banner_duration_control.sql',
  'tests/026_provider_catalog_audit.sql',
];
for (const relative of requiredSqlTests) {
  try {
    const content = await readFile(path.join(migrationDir, relative), 'utf8');
    if (!content.trim()) errors.push(`${relative} is empty`);
  } catch {
    errors.push(`Missing SQL regression test: ${relative}`);
  }
}

if (errors.length) {
  console.error('Migration package verification FAILED:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Migration package verification passed: ${migrations.length} ordered migration files (000–${String(migrations.length-1).padStart(3, '0')}) and ${requiredSqlTests.length} SQL regression test files found.`);
console.log('This is a repository consistency check only; it does not inspect the live Supabase migration history or execute SQL.');
