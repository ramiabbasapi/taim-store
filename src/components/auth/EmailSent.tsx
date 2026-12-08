"use client";
import { useEffect, useState, useTransition } from "react";
import { resendEmail } from "@/app/(auth)/actions";

export function ResendButton({ kind, email, startCooldown = 0 }: { kind: "signup" | "reset"; email: string; startCooldown?: number }) {
  const [left, setLeft] = useState(startCooldown);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>();
  const [pending, start] = useTransition();

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const click = () => start(async () => {
    const r = await resendEmail(kind, email);
    setMsg(r);
    if (r.ok) setLeft(60);
  });

  return (
    <>
      <button type="button" className="au-btn2" onClick={click} disabled={pending || left > 0}>
        {pending ? "جارٍ الإرسال…" : left > 0 ? `إعادة الإرسال بعد ${left} ثانية` : "إعادة إرسال الرسالة"}
      </button>
      {msg?.ok && <p className="au-msg au-msg-ok" role="status">{msg.ok}</p>}
      {msg?.error && <p className="au-msg" role="alert">{msg.error}</p>}
    </>
  );
}

const MAIL: Record<string, string> = {
  "gmail.com": "https://mail.google.com",
  "googlemail.com": "https://mail.google.com",
  "outlook.com": "https://outlook.live.com/mail",
  "hotmail.com": "https://outlook.live.com/mail",
  "live.com": "https://outlook.live.com/mail",
  "yahoo.com": "https://mail.yahoo.com",
  "icloud.com": "https://www.icloud.com/mail",
};

const BURST = [
  ["🎉", "-92px", "-70px"], ["✨", "84px", "-78px"], ["💙", "-104px", "6px"],
  ["⚡", "100px", "10px"], ["✨", "-60px", "70px"], ["🎊", "64px", "74px"],
];

const COPY = {
  signup: {
    title: "تحقق من بريدك",
    lead: (e: string) => <>أرسلنا رابط التأكيد إلى <b dir="ltr">{e}</b></>,
    steps: ["افتح الرسالة القادمة من TAIM STORE", "اضغط زر «تأكيد البريد الإلكتروني»", "ابدأ الشحن، تسجّل دخولك تلقائياً"],
    hint: "لم تصلك؟ تفقّد البريد المزعج (Spam). وإن كان بريدك مسجلاً عندنا مسبقاً، جرّب تسجيل الدخول أو استعادة كلمة المرور.",
  },
  reset: {
    title: "تفقّد بريدك",
    lead: (e: string) => <>إن كان <b dir="ltr">{e}</b> مسجلاً لدينا، فقد أرسلنا إليه رابط الاستعادة.</>,
    steps: ["افتح الرسالة القادمة من TAIM STORE", "اضغط زر «تعيين كلمة المرور»", "اختر كلمة مرور جديدة وادخل"],
    hint: "لم تصلك؟ تفقّد البريد المزعج (Spam)، أو تأكد أن البريد مكتوب بشكل صحيح.",
  },
} as const;

export function EmailSent({ kind, email, onBack }: { kind: "signup" | "reset"; email: string; onBack: () => void }) {
  const c = COPY[kind];
  const mail = MAIL[email.split("@")[1]?.toLowerCase() ?? ""];
  return (
    <div className="au-sent">
      <div className="au-env" aria-hidden="true">
        <div className="au-face" />
        <span className="au-envi">✉️</span>
        {kind === "signup" && BURST.map(([e, x, y], i) => (
          <i key={i} className="au-burst" style={{ "--dx": x, "--dy": y, animationDelay: `${0.1 + i * 0.05}s` } as React.CSSProperties}>{e}</i>
        ))}
      </div>
      <h1 className="au-h au-h-c">{c.title} <span aria-hidden="true">📬</span></h1>
      <p className="au-p au-p-c" role="status">{c.lead(email)}</p>

      <ol className="au-steps">
        {c.steps.map((s) => <li key={s}>{s}</li>)}
      </ol>

      {mail && <a className="au-btn" href={mail} target="_blank" rel="noopener noreferrer">فتح بريدي</a>}
      <ResendButton kind={kind} email={email} startCooldown={60} />
      <button type="button" className="au-linkbtn" onClick={onBack}>تغيير البريد الإلكتروني</button>
      <p className="au-hint">{c.hint}</p>
    </div>
  );
}
