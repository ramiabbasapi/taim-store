"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

type NavItem = { href: string; label: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

export function AdminNavigation({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const filteredGroups = useMemo(() => groups.map(group => ({ ...group, items: group.items.filter(item => `${item.label} ${item.href}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) })).filter(group => group.items.length > 0), [groups, query]);
  return (
    <nav className="admin-nav" aria-label="قائمة الإدارة">
      <label className="admin-nav-search"><span className="sr-only">البحث في لوحة التحكم</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="ابحث عن صفحة أو خدمة..." className="field w-full" /></label>
      {filteredGroups.length === 0 && <p className="px-3 py-4 text-xs text-muted">لا توجد صفحات مطابقة للبحث.</p>}
      {filteredGroups.map((group) => (
        <div className="admin-nav-group" key={group.title}>
          <span className="admin-nav-label">{group.title}</span>
          {group.items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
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
