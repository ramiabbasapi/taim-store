import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export function Button({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`rounded-2xl bg-gradient-to-br from-acc to-acc2 px-5 py-3 font-bold text-white disabled:opacity-50 ${className}`} />;
}
export function Field({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-muted">{label}</span>
      <input {...p} className="w-full rounded-xl border-[1.5px] border-line bg-panel2 px-4 py-3 text-ink placeholder:text-muted" />
    </label>
  );
}
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border-[1.5px] border-line bg-panel p-5 ${className}`}>{children}</div>;
}
export function Notice({ kind, children }: { kind: "err" | "ok"; children: ReactNode }) {
  return <p role={kind === "err" ? "alert" : "status"} className={`rounded-xl border-[1.5px] border-line px-4 py-3 ${kind === "err" ? "text-err" : "text-ok"}`}>{children}</p>;
}
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return <Card className="text-center"><p className="font-bold">{title}</p>{hint && <p className="text-muted">{hint}</p>}</Card>;
}
