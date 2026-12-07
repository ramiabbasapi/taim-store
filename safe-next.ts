/** يقبل مساراً داخلياً فقط (يمنع التحويل إلى مواقع خارجية). */
export function safeNext(v: unknown, fallback = "/") {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : fallback;
}
