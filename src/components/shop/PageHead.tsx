import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { getT } from "@/lib/i18n-server";

export async function PageHead({ title, icon, back = "/" }: { title: string; icon?: IconName; back?: string | null }) {
  const { t } = await getT();
  return (
    <div className="page-head">
      {back && <Link href={back} className="back" aria-label={t("رجوع")}><Icon name="back" size={18} /></Link>}
      <h1>{icon && <span className="ph-icon"><Icon name={icon} size={20} /></span>}{title}</h1>
    </div>
  );
}

export async function SearchPill({ q, cat, placeholder }: { q?: string; cat?: number | null; placeholder?: string }) {
  const { t } = await getT();
  return (
    <form action="/products" className="search-pill" role="search">
      {cat ? <input type="hidden" name="cat" value={cat} /> : null}
      <button aria-label={t("بحث")}><Icon name="search" size={19} /></button>
      <input name="q" type="search" defaultValue={q ?? ""} maxLength={40} placeholder={placeholder ?? t("بحث...")} aria-label={t("بحث")} />
    </form>
  );
}
