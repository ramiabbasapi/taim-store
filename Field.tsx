"use client";
import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id"> & {
  id: string;
  label: string;
  icon: string;
  value: string;
  onValue: (v: string) => void;
  error?: string;
  valid?: boolean;
  labelAside?: ReactNode;
  below?: ReactNode;
};

export function Field({ id, label, icon, value, onValue, error, valid, labelAside, below, type = "text", ...rest }: Props) {
  const isPw = type === "password";
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) => { if (isPw) setCaps(e.getModifierState("CapsLock")); };

  return (
    <div className={`au-f${error ? " is-err" : ""}${valid ? " is-ok" : ""}`}>
      <div className="au-fh">
        <label htmlFor={id}>{label}</label>
        {labelAside}
      </div>
      <div className="au-fb">
        <span className="au-ico" aria-hidden="true">{icon}</span>
        <input
          {...rest}
          id={id}
          type={isPw && show ? "text" : type}
          value={value}
          onChange={(e) => onValue(e.target.value)}
          onKeyUp={checkCaps}
          onKeyDown={checkCaps}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
        />
        {isPw && (
          <button type="button" className="au-eye" onClick={() => setShow((s) => !s)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={show}>
            {show ? "🙈" : "👁️"}
          </button>
        )}
        {valid && !isPw && <span className="au-check" aria-hidden="true">✓</span>}
      </div>
      {caps && <p className="au-warn">⇪ زر Caps Lock مفعّل</p>}
      {error && <p id={`${id}-err`} className="au-msg" role="alert">{error}</p>}
      {below}
    </div>
  );
}
