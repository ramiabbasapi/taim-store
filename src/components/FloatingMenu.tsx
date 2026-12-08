"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/components/I18n";

export function FloatingMenu({ whatsapp, telegram }: { whatsapp: string | null; telegram: string | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="fab-wrap">
      {open && (
        <div className="fab-panel" role="menu" onClick={() => setOpen(false)}>
          <Link href="/account/support" role="menuitem"><Icon name="headset" color="#2dd4bf" size={19} />{t("الدعم الفني")}</Link>
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" role="menuitem"><Icon name="whatsapp" color="#4ade80" size={19} />{t("واتساب")}</a>}
          {telegram && <a href={telegram} target="_blank" rel="noopener noreferrer" role="menuitem"><Icon name="telegram" color="#38bdf8" size={19} />{t("تيليجرام")}</a>}
          <Link href="/products" role="menuitem"><Icon name="grid" color="#60a5fa" size={19} />{t("كل الخدمات")}</Link>
        </div>
      )}
      <button type="button" className="fab" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={t("القائمة السريعة")}><Icon name={open ? "close" : "dots"} size={22} /></button>
    </div>
  );
}
