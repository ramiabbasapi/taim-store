import Image from "next/image";
import { BrandMark } from "./BrandMark";
import { CountUp } from "./CountUp";

const PAYS = ["شام كاش", "سيرياتيل كاش", "USDT", "Binance"];

/** اللوحة الجانبية (تظهر على الشاشات الكبيرة فقط). زخرفية: الأرقام والبطاقات للعرض فقط. */
export function Showcase({ logoUrl, storeName = "TAIM STORE" }: { logoUrl?: string | null; storeName?: string }) {
  return (
    <aside className="sc">
      <div className="sc-glow sc-g1" aria-hidden="true" />
      <div className="sc-glow sc-g2" aria-hidden="true" />
      <div className="sc-dots" aria-hidden="true" />

      <div className="sc-in">
        <div className="sc-brand">
          {logoUrl ? <Image src={logoUrl} alt={storeName} width={44} height={44} unoptimized className="h-11 w-11 rounded-xl object-contain"/> : <BrandMark size={44} />}
          <span dir="ltr">{storeName}</span>
        </div>

        <div className="sc-stage" aria-hidden="true">
          <div className="sc-wpos">
            <div className="sc-wallet">
              <div className="sc-wtop">
                <span>محفظتك</span>
                <span className="sc-badge">⚡ جاهزة للشحن</span>
              </div>
              <div className="sc-amt"><CountUp to={250000} /> <small>ل.س</small></div>
              <div className="sc-wrow"><span>🎮</span><span>🤖</span><span>📱</span><span>🎁</span></div>
            </div>
          </div>

          <div className="sc-cpos sc-c1" style={{ "--d": ".55s" } as React.CSSProperties}><span className="sc-chip">🎮 شحن ألعاب</span></div>
          <div className="sc-cpos sc-c2" style={{ "--d": ".75s" } as React.CSSProperties}><span className="sc-chip">🤖 اشتراكات تطبيقات</span></div>
          <div className="sc-cpos sc-c3" style={{ "--d": ".95s" } as React.CSSProperties}><span className="sc-chip">📱 أرصدة واتصالات</span></div>
          <div className="sc-cpos sc-c4" style={{ "--d": "1.15s" } as React.CSSProperties}><span className="sc-chip">💎 عملات رقمية</span></div>

          <div className="sc-tpos"><div className="sc-toast">✅ تم الشحن وخُصم المبلغ من محفظتك</div></div>
        </div>

        <div className="sc-copy">
          <h2>محفظة واحدة لكل مشترياتك</h2>
          <p>اشحن رصيدك مرة واحدة، ثم اشترِ شحن الألعاب والتطبيقات والأرصدة بنقرة.</p>
        </div>

        <div>
          <p className="sc-lbl">اشحن محفظتك عبر</p>
          <ul className="sc-pays">{PAYS.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      </div>
    </aside>
  );
}
