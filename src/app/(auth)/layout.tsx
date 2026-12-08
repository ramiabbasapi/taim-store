import "./auth.css";
import { Showcase } from "@/components/auth/Showcase";
import { BrandMark } from "@/components/auth/BrandMark";
import Image from "next/image";
import { getSettings, safeUrl } from "@/lib/settings";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  const logo = safeUrl(settings.logo_url);
  const name = settings.store_name || settings.store_name_en || "TAIM STORE";
  return (
    <div className="au-root">
      <div className="au-grid">
        <section className="au-side">
          <div className="au-box">
            <div className="au-logo">{logo ? <Image src={logo} alt={name} width={38} height={38} unoptimized className="h-[38px] w-[38px] rounded-xl object-contain"/> : <BrandMark size={38}/>}<span dir="ltr">{name}</span></div>
            {children}
          </div>
        </section>
        <Showcase logoUrl={logo} storeName={name} />
      </div>
    </div>
  );
}
