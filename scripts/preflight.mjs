const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SITE_URL"];
const errors = [];
for (const name of required) if (!process.env[name]?.trim()) errors.push(`${name} is missing`);
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "SITE_URL"]) {
  const value = process.env[name];
  if (!value) continue;
  try {
    const u = new URL(value);
    if (process.env.NODE_ENV === "production" && u.protocol !== "https:") errors.push(`${name} must use HTTPS in production`);
    if (u.username || u.password || u.search || u.hash) errors.push(`${name} must be a clean origin/base URL without credentials, query or fragment`);
  } catch { errors.push(`${name} is not a valid URL`); }
}
if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  errors.push("Service role key must not equal the public anon key");
if (errors.length) {
  console.error("TAIM STORE production preflight FAILED:");
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
console.log("TAIM STORE environment preflight passed. This checks environment shape only; it does not verify Supabase migrations, credentials, RLS, OAuth, payment providers or Railway deployment.");
