import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui";
import { getT } from "@/lib/i18n-server";
export const dynamic="force-dynamic";
const fmt=(n:number)=>new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(n);
export default async function AdminDashboard(){
 const [{sb}, {t,lang}]=await Promise.all([requirePermission("reports.view"),getT()]);
 const [users,products,activeProducts,orders,pendingOrders,deposits,pendingDeposits,revenue,openTickets]=await Promise.all([
  sb.from("profiles").select("id",{count:"exact",head:true}),
  sb.from("products").select("id",{count:"exact",head:true}),
  sb.from("products").select("id",{count:"exact",head:true}).eq("active",true).eq("is_archived",false),
  sb.from("orders").select("id",{count:"exact",head:true}),
  sb.from("orders").select("id",{count:"exact",head:true}).in("status",["queued","sending","processing","pending"]),
  sb.from("topups").select("id",{count:"exact",head:true}),
  sb.from("topups").select("id",{count:"exact",head:true}).eq("status","pending"),
  sb.from("orders").select("price").in("status",["done","completed"]).limit(10000),
  sb.from("support_tickets").select("id",{count:"exact",head:true}).in("status",["open","in_progress","waiting_user"]),
 ]);
 const revenueTotal=(revenue.data||[]).reduce((a,r)=>a+Number(r.price||0),0);
 const stats=[ [t("المستخدمون"),users.count||0,"/admin/users"], [t("المنتجات"),products.count||0,"/admin/products"], [t("المنتجات المتاحة"),activeProducts.count||0,"/admin/products"], [t("إجمالي الطلبات"),orders.count||0,"/admin/orders"], [t("طلبات قيد المعالجة"),pendingOrders.count||0,"/admin/orders"], [t("الإيداعات المعلقة"),pendingDeposits.count||0,"/admin/deposits"], [t("تذاكر مفتوحة"),openTickets.count||0,"/admin/support"], [t("الإيداعات الكلية"),deposits.count||0,"/admin/deposits"] ] as const;
 return <main className="space-y-6 py-6" dir={lang === "en" ? "ltr" : "rtl"}><header><p className="text-sm font-semibold text-acc">TAIM STORE / SUPER ADMIN</p><h1 className="mt-1 text-3xl font-bold">{t("لوحة التحكم")}</h1><p className="mt-2 text-sm text-muted">{t("مؤشرات مباشرة من قاعدة البيانات حسب صلاحيات حسابك.")}</p></header>
 <Card className="bg-gradient-to-l from-acc/15 to-panel"><p className="text-sm text-muted">{t("إجمالي قيمة الطلبات المكتملة الظاهرة في آخر 10,000 سجل")}</p><p className="mt-2 text-3xl font-black" dir="ltr">${fmt(revenueTotal)}</p><p className="mt-1 text-xs text-muted">{t("ليست قائمة أرباح محاسبية؛ لا تخصم تكاليف المزودين أو الاستردادات هنا.")}</p></Card>
 <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{stats.map(([label,value,href])=><Link key={label} href={href}><Card className="h-full transition hover:border-acc"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-black">{fmt(value)}</p></Card></Link>)}</section>
 <section><h2 className="mb-3 text-xl font-bold">{t("الإدارة السريعة")}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[[t("إدارة المنتجات"),"/admin/products"],[t("الأقسام"),"/admin/categories"],[t("المستخدمون"),"/admin/users"],[t("البنرات"),"/admin/banners"],[t("المزودون"),"/admin/providers"],[t("ربط المنتجات"),"/admin/mapping"],[t("طرق الإيداع"),"/admin/payment-methods"],[t("العملات والتسعير"),"/admin/pricing"],[t("الإيداعات"),"/admin/deposits"],[t("الدعم الفني"),"/admin/support"],[t("مستويات VIP"),"/admin/vip"], [t("السحوبات"),"/admin/withdrawals"], [t("الأدوار والصلاحيات"),"/admin/roles"], [t("إعدادات المتجر"),"/admin/settings"], [t("سجلات النظام"),"/admin/logs"]].map(([label,href])=><Link key={href} href={href} className="rounded-2xl border border-line bg-panel p-4 font-semibold hover:border-acc">{label} ←</Link>)}</div></section>
 </main>;
}
