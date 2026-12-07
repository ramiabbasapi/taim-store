import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export default async function AdminHome() {
  const { sb } = await requirePermission("settings.manage");
  const [users, products, orders, pending, providers] = await Promise.all([
    sb.from("profiles").select("id", { count: "exact", head: true }),
    sb.from("products").select("id", { count: "exact", head: true }),
    sb.from("orders").select("id", { count: "exact", head: true }),
    sb.from("topups").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("providers").select("id", { count: "exact", head: true }),
  ]);
  const stats = [["المستخدمون", users.count ?? 0], ["المنتجات", products.count ?? 0], ["الطلبات", orders.count ?? 0], ["إيداعات قيد المراجعة", pending.count ?? 0], ["مزودو API", providers.count ?? 0]] as const;
  return <div className="space-y-6"><div><p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p><h1 className="mt-1 text-3xl font-bold">لوحة التحكم</h1><p className="mt-2 text-sm text-muted">ملخص مباشر من قاعدة البيانات وصيانة إعدادات المتجر.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{stats.map(([label,value]) => <Card key={label}><p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-bold" dir="ltr">{value}</p></Card>)}</div>
    <div className="grid gap-3 md:grid-cols-2"><Link href="/admin/providers"><Card className="h-full transition hover:border-acc"><p className="text-2xl">🔌</p><h2 className="mt-2 font-bold">مزودو API</h2><p className="mt-1 text-sm text-muted">إدارة المزودين، المصادقة، اختبار الاتصال ومراقبة الحالة.</p></Card></Link><Link href="/account/orders"><Card className="h-full transition hover:border-acc"><p className="text-2xl">📦</p><h2 className="mt-2 font-bold">متابعة الطلبات</h2><p className="mt-1 text-sm text-muted">عرض واجهة الطلبات الحالية.</p></Card></Link></div>
  </div>;
}
