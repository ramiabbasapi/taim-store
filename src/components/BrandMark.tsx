import type { CSSProperties } from "react";

type BrandMarkProps = { size?: number; className?: string; style?: CSSProperties };

/** TAIM STORE shopping-bag mark: electric blue / cyan / violet orbital identity. */
export function BrandMark({ size = 40, className, style }: BrandMarkProps) {
  const id = "taim-brand";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      style={{ display: "block", flex: "0 0 auto", ...style }}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={id + "-bag"} x1="18" y1="12" x2="82" y2="90" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset=".48" stopColor="#2563EB" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id={id + "-edge"} x1="20" y1="16" x2="80" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#67E8F9" />
          <stop offset=".55" stopColor="#60A5FA" />
          <stop offset="1" stopColor="#C084FC" />
        </linearGradient>
        <linearGradient id={id + "-letter"} x1="34" y1="34" x2="66" y2="70" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#BFDBFE" />
        </linearGradient>
        <linearGradient id={id + "-orbit"} x1="7" y1="70" x2="94" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#22D3EE" />
          <stop offset=".55" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#C026D3" />
        </linearGradient>
        <filter id={id + "-glow"} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.1" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <path d="M31 31V24C31 13.5 39.5 6 50 6S69 13.5 69 24V31" stroke="url(#taim-brand-edge)" strokeWidth="7" strokeLinecap="round" />
      <path d="M20 31H80L87 82C88 90 82 95 74 95H26C18 95 12 90 13 82L20 31Z" fill="#07152D" stroke="url(#taim-brand-edge)" strokeWidth="3.5" />
      <path d="M22 35H78L84 81C85 87 80 91 74 91H26C20 91 15 87 16 81L22 35Z" fill="url(#taim-brand-bag)" fillOpacity=".42" />
      <path d="M35 42H67V50H55V76H46V50H35V42Z" fill="url(#taim-brand-letter)" filter="url(#taim-brand-glow)" />
      <path d="M5 67C21 87 66 86 91 48C98 37 96 29 89 27" stroke="url(#taim-brand-orbit)" strokeWidth="6" strokeLinecap="round" filter="url(#taim-brand-glow)" />
      <path d="M8 67C25 78 65 74 87 44" stroke="#E0F2FE" strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
