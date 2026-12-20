"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

export function AdminNavigation({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav className="admin-nav" aria-label="قائمة الإدارة">
      {groups.map((group) => (
        <div className="admin-nav-group" key={group.title}>
          <span className="admin-nav-label">{group.title}</span>
          {group.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                prefetch={false}
                key={item.href}
                href={item.href}
                className={`admin-nav-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <span aria-hidden="true">{item.icon}</span>{item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
