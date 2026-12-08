import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui";
export const dynamic="force-dynamic";
const fmt=(n:number)=>new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(n);
export default async function AdminDashboard(){
 const {sb}=await requirePermission("reports.view");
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
 const stats=[ ["المستخدمون",users.count||0,"/admin/users"], ["المنتجات",products.count||0,"/admin/products"], ["المنتجات المتاحة",activeProducts.count||0,"/admin/products"], ["إجمالي الطلبات",orders.count||0,"/admin/orders"], ["طلبات قيد المعالجة",pendingOrders.count||0,"/admin/orders"], ["الإيداعات المعلقة",pendingDeposits.count||0,"/admin/deposits"], ["تذاكر مفتوحة",openTickets.count||0,"/admin/support"], ["الإيداعات الكلية",deposits.count||0,"/admin/deposits"] ] as const;
 return <main className="space-y-6 py-6" dir="rtl"><header><p className="text-sm font-semibold text-acc">TAIM STORE / SUPER ADMIN</p><h1 className="mt-1 text-3xl font-bold">لوحة التحكم</h1><p className="mt-2 text-sm text-muted">مؤشرات مباشرة من قاعدة البيانات حسب صلاحيات حسابك.</p></header>
 <Card className="bg-gradient-to-l from-acc/15 to-panel"><p className="text-sm text-muted">إجمالي قيمة الطلبات المكتملة الظاهرة في آخر 10,000 سجل</p><p className="mt-2 text-3xl font-black" dir="ltr">${fmt(revenueTotal)}</p><p className="mt-1 text-xs text-muted">ليست قائمة أرباح محاسبية؛ لا تخصم تكاليف المزودين أو الاستردادات هنا.</p></Card>
 <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{stats.map(([label,value,href])=><Link key={label} href={href}><Card className="h-full transition hover:border-acc"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-black">{fmt(value)}</p></Card></Link>)}</section>
 <section><h2 className="mb-3 text-xl font-bold">الإدارة السريعة</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[["إدارة المنتجات","/admin/products"],["الأقسام","/admin/categories"],["المستخدمون","/admin/users"],["البنرات","/admin/banners"],["المزودون","/admin/providers"],["ربط المنتجات","/admin/mapping"],["طرق الإيداع","/admin/payment-methods"],["العملات والتسعير","/admin/pricing"],["الإيداعات","/admin/deposits"],["الدعم الفني","/admin/support"],["مستويات VIP","/admin/vip"], ["السحوبات","/admin/withdrawals"], ["الأدوار والصلاحيات","/admin/roles"], ["إعدادات المتجر","/admin/settings"], ["سجلات النظام","/admin/logs"]].map(([label,href])=><Link key={href} href={href} className="rounded-2xl border border-line bg-panel p-4 font-semibold hover:border-acc">{label} ←</Link>)}</div></section>
 </main>;
}
