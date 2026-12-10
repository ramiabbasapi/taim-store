"use client";
import Link from "next/link";
import { useActionState, useEffect, useState, type FormEvent } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/auth/Field";
import { EmailSent, ResendButton } from "@/components/auth/EmailSent";

type Mode = "login" | "register" | "forgot" | "reset";
type FieldName = "name" | "email" | "password" | "confirm";

const COPY = {
  login: { emoji: "👋", title: "أهلاً بعودتك", sub: "سجّل دخولك لمتابعة طلباتك ومحفظتك.", btn: "تسجيل الدخول", busy: "جارٍ الدخول…" },
  register: { emoji: "🚀", title: "أنشئ حسابك", sub: "خطوة واحدة وتصبح محفظتك جاهزة للشحن.", btn: "إنشاء الحساب", busy: "جارٍ إنشاء الحساب…" },
  forgot: { emoji: "🔑", title: "نسيت كلمة المرور؟", sub: "اكتب بريدك وسنرسل لك رابطاً لتعيينها من جديد.", btn: "إرسال رابط الاستعادة", busy: "جارٍ الإرسال…" },
  reset: { emoji: "🔐", title: "كلمة مرور جديدة", sub: "اختر كلمة مرور قوية لحسابك.", btn: "حفظ كلمة المرور", busy: "جارٍ الحفظ…" },
} as const;

const FIELDS: Record<Mode, FieldName[]> = {
  login: ["email", "password"],
  register: ["name", "email", "password"],
  forgot: ["email"],
  reset: ["password", "confirm"],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmail.co": "gmail.com",
  "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "yaho.com": "yahoo.com", "yahou.com": "yahoo.com", "outlok.com": "outlook.com",
};

const rulesOf = (p: string) => ({ len: p.length >= 8, letter: /\p{L}/u.test(p), digit: /\d/.test(p) });
function strengthOf(p: string) {
  if (!p) return 0;
  const r = rulesOf(p);
  let s = 0;
  if (r.len) s++;
  if (r.letter && r.digit) s++;
  if (p.length >= 12) s++;
  if (/[^\p{L}\d]/u.test(p)) s++;
  return Math.max(1, s);
}
const LEVELS = ["", "ضعيفة 😕", "مقبولة 🙂", "جيدة 💪", "ممتازة 🔥"];

type Props = {
  mode: Mode;
  action: (s: FormState, f: FormData) => Promise<FormState>;
  next?: string;
  notice?: string;
  googleAction?: () => Promise<void>;
};

export function AuthForm({ mode, action, next, notice, googleAction }: Props) {
  const [state, run, pending] = useActionState(action, undefined);
  const [v, setV] = useState({ name: "", email: "", password: "", confirm: "" });
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [shaking, setShaking] = useState(false);
  const [back, setBack] = useState(false);
  const [currency, setCurrency] = useState<"USD" | "SYP">("USD");

  const c = COPY[mode];
  const fields = FIELDS[mode];
  const set = (k: FieldName) => (val: string) => setV((p) => ({ ...p, [k]: val }));
  const blur = (k: FieldName) => () => setTouched((p) => ({ ...p, [k]: true }));

  // كل نتيجة جديدة من الخادم: نعيد عرض النموذج، ونهز النموذج عند الخطأ
  useEffect(() => {
    if (!state) return;
    setBack(false);
    if (state.error) {
      setShaking(true);
      if (mode === "login") setV((p) => ({ ...p, password: "" }));
    }
  }, [state, mode]);

  const rules = rulesOf(v.password);
  const level = strengthOf(v.password);
  const errs: Partial<Record<FieldName, string>> = {};
  if (fields.includes("name") && v.name.trim().length < 2) errs.name = "اكتب اسمك (حرفان على الأقل)";
  if (fields.includes("email") && !EMAIL_RE.test(v.email.trim()))
    errs.email = v.email.trim() ? "البريد غير صحيح، مثال: name@email.com" : "اكتب بريدك الإلكتروني";
  if (fields.includes("password")) {
    if (mode === "login") { if (!v.password) errs.password = "اكتب كلمة المرور"; }
    else if (!(rules.len && rules.letter && rules.digit)) errs.password = "كلمة المرور لا تستوفي الشروط";
  }
  if (fields.includes("confirm") && v.confirm !== v.password) errs.confirm = v.confirm ? "كلمتا المرور غير متطابقتين" : "أعد كتابة كلمة المرور";
  const shown = (k: FieldName) => (touched[k] ? errs[k] : undefined);

  const [local, domain = ""] = v.email.trim().split("@");
  const fix = TYPOS[domain.toLowerCase()];

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (Object.keys(errs).length) {
      e.preventDefault();
      setTouched(Object.fromEntries(fields.map((f) => [f, true])));
      setShaking(true);
    }
  };

  if ((state?.step === "sent-signup" || state?.step === "sent-reset") && state.email && !back)
    return <EmailSent kind={state.step === "sent-signup" ? "signup" : "reset"} email={state.email} onBack={() => setBack(true)} />;

  return (
    <div>
      <h1 className="au-h"><span className="au-emoji" aria-hidden="true">{c.emoji}</span>{c.title}</h1>
      <p className="au-p">{c.sub}</p>

      {notice && !state?.error && <p className="au-note au-note-err" role="alert">⚠️ {notice}</p>}

      <form
        action={run}
        onSubmit={onSubmit}
        noValidate
        className={shaking ? "au-shake" : undefined}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget) setShaking(false); }}
      >
        {state?.error && (
          <div className="au-note au-note-err" role="alert">
            <span aria-hidden="true">⚠️</span>
            <div>
              {state.error}
              {state.step === "unconfirmed" && state.email && <div className="au-note-act"><ResendButton kind="signup" email={state.email} /></div>}
            </div>
          </div>
        )}

        {fields.includes("name") && (
          <Field id="au-name" name="name" label="الاسم" icon="👤" autoComplete="name" required
            value={v.name} onValue={set("name")} onBlur={blur("name")}
            error={shown("name")} valid={!errs.name && !!v.name} />
        )}

        {mode === "register" && (
          <label className="block text-sm font-medium">عملة الحساب المفضلة
            <select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value as "USD" | "SYP")} className="field mt-1 w-full">
              <option value="USD">الدولار الأمريكي (USD)</option>
              <option value="SYP">الليرة السورية (SYP)</option>
            </select>
            <span className="mt-1 block text-xs text-muted">يمكنك تغييرها لاحقاً من صفحة حسابي.</span>
          </label>
        )}

        {fields.includes("email") && (
          <Field id="au-email" name="email" type="email" label="البريد الإلكتروني" icon="📧" dir="ltr" inputMode="email" required
            autoComplete={mode === "login" ? "username" : "email"} placeholder="name@email.com"
            value={v.email} onValue={set("email")} onBlur={blur("email")}
            error={shown("email")} valid={!errs.email && !!v.email}
            below={fix && (
              <button type="button" className="au-fix" onClick={() => set("email")(`${local}@${fix}`)}>
                هل تقصد <b dir="ltr">{local}@{fix}</b>؟ اضغط للتصحيح
              </button>
            )} />
        )}

        {fields.includes("password") && (
          <>
            <Field id="au-password" name="password" type="password" dir="ltr" required
              label={mode === "reset" ? "كلمة المرور الجديدة" : "كلمة المرور"} icon="🔒"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={v.password} onValue={set("password")} onBlur={blur("password")}
              error={shown("password")}
              labelAside={mode === "login" ? <Link href="/forgot-password" className="au-link">نسيتها؟</Link> : undefined} />
            {mode !== "login" && v.password && (
              <>
                <div className="au-meter" data-l={level} aria-live="polite">
                  <div className="au-bars" aria-hidden="true"><i /><i /><i /><i /></div>
                  <span>قوة كلمة المرور: {LEVELS[level]}</span>
                </div>
                <ul className="au-rules">
                  <li data-ok={rules.len}>8 أحرف على الأقل</li>
                  <li data-ok={rules.letter}>حرف واحد</li>
                  <li data-ok={rules.digit}>رقم واحد</li>
                </ul>
              </>
            )}
          </>
        )}

        {fields.includes("confirm") && (
          <Field id="au-confirm" name="confirm" type="password" dir="ltr" required label="تأكيد كلمة المرور" icon="🔁"
            autoComplete="new-password" value={v.confirm} onValue={set("confirm")} onBlur={blur("confirm")}
            error={shown("confirm")} />
        )}

        {next && <input type="hidden" name="next" value={next} />}

        <button className="au-btn" disabled={pending}>
          {pending ? <><span className="au-spin" aria-hidden="true" />{c.busy}</> : c.btn}
        </button>
      </form>

      {mode === "login" && googleAction && (
        <div className="mt-4">
          <div className="mb-3 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line"/><span>أو</span><span className="h-px flex-1 bg-line"/></div>
          <form action={googleAction}>
            <button type="submit" className="flex w-full items-center justify-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 font-semibold text-ink hover:border-acc">
              <span aria-hidden="true" className="text-lg font-bold">G</span> المتابعة باستخدام Google
            </button>
          </form>
        </div>
      )}

      <div className="au-switch">
        {mode === "login" && <><span>ليس لديك حساب؟</span><Link href="/register">أنشئ حساباً مجانياً</Link></>}
        {mode === "register" && <><span>لديك حساب؟</span><Link href="/login">سجّل دخولك</Link></>}
        {(mode === "forgot" || mode === "reset") && <><span>تذكرت كلمة المرور؟</span><Link href="/login">العودة لتسجيل الدخول</Link></>}
      </div>
    </div>
  );
}
