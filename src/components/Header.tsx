import Link from "next/link";
import { signOut } from "@/app/(auth)/actions";
import { BrandMark } from "@/components/auth/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getViewer } from "@/lib/viewer";
import { getSettings } from "@/lib/settings";

const money = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);

function Search({ className = "" }: { className?: string }) {
  return (
    <form action="/products" role="search" className={`relative ${className}`}>
      <input name="q" type="search" placeholder="ابحث عن لعبة أو خدمة…" aria-label="بحث"
        className="h-11 w-full rounded-full border-[1.5px] border-line bg-panel pe-4 ps-11 text-[15px] text-ink placeholder:text-muted focus:border-acc focus:outline-none" />
      <button className="absolute start-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full" aria-label="بحث">🔍</button>
    </form>
  );
}

export async function Header({ theme }: { theme: "dark" | "light" }) {
  const [v, s] = await Promise.all([getViewer(), getSettings()]);
  const name = s.store_name || s.store_name_en || "TAIM STORE";
  return (
    <header className="glass sticky top-0 z-40 border-b-[1.5px] border-line">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-bold" dir="ltr">
          <BrandMark size={34} /><span className="hidden sm:inline">{name}</span>
        </Link>
        <nav className="ms-3 hidden items-center gap-1 text-[15px] font-medium text-muted md:flex">
          <Link href="/" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الرئيسية</Link>
          <Link href="/products" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">المنتجات</Link>
          {v?.canAdmin && <Link href="/admin" className="rounded-lg px-3 py-1.5 font-semibold text-acc hover:bg-panel">الإدارة</Link>}
          {v && <Link href="/account/orders" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">طلباتي</Link>}
        </nav>
        <Search className="mx-2 hidden flex-1 md:block md:max-w-md" />
        <div className="ms-auto flex items-center gap-2 md:ms-0">
          <ThemeToggle initial={theme} />
          {v ? (
            <>
              <Link href="/account/wallet" className="flex h-[42px] items-center gap-2 rounded-xl border-[1.5px] border-line bg-panel px-3 text-sm font-bold text-acc hover:border-acc">
                <span aria-hidden="true">👛</span><span dir="ltr">${money(v.balance)}</span>
              </Link>
              <form action={signOut}><button className="icon-btn" aria-label="تسجيل الخروج" title="تسجيل الخروج"><span aria-hidden="true">🚪</span></button></form>
            </>
          ) : (
            <>
              <Link href="/login" className="hidden h-[42px] items-center rounded-xl px-3 text-[15px] font-semibold hover:text-acc sm:flex">دخول</Link>
              <Link href="/register" className="flex h-[42px] items-center rounded-xl bg-gradient-to-br from-acc2 to-acc px-4 text-[15px] font-bold text-white">حساب جديد</Link>
            </>
          )}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-3 md:hidden"><Search /></div>
    </header>
  );
}
