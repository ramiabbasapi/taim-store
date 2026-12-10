/** نطاق التواريخ والنوع لصفحة المحفظة وملف التصدير (يتحقق من الصيغة ولا يمرّر نصاً خاماً إلى الاستعلام). */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const KINDS = ["order", "topup", "refund", "withdrawal", "adjust", "admin_credit", "admin_debit"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<string, string> = { order: "شراء", topup: "إيداع", refund: "استرداد", withdrawal: "سحب", adjust: "تعديل إداري", admin_credit: "هدية من الإدارة", admin_debit: "خصم إداري" };

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function parseRange(sp: { from?: string; to?: string; kind?: string }) {
  const today = new Date();
  const yearAgo = new Date(today); yearAgo.setUTCFullYear(today.getUTCFullYear() - 1);
  const valid = (v?: string) => (v && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const from = valid(sp.from) ?? iso(yearAgo);
  const to = valid(sp.to) ?? iso(today);
  const next = new Date(Date.parse(to) + 86_400_000);
  const kind = (KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as Kind) : null;
  return { from, to, kind, gte: `${from}T00:00:00.000Z`, lt: `${iso(next)}T00:00:00.000Z` };
}
