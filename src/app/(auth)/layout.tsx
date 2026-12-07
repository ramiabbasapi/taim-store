import "./auth.css";
import { Showcase } from "@/components/auth/Showcase";
import { BrandMark } from "@/components/auth/BrandMark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="au-root">
      <div className="au-grid">
        <section className="au-side">
          <div className="au-box">
            <div className="au-logo"><BrandMark size={38} /><span dir="ltr">TAIM STORE</span></div>
            {children}
          </div>
        </section>
        <Showcase />
      </div>
    </div>
  );
}
