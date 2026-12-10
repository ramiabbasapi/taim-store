"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/I18n";

type NavItem = { href: string; icon: string; label: string; external?: boolean };

export function BottomNav({ loggedIn, telegram }: { loggedIn: boolean; telegram: string | null }) {
  const path = usePathname();
  const t = useT();
  const supportHref = telegram || (loggedIn ? "/account/support" : "/about#contact");
  const supportLabel = telegram ? "التلجرام" : "الدعم";
  const items: NavItem[] = [
    { href: "/", icon: "⌂", label: "الرئيسية" },
    { href: loggedIn ? "/account/wallet" : "/login", icon: "◉", label: "محفظتي" },
    { href: supportHref, icon: "◌", label: supportLabel, external: Boolean(telegram) },
    { href: loggedIn ? "/account/notifications" : "/login", icon: "♢", label: "الإشعارات" },
    { href: loggedIn ? "/account/orders" : "/login", icon: "▣", label: "طلباتي" },
  ];
  return (
    <nav aria-label="التنقل السريع" className="bottom-nav glass fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-line md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <ul className="mx-auto flex max-w-md justify-around">
        {items.map((item, index) => {
          const on = !item.external && (item.href === "/" ? path === "/" :
            item.href === "/account/wallet" ? path === "/account/wallet" || (path.startsWith("/account/wallet/") && !path.startsWith("/account/wallet/deposit")) :
            path === item.href || path.startsWith(item.href + "/"));
          const className = `flex min-w-[64px] flex-col items-center gap-0.5 px-2 py-2 text-[11px] font-medium transition-colors ${on ? "text-acc" : "text-muted"}`;
          return (
            <li key={`${item.href}-${index}`}>
              {item.external ? (
                <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
                  <span className="text-xl" aria-hidden="true">{item.icon}</span>{t(item.label)}
                </a>
              ) : (
                <Link href={item.href} aria-current={on ? "page" : undefined} className={className}>
                  <span className={`text-xl transition-transform ${on ? "-translate-y-0.5 scale-110" : ""}`} aria-hidden="true">{item.icon}</span>{item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
