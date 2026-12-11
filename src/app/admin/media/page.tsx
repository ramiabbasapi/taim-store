import { requirePermission } from "@/lib/auth";
import Image from "next/image";
import { Card, Empty } from "@/components/ui";
import { deleteManagedMedia } from "./actions";

export const dynamic = "force-dynamic";

const MEDIA_FOLDERS = [
  ["products", "صور المنتجات"],
  ["categories", "صور الأقسام"],
  ["banners", "البنرات"],
  ["payment-methods", "المحافظ ووسائل الإيداع"],
  ["brand", "هوية الموقع والشعار"],
] as const;

export default async function AdminMediaLibrary() {
  const { sb } = await requirePermission("settings.manage");
  const results = await Promise.all(MEDIA_FOLDERS.map(async ([folder, label]) => {
    const { data, error } = await sb.storage.from("product-images").list(`media/${folder}`, {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" },
    });
    const files = (data || []).filter((item) => item.id && item.name).map((item) => {
      const path = `media/${folder}/${item.name}`;
      const { data: url } = sb.storage.from("product-images").getPublicUrl(path);
      return { path, url: url.publicUrl, name: item.name, createdAt: item.created_at || null };
    });
    return { folder, label, files, error: error?.message || null };
  }));
  const total = results.reduce((sum, group) => sum + group.files.length, 0);

  return <main className="space-y-5 py-6" dir="rtl">
    <header>
      <p className="text-sm font-semibold text-acc">TAIM STORE / MEDIA</p>
      <h1 className="mt-1 text-3xl font-bold">مكتبة الوسائط</h1>
      <p className="mt-2 text-sm text-muted">مركز موحد لمعاينة الصور التي ترفعها من نماذج المنتجات والأقسام والبنرات ووسائل الإيداع وهوية المتجر.</p>
      <p className="mt-1 text-xs text-muted">إجمالي الصور المعروضة: {total} · يعرض حتى 100 صورة في كل قسم.</p>
    </header>
    {results.map((group) => <section key={group.folder} className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">{group.label}</h2><span className="text-xs text-muted">{group.files.length} صورة</span></div>
      {group.error ? <Empty title="تعذر تحميل الصور" hint={group.error} /> : group.files.length === 0
        ? <Card><p className="text-sm text-muted">لا توجد صور مرفوعة في هذا القسم بعد.</p></Card>
        : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {group.files.map((file) => <Card key={file.path} className="space-y-2">
            <a href={file.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-black/10">
              <Image src={file.url} alt={file.name} width={360} height={180} unoptimized className="h-36 w-full object-contain" />
            </a>
            <p className="truncate text-xs text-muted" dir="ltr">{file.name}</p>
            <form action={deleteManagedMedia}>
              <input type="hidden" name="path" value={file.path} />
              <button className="w-full rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-400">حذف الصورة إذا لم تكن مرتبطة</button>
            </form>
          </Card>)}
        </div>}
    </section>)}
    <Card><p className="text-xs text-muted">إثباتات الإيداع والإيصالات الخاصة لا تظهر هنا؛ تبقى في مساحات تخزين خاصة ولا تُعرض بروابط عامة.</p></Card>
  </main>;
}
