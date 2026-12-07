import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export function Button({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`rounded-2xl bg-gradient-to-br from-acc2 to-acc px-5 py-3 font-bold text-white transition hover:brightness-110 active:translate-y-px disabled:opacity-50 ${className}`} />;
}
export function Field({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-muted">{label}</span>
      <input {...p} className="w-full rounded-xl border-[1.5px] border-line bg-panel2 px-4 py-3 text-ink placeholder:text-muted focus:border-acc focus:outline-none" />
    </label>
  );
}
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border-[1.5px] border-line bg-panel p-5 ${className}`}>{children}</div>;
}
export function Notice({ kind, children }: { kind: "err" | "ok"; children: ReactNode }) {
  return <p role={kind === "err" ? "alert" : "status"} className={`rounded-xl border-[1.5px] border-line px-4 py-3 ${kind === "err" ? "text-err" : "text-ok"}`}>{children}</p>;
}
export function Empty({ title, hint, emoji = "🫥" }: { title: string; hint?: string; emoji?: string }) {
  return (
    <div className="rounded-3xl border-[1.5px] border-dashed border-line px-6 py-12 text-center">
      <div className="mb-2 text-4xl" aria-hidden="true">{emoji}</div>
      <p className="font-bold">{title}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}
