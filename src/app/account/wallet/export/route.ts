import { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { KIND_LABEL, parseRange } from "@/lib/wallet-range";

export const dynamic = "force-dynamic";

/** يمنع حقن الصيغ (Formula Injection) عند فتح الملف في Excel: أي خلية تبدأ بـ = + - @ تُسبق بفاصلة عليا. */
const cell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const u = req.nextUrl.searchParams;
  const r = parseRange({ from: u.get("from") ?? undefined, to: u.get("to") ?? undefined, kind: u.get("kind") ?? undefined });
  let q = sb.from("ledger").select("id,kind,amount,note,created_at,balance_after").gte("created_at", r.gte).lt("created_at", r.lt).order("id", { ascending: false }).limit(5000);
  if (r.kind) q = q.eq("kind", r.kind);
  const { data, error } = await q;
  if (error) return new Response("Export failed", { status: 500 });
  const lines = [["#", "النوع", "المبلغ (USD)", "الرصيد بعد الحركة", "ملاحظة", "التاريخ"].map(cell).join(",")];
  for (const x of data ?? []) lines.push([x.id, KIND_LABEL[x.kind as string] ?? x.kind, x.amount, x.balance_after, x.note, x.created_at].map(cell).join(","));
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="taim-wallet-${r.from}_${r.to}.csv"`, "cache-control": "no-store" },
  });
}
