import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: {
    bg: "var(--bg)", panel: "var(--panel)", panel2: "var(--panel2)", line: "var(--line)",
    ink: "var(--ink)", muted: "var(--muted)", acc: "var(--acc)", acc2: "var(--acc2)", ok: "var(--ok)", err: "var(--err)"
  } } },
  plugins: [],
} satisfies Config;
