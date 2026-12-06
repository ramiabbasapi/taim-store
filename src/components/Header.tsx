import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { signOut } from "@/app/(auth)/actions";

export async function Header() {
  let user = null as { id: string } | null, balance: number | null = null, name = "TAIM STORE";
  try {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser(); user = data.user;
    if (user) { const { data: p } = await sb.from("profiles").select("balance").eq("id", user.id).single(); balance = p ? Number(p.balance) : null; }
    const { data: s } = await sb.from("settings").select("value").eq("key", "store_name").maybeSingle(); if (s?.value) name = s.value;
  } catch { /* بيئة غير مهيأة بعد */ }
  return (
    <header className="flex flex-wrap items-center gap-3 border-b-[1.5px] border-line bg-panel px-5 py-3">
      <Link href="/" className="text-xl font-bold" dir="ltr">{name}</Link>
      <nav className="flex flex-1 gap-4 text-muted">
        <Link href="/products">المنتجات</Link>
      </nav>
      {user ? (
        <div className="flex items-center gap-3">
          <Link href="/account/wallet" className="rounded-full border-[1.5px] border-line px-4 py-1 text-acc">{balance?.toFixed(2)} $</Link>
          <form action={signOut}><button className="text-muted">خروج</button></form>
        </div>
      ) : (
        <div className="flex gap-3"><Link href="/login">دخول</Link><Link href="/register" className="text-acc">حساب جديد</Link></div>
      )}
    </header>
  );
}
