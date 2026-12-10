"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function BottomNav({ loggedIn, telegram }: { loggedIn: boolean; telegram: string | null }) {
  const path = usePathname();
  const items = loggedIn
    ? [["/", "⌂", "الرئيسية"], ["/account/wallet", "◉", "محفظتي"], [telegram || "/account/support", "◌", "التلجرام"], ["/account/notifications", "♢", "الإشعارات"], ["/account/orders", "▣", "طلباتي"]]
    : [["/", "⌂", "الرئيسية"], ["/login", "◉", "محفظتي"], ["/account/support", "◌", "التلجرام"], ["/login", "♢", "الإشعارات"], ["/login", "▣", "طلباتي"]];
  return (
    <nav aria-label="التنقل السريع" className="glass fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-line md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <ul className="mx-auto flex max-w-md justify-around">
        {items.map(([href, icon, label], index) => {
          const on = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={`${href}-${index}`}>
              <Link href={href} aria-current={on ? "page" : undefined}
                className={`flex min-w-[64px] flex-col items-center gap-0.5 px-2 py-2 text-[11px] font-medium transition-colors ${on ? "text-acc" : "text-muted"}`}>
                <span className={`text-xl transition-transform ${on ? "-translate-y-0.5 scale-110" : ""}`} aria-hidden="true">{icon}</span>{label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
