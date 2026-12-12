import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/account", "/admin", "/checkout", "/orders", "/favorites", "/support"];

export async function updateSession(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return res; // بيئة غير مهيأة: لا نكسر الصفحات العامة

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list: { name: string; value: string; options: CookieOptions }[]) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;

  if (user) {
    // session_id is a verified Supabase JWT claim, not a client-provided device identifier.
    const { data: claimsData } = await supabase.auth.getClaims();
    const sessionId = claimsData?.claims?.session_id;
    const { data: activeSession, error: sessionCheckError } = await supabase
      .from("user_active_sessions")
      .select("session_id")
      .eq("user_id", user.id)
      .maybeSingle();

    // Fail closed during a database outage: do not let an unchecked session reach the app.
    if (sessionCheckError) {
      return new NextResponse("تعذر التحقق من أمان الجلسة حالياً. يرجى تحديث الصفحة بعد قليل.", { status: 503 });
    }
    if (typeof sessionId !== "string" || !activeSession || activeSession.session_id !== sessionId) {
      await supabase.auth.signOut({ scope: "local" });
      const to = req.nextUrl.clone();
      to.pathname = "/login";
      to.search = "";
      to.searchParams.set("reason", "other-device");
      const redirectResponse = NextResponse.redirect(to);
      res.cookies.getAll().forEach(({ name, value, ...options }) => redirectResponse.cookies.set(name, value, options));
      return redirectResponse;
    }
  }

  if (!user && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const to = req.nextUrl.clone(); to.pathname = "/login"; to.searchParams.set("next", path);
    return NextResponse.redirect(to);
  }
  return res;
}
