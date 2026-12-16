import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { sendNotification } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminNotifications({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sb } = await requirePermission("notifications.manage");
  const { sent } = await searchParams;
  const [{ data: recipients, error: recipientsError }, { data: history, error: historyError }] = await Promise.all([
    sb.rpc("admin_list_notification_recipients", { p_limit: 1000 }),
    sb.from("notification_broadcasts").select("id,title_ar,recipient_count,send_to_all,created_at").order("created_at", { ascending: false }).limit(20),
  ]);

  return <main className="space-y-5 py-6" dir="rtl">
    <header>
      <p className="text-sm text-acc">TAIM STORE / COMMUNICATIONS</p>
      <h1 className="text-3xl font-bold">مركز الإشعارات</h1>
      <p className="mt-1 text-sm text-muted">أرسل إشعاراً فورياً لكل المستخدمين أو لحسابات محددة. كل إشعار يُحفظ في صندوق صاحبه فقط.</p>
    </header>
    {sent !== undefined && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-bold text-emerald-300">تم إرسال الإشعار بنجاح إلى {Number(sent) || 0} حساب.</div>}
    <Card className="space-y-4">
      <div><h2 className="text-xl font-bold">إنشاء إشعار جديد</h2><p className="text-sm text-muted">اللغة العربية مطلوبة، والإنجليزية اختيارية. لا يمكن إرسال روابط خارجية.</p></div>
      <form action={sendNotification} className="space-y-4">
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" name="send_to_all" className="mt-1" />
          <span><b>إرسال إلى جميع المستخدمين النشطين</b><small className="block text-muted">سيتم استبعاد الحسابات المحظورة تلقائياً.</small></span>
        </label>
        <label className="block space-y-2 text-sm font-semibold">مستخدمون محددون <span className="font-normal text-muted">(اختياري عند اختيار الإرسال للجميع)</span>
          <select name="user_ids" multiple size={8} className="field min-h-44 w-full">
            {(recipients || []).map((u: {id:string;name:string;email:string|null}) => <option key={u.id} value={u.id}>{u.name || "بدون اسم"}{u.email ? " · " + u.email : ""}</option>)}
          </select>
          <small className="block text-muted">يمكن تحديد أكثر من مستخدم باستخدام الضغط المطوّل على الهاتف أو Ctrl على الكمبيوتر. الحد الأقصى 100 حساب في الإرسال المحدد.</small>
        </label>
        {recipientsError && <p className="text-sm text-red-400">تعذر تحميل قائمة المستخدمين: {recipientsError.message}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">العنوان بالعربية<input name="title_ar" required minLength={2} maxLength={160} className="field" placeholder="مثال: عرض جديد من TAIM STORE" /></label>
          <label className="space-y-1 text-sm font-semibold">العنوان بالإنجليزية<input name="title_en" maxLength={160} className="field" placeholder="Optional English title" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">نص الإشعار بالعربية<textarea name="body_ar" required minLength={2} maxLength={3000} rows={5} className="field" placeholder="اكتب تفاصيل الإشعار..." /></label>
          <label className="space-y-1 text-sm font-semibold">نص الإشعار بالإنجليزية<textarea name="body_en" maxLength={3000} rows={5} className="field" placeholder="Optional English message..." /></label>
        </div>
        <label className="block space-y-1 text-sm font-semibold">رابط داخلي اختياري<input name="link" maxLength={500} className="field" placeholder="/account/wallet" /><small className="block font-normal text-muted">مثال: /account/orders — الروابط الخارجية غير مسموحة.</small></label>
        <button className="rounded-xl bg-acc px-6 py-3 font-bold text-white">إرسال الإشعار</button>
      </form>
    </Card>
    <Card className="space-y-3">
      <div><h2 className="text-xl font-bold">سجل الإشعارات المرسلة</h2><p className="text-sm text-muted">آخر 20 عملية إرسال.</p></div>
      {historyError ? <Empty title="تعذر تحميل سجل الإرسال" hint={historyError.message} /> : !history?.length ? <Empty title="لا توجد إشعارات مرسلة بعد" /> :
        <div className="space-y-2">{history.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
          <div><b>{item.title_ar}</b><p className="text-xs text-muted">{new Date(item.created_at).toLocaleString("ar")}</p></div>
          <span className="rounded-full bg-surface px-3 py-1 text-xs">{item.send_to_all ? "جميع المستخدمين" : "مستخدمون محددون"} · {item.recipient_count} مستلم</span>
        </div>)}</div>}
    </Card>
  </main>;
}
