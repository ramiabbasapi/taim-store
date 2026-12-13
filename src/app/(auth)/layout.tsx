import "./auth.css";
import "./portal.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="au-root">
      <div className="au-grid">
        <section className="au-side">
          <div className="au-box">{children}</div>
        </section>
      </div>
    </div>
  );
}
