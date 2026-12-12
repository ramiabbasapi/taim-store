import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { registerCurrentUserSession } from "@/lib/auth-session";

/** يستقبل ?code=... (قالب Supabase الافتراضي أو تسجيل Google لاحقاً) ويحوّله إلى جلسة. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const code = sp.get("code");
  const next = safeNext(sp.get("next"));
  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) {
      if (await registerCurrentUserSession(sb)) redirect(next);
      await sb.auth.signOut({ scope: "local" });
      redirect("/login?error=session");
    }
  }
  redirect("/login?error=link");
}
