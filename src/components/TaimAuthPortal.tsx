"use client";

import { useActionState, useEffect, useMemo, useState, type CSSProperties, type FormEvent, type PointerEvent } from "react";
import Link from "next/link";
import { signIn, signInWithGoogle, signUp, type FormState } from "@/app/(auth)/actions";

type Props = { initialMode?: "login" | "register"; next?: string; notice?: string };
type Mode = "login" | "register";

const GOOGLE = <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>;

function errorText(state?: FormState) { return state && "error" in state ? state.error : undefined; }

export function TaimAuthPortal({ initialMode = "login", next, notice }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [loginState, loginAction, loginPending] = useActionState(signIn, undefined);
  const [registerState, registerAction, registerPending] = useActionState(signUp, undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [localError, setLocalError] = useState("");
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const pending = mode === "login" ? loginPending : registerPending;
  const state = mode === "login" ? loginState : registerState;
  const strength = useMemo(() => {
    let n = 0;
    if (password.length >= 8) n++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) n++;
    if (/\d/.test(password)) n++;
    if (/[^A-Za-z0-9]/.test(password)) n++;
    return n;
  }, [password]);

  useEffect(() => {
    const saved = window.localStorage.getItem("taim-auth-theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("taim-auth-theme", theme);
  }, [theme]);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setLocalError("");
    setPassword("");
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    setLocalError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      event.preventDefault(); setLocalError("أدخل بريداً إلكترونياً صحيحاً"); return;
    }
    if (password.length < 8) {
      event.preventDefault(); setLocalError("كلمة المرور يجب أن تكون 8 أحرف على الأقل"); return;
    }
    if (mode === "register" && (!/\\p{L}/u.test(password) || !/\\d/.test(password))) {
      event.preventDefault(); setLocalError("أضف حرفاً ورقماً على الأقل إلى كلمة المرور"); return;
    }
    if (mode === "register" && name.trim().length < 2) {
      event.preventDefault(); setLocalError("اكتب اسمك (حرفان على الأقل)"); return;
    }
  };

  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (!window.matchMedia("(pointer:fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTilt({ x: ((event.clientX - rect.left) / rect.width - .5) * 6, y: -((event.clientY - rect.top) / rect.height - .5) * 6 });
  };
  const clearTilt = () => setTilt({ x: 0, y: 0 });

  if (registerState?.step === "sent-signup" && registerState.email) {
    return <div className="ta-auth ta-auth-sent"><div className="ta-auth-sent-icon">✉️</div><h1>تحقق من بريدك الإلكتروني</h1><p>أرسلنا رابط تأكيد إلى</p><strong dir="ltr">{registerState.email}</strong><p>افتح الرسالة واضغط رابط التأكيد لتفعيل حسابك.</p><button className="ta-auth-secondary" onClick={() => switchMode("login")}>العودة إلى تسجيل الدخول</button></div>;
  }

  return (
    <main className="ta-auth-page" dir="rtl">
      <button className="ta-auth-theme" type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="تبديل الثيم">{theme === "dark" ? "🌙" : "☀️"}</button>
      <div className="ta-auth-floor" aria-hidden="true" />
      <div className="ta-auth-wrap" onPointerMove={onMove} onPointerLeave={clearTilt}>
        <section className="ta-auth-card" style={{ transform: `rotateY(${tilt.x}deg) rotateX(${tilt.y}deg)` }}>
          <div className="ta-auth-portal" aria-hidden="true">
            <div className="ta-auth-ring" />
            <div className="ta-auth-core">T</div>
            <div className="ta-auth-orbit"><span style={{ "--r": "0deg" } as CSSProperties}><i>🎮</i></span><span style={{ "--r": "90deg" } as CSSProperties}><i>💎</i></span><span style={{ "--r": "180deg" } as CSSProperties}><i>⚡</i></span><span style={{ "--r": "270deg" } as CSSProperties}><i>🎁</i></span></div>
          </div>
          <div className="ta-auth-main">
            <h1>{mode === "login" ? "أهلاً بعودتك" : "ابدأ رحلتك معنا"}</h1>
            <p className="ta-auth-sub">شحن فوري لألعابك وتطبيقاتك</p>
            <div className="ta-auth-tabs" data-mode={mode} role="tablist" aria-label="نوع الحساب">
              <div className="ta-auth-pill" />
              <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => switchMode("login")}>دخول</button>
              <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => switchMode("register")}>حساب جديد</button>
            </div>
            {mode === "login" && <form action={signInWithGoogle}><button className="ta-auth-google" type="submit">{GOOGLE}<span>المتابعة عبر Google</span></button></form>}
            {mode === "login" && <div className="ta-auth-or">أو بالبريد</div>}
            <form action={mode === "login" ? loginAction : registerAction} onSubmit={submit} noValidate className="ta-auth-form">
              {mode === "register" && <label className="ta-auth-field"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg><input name="name" value={name} onChange={e => setName(e.target.value)} placeholder=" " autoComplete="name" /><span>الاسم</span></label>}
              <label className="ta-auth-field"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg><input name="email" type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder=" " autoComplete="email" inputMode="email"/><span>البريد الإلكتروني</span></label>
              <label className="ta-auth-field"><svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><input name="password" type={showPassword ? "text" : "password"} dir="ltr" value={password} onChange={e => setPassword(e.target.value)} placeholder=" " autoComplete={mode === "login" ? "current-password" : "new-password"}/><span>كلمة المرور</span><button className="ta-auth-eye" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{showPassword ? "🙈" : "👁"}</button></label>
              {mode === "register" && <><div className="ta-auth-strength" aria-label={`قوة كلمة المرور ${strength} من 4`}>{[0,1,2,3].map(i => <i key={i} data-active={i < strength} />)}</div><input type="hidden" name="currency" value="USD"/></>}
              {(localError || errorText(state) || (notice && mode === "login")) && <p className="ta-auth-msg" role="alert">{localError || errorText(state) || notice}</p>}
              {mode === "login" && <div className="ta-auth-forgot"><Link href="/forgot-password">نسيت كلمة المرور؟</Link></div>}
              {next && mode === "login" && <input type="hidden" name="next" value={next}/>}
              <button className={`ta-auth-go${pending ? " is-loading" : ""}`} type="submit" disabled={pending}><span className="ta-auth-go-text">{pending ? (mode === "login" ? "جارٍ تسجيل الدخول…" : "جارٍ إنشاء الحساب…") : (mode === "login" ? "دخول" : "إنشاء الحساب")}</span><span className="ta-auth-spinner"/></button>
            </form>
            <p className="ta-auth-foot">🔒 اتصال مشفّر وحماية متعددة الطبقات</p>
            <p className="ta-auth-switch">{mode === "login" ? <>ليس لديك حساب؟ <button type="button" onClick={() => switchMode("register")}>أنشئ حساباً مجانياً</button></> : <>لديك حساب؟ <button type="button" onClick={() => switchMode("login")}>سجّل دخولك</button></>}</p>
          </div>
        </section>
      </div>
    </main>
  );
}
