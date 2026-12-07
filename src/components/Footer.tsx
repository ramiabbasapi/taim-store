import Link from "next/link";
import { BrandMark } from "@/components/auth/BrandMark";
import { getSettings, safeUrl } from "@/lib/settings";

function contactLinks(s: Record<string, string>) {
  const out: { href: string; label: string; icon: string }[] = [];
  const wa = s.whatsapp?.trim();
  if (wa) { const h = safeUrl(wa) ?? (wa.replace(/\D/g, "") ? `https://wa.me/${wa.replace(/\D/g, "")}` : null); if (h) out.push({ href: h, label: "واتساب", icon: "💬" }); }
  const tg = s.telegram?.trim();
  if (tg) { const h = safeUrl(tg) ?? `https://t.me/${tg.replace(/^@/, "").replace(/[^\w]/g, "")}`; out.push({ href: h, label: "تيليجرام", icon: "✈️" }); }
  const fb = safeUrl(s.facebook?.trim());
  if (fb) out.push({ href: fb, label: "فيسبوك", icon: "👍" });
  return out;
}

export async function Footer() {
  const s = await getSettings();
  const name = s.store_name || s.store_name_en || "TAIM STORE";
  const links = contactLinks(s);
  return (
    <footer className="mt-14 border-t-[1.5px] border-line bg-panel pb-24 md:pb-0">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5 text-lg font-bold" dir="ltr"><BrandMark size={34} />{name}</div>
          <p className="mt-3 max-w-sm text-sm text-muted">{s.footer_text_ar || "متجر لشحن الألعاب والتطبيقات والاشتراكات والخدمات الرقمية."}</p>
        </div>
        <div>
          <p className="mb-3 font-bold">روابط سريعة</p>
          <ul className="space-y-2 text-sm text-muted">
            <li><Link href="/products" className="hover:text-acc">المنتجات</Link></li>
            <li><Link href="/account/wallet" className="hover:text-acc">محفظتي</Link></li>
            <li><Link href="/account/orders" className="hover:text-acc">طلباتي</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 font-bold">تواصل معنا</p>
          {links.length ? (
            <ul className="space-y-2 text-sm text-muted">
              {links.map((l) => (
                <li key={l.href}><a href={l.href} target="_blank" rel="noopener noreferrer" className="hover:text-acc"><span aria-hidden="true">{l.icon}</span> {l.label}</a></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">تُضاف روابط التواصل من إعدادات الموقع.</p>}
        </div>
      </div>
      <div className="border-t border-line py-4 text-center text-xs text-muted">© {new Date().getFullYear()} {name}. جميع الحقوق محفوظة.</div>
    </footer>
  );
}
