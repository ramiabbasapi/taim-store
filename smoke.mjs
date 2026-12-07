const base = (process.argv[2] || "").replace(/\/$/, "");
if (!/^https:\/\//i.test(base)) {
  console.error("Usage: node scripts/smoke.mjs https://your-production-domain");
  process.exit(2);
}
const checks = [
  { path: "/api/health", accept: r => r.status === 200, label: "liveness endpoint" },
  { path: "/api/health/ready", accept: r => r.status === 200, label: "Supabase readiness endpoint" },
  { path: "/", accept: r => r.status === 200, label: "home page" },
  { path: "/api/v1/catalog", accept: r => r.status === 401, label: "Merchant API rejects missing credentials" },
  { path: "/api/v1/orders", accept: r => r.status === 401, label: "Merchant orders API rejects missing credentials" },
];
let failed = false;
for (const check of checks) {
  try {
    const response = await fetch(`${base}${check.path}`, { redirect: "manual", signal: AbortSignal.timeout(15000) });
    const ok = check.accept(response);
    console.log(`${ok ? "PASS" : "FAIL"} ${check.label}: HTTP ${response.status}`);
    if (!ok) failed = true;
  } catch (e) {
    failed = true;
    console.log(`FAIL ${check.label}: ${e.message}`);
  }
}
if (failed) process.exit(1);
console.log("Smoke checks passed. These checks do not prove checkout, wallet, provider fulfillment, RLS or payment webhook correctness.");
