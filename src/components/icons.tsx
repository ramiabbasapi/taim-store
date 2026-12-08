import type { CSSProperties } from "react";

/** أيقونات SVG داخلية (بدون مكتبة خارجية). كل أيقونة ترث اللون من color فتُلوَّن في القائمة كما في التصميم المرجعي. */
const P: Record<string, string> = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10",
  grid: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h12.5a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8H6.5A2.5 2.5 0 0 1 4 7.5ZM16 13.5h.01",
  addcard: "M3 7a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v2M3 7v9a2 2 0 0 0 2 2h8M3 10.5h15M19 14v6M16 17h6",
  card: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M7 15h4",
  cart: "M3 4h2.2l2 11h10.6l2-8H6.4M9.5 20h.01M17 20h.01",
  shield: "M12 3 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6zM9 12l2.2 2.2L15.5 10",
  key: "M14.5 9.5a4 4 0 1 1-3.2-3.9 4 4 0 0 1 3.2 3.9ZM11 12.5 4 19.5V21h2.5v-1.5H8V18h1.5l3-3",
  headset: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h2.5v4H5a1 1 0 0 1-1-1zM20 14h-2.5v4H19a1 1 0 0 0 1-1zM18 18c0 1.7-1.8 3-4.5 3H12",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.8h.01",
  doc: "M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM14 3v4h4M9 12h6M9 15.5h6",
  bell: "M6 17V11a6 6 0 1 1 12 0v6l1.5 2h-15zM10 21h4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.8-3.6 3.7-5.5 7.5-5.5s6.7 1.9 7.5 5.5",
  logout: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9",
  login: "M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h10",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20.5 20.5 16 16",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  back: "M9 5l7 7-7 7",
  dots: "M6 12h.01M12 12h.01M18 12h.01",
  plus: "M12 5v14M5 12h14",
  whatsapp: "M20 12a8 8 0 0 1-11.9 7L4 20l1.1-3.9A8 8 0 1 1 20 12ZM9 9c.3 2.6 2.4 4.7 5 5l1.2-1.2-1.8-1-.8.6a3.4 3.4 0 0 1-1.7-1.7l.6-.8-1-1.8z",
  telegram: "M21 4 3 11.2l5.2 1.8L10 19l3-3.5 4.5 3.3zM8.2 13l9-6.3",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
  download: "M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14",
  clipboard: "M9 4h6v3H9zM7 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1M8.5 12h7M8.5 16h5",
  copy: "M9 9h10v11H9zM5 15V4h10",
  heart: "M12 20.5S3.5 15.6 3.5 9.6A4.6 4.6 0 0 1 12 7.3a4.6 4.6 0 0 1 8.5 2.3c0 6-8.5 10.9-8.5 10.9Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.6 2.6 3.6 5.6 3.6 9s-1 6.4-3.6 9c-2.6-2.6-3.6-5.6-3.6-9S9.4 5.6 12 3Z",
  check: "M5 12.5 10 17.5 19 7",
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, color, fill, className, style }: { name: IconName; size?: number; color?: string; fill?: string; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? "none"} stroke={color ?? "currentColor"} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>
      <path d={P[name]} />
    </svg>
  );
}
