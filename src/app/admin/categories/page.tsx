import { requirePermission } from "@/lib/auth";
import { Empty } from "@/components/ui";
import CategoryManager from "./CategoryManager";

export const dynamic = "force-dynamic";

type AswadCategory = { id: number; name: string; parentId: number | null; image?: string | null };

type CategoryRow = {
  id: number;
  parent_id: number | null;
  title: string;
  title_en: string | null;
  emoji: string | null;
  description_ar: string | null;
  description_en: string | null;
  sort: number;
  active: boolean;
  image_url?: string | null;
  slug?: string | null;
};

export default async function AdminCategories() {
  const { sb } = await requirePermission("catalog.manage");
  const columns =
    "id,parent_id,title,title_en,emoji,description_ar,description_en,sort,active,slug";
  const [{ data: aswadSnapshot }, { data: hiddenSetting }, { data: orderSetting }] = await Promise.all([
    sb.from("settings").select("value").eq("key", "aswad_catalog").maybeSingle(),
    sb.from("settings").select("value").eq("key", "aswad_hidden_categories").maybeSingle(),
    sb.from("settings").select("value").eq("key", "home_category_order").maybeSingle(),
  ]);
  let aswadCategories: AswadCategory[] = [];
  let hiddenAswadIds: number[] = [];
  try {
    const snapshot = JSON.parse(aswadSnapshot?.value || "{}");
    aswadCategories = Array.isArray(snapshot.categories)
      ? snapshot.categories.filter((item: any) => Number.isSafeInteger(Number(item.id)) && typeof item.name === "string" && (item.parentId === null || Number.isSafeInteger(Number(item.parentId))))
      : [];
  } catch { aswadCategories = []; }
  try {
    const parsed = JSON.parse(hiddenSetting?.value || "[]");
    hiddenAswadIds = Array.isArray(parsed) ? parsed.map(Number).filter(Number.isSafeInteger) : [];
  } catch { hiddenAswadIds = []; }
  const aswadMainCategories = aswadCategories.filter(category => category.parentId === null).sort((a,b) => a.name.localeCompare(b.name, "ar"));
  let homeOrder: { taim: number[]; aswad: number[] } = { taim: [], aswad: [] };
  try {
    const parsed = JSON.parse(orderSetting?.value || "{}");
    if (parsed && typeof parsed === "object") {
      homeOrder = {
        taim: Array.isArray(parsed.taim) ? parsed.taim.map(Number).filter(Number.isSafeInteger) : [],
        aswad: Array.isArray(parsed.aswad) ? parsed.aswad.map(Number).filter(Number.isSafeInteger) : [],
      };
    }
  } catch { homeOrder = { taim: [], aswad: [] }; }


  const withImage = await sb
    .from("categories")
    .select(columns + ",image_url")
    .order("sort")
    .order("id");

  const result = withImage.error
    ? await sb.from("categories").select(columns).order("sort").order("id")
    : withImage;

  // Supplier-managed categories remain stored for history, but must not pollute TAIM's native manager.
  const categories = ((result.data || []) as CategoryRow[]).filter((category) =>
    !category.slug?.startsWith("alzaeem-cat-") &&
    category.slug !== "alzaeem-store-catalog-root" &&
    category.slug !== "aswad-hidden"
  );

  return (
    <main className="space-y-5 py-6" dir="rtl">
      <header>
        <p className="text-sm text-acc">TAIM STORE / ADMIN</p>
        <h1 className="text-3xl font-bold">الأقسام والتصنيفات</h1>
        <p className="mt-1 text-sm text-muted">
          إدارة الأقسام الرئيسية والفرعية والبحث عنها وتعديلها.
        </p>
      </header>
      {result.error ? (
        <Empty title="تعذر تحميل الأقسام" hint={result.error.message} />
      ) : (
        <CategoryManager categories={categories} aswadCategories={aswadMainCategories} hiddenAswadIds={hiddenAswadIds} homeOrder={homeOrder} />
      )}
    </main>
  );
}
