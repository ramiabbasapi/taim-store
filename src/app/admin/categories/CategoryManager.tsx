"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import HomeCategoryOrder from "./HomeCategoryOrder";
import { Card, Empty } from "@/components/ui";
import { deleteCategory, setCategoryActive, setAswadCategoryVisibility, saveCategory } from "./actions";
import BrandedImageForm from "@/components/admin/BrandedImageForm";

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
};

type AswadCategory = { id: number; name: string; parentId: number | null; image?: string | null };
type Props = {
  categories: CategoryRow[];
  aswadCategories: AswadCategory[];
  hiddenAswadIds: number[];
  homeOrder: { taim: number[]; aswad: number[] };
};

export default function CategoryManager({ categories, aswadCategories, hiddenAswadIds, homeOrder }: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "taim" | "aswad">("all");
  const [sectionView, setSectionView] = useState<"main" | "sub" | "products">("main");

  const mainCategories = useMemo(
    () => categories.filter((category) => category.parent_id === null),
    [categories],
  );
  const subCategories = useMemo(
    () => categories.filter((category) => category.parent_id !== null),
    [categories],
  );

  const parentNames = useMemo(
    () => new Map(mainCategories.map((category) => [category.id, category.title])),
    [mainCategories],
  );

  const matches = (category: CategoryRow) => {
    if (!search) return true;
    const parentName = category.parent_id
      ? parentNames.get(category.parent_id) || ""
      : "";
    return [
      category.title,
      category.title_en || "",
      category.emoji || "",
      parentName,
    ].some((value) => value.toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar")));
  };

  const filteredMain = mainCategories.filter(matches);
  const filteredSub = subCategories.filter(matches);

  const categoryForm = (category: CategoryRow | null = null) => (
    <BrandedImageForm action={saveCategory} titleField="title" className="grid gap-3 sm:grid-cols-2">
      {category && (
        <>
          <input type="hidden" name="id" value={category.id} />
          <input type="hidden" name="image_url" value={category.image_url || ""} />
        </>
      )}
      <label className="text-sm">
        اسم القسم عربي
        <input name="title" required defaultValue={category?.title || ""} className="field mt-1" />
      </label>
      <label className="text-sm">
        English name
        <input name="title_en" defaultValue={category?.title_en || ""} className="field mt-1" />
      </label>
      <label className="text-sm">
        القسم الرئيسي
        <select
          name="parent_id"
          defaultValue={category?.parent_id || ""}
          className="field mt-1"
        >
          <option value="">قسم رئيسي</option>
          {mainCategories
            .filter((item) => item.id !== category?.id)
            .map((item) => (
              <option key={item.id} value={item.id}>{item.title}</option>
            ))}
        </select>
      </label>
      <label className="text-sm">
        الرمز التعبيري
        <input name="emoji" defaultValue={category?.emoji || "🎮"} className="field mt-1" />
      </label>
      <label className="text-sm">
        الوصف العربي
        <input name="description_ar" defaultValue={category?.description_ar || ""} className="field mt-1" />
      </label>
      <label className="text-sm">
        English description
        <input name="description_en" defaultValue={category?.description_en || ""} className="field mt-1" />
      </label>
      <label className="text-sm sm:col-span-2">
        صورة القسم من المعرض
        {category?.image_url && <div className="mb-2 flex items-center gap-3"><img src={category.image_url} alt={category.title} className="h-16 w-16 rounded-xl border border-line object-cover" /><span className="text-xs text-muted">الصورة الحالية للقسم</span></div>}
        <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" />
        <span className="mt-1 block text-xs text-muted">اختر صورة جديدة لاستبدال الحالية · JPG / PNG / WEBP · حتى 5 MB</span>
      </label>
      <label className="text-sm">
        الترتيب
        <input name="sort" type="number" defaultValue={category?.sort || 0} className="field mt-1" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={category ? category.active : true} />
        فعال
      </label>
      <button className="rounded-xl bg-acc px-4 py-2 font-bold text-white sm:col-span-2">
        {category ? "حفظ التعديلات" : "إضافة القسم"}
      </button>
    </BrandedImageForm>
  );

  const categoryCard = (category: CategoryRow) => (
    <Card key={category.id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-base">{category.emoji} {category.title}</b>
            <span className="rounded-full border border-line px-2 py-1 text-[11px] text-muted">
              {category.active ? "فعال" : "معطل"}
            </span>
          </div>
          {category.title_en && <p className="mt-1 text-xs text-muted" dir="ltr">{category.title_en}</p>}
          {category.parent_id && (
            <p className="mt-1 text-xs text-muted">
              القسم الرئيسي: {parentNames.get(category.parent_id) || "غير معروف"}
            </p>
          )}
        </div>
        {category.active && <Link href={`/admin/products?category=${category.id}`} className="rounded-lg border border-acc/40 px-3 py-2 text-xs text-acc">+ إضافة منتج</Link>}
        <form action={setCategoryActive}>
          <input type="hidden" name="id" value={category.id} />
          <input type="hidden" name="active" value={category.active ? "false" : "true"} />
          <button className={`rounded-lg border px-3 py-2 text-xs ${category.active ? "border-amber-500/40 text-amber-300" : "border-emerald-500/40 text-emerald-300"}`}>
            {category.active ? "إخفاء من المتجر" : "إعادة الإظهار"}
          </button>
        </form>
        <form
          action={deleteCategory}
          onSubmit={(event) => {
            if (!window.confirm(`هل أنت متأكد من حذف القسم «${category.title}»؟ لن يُحذف إلا إذا كان فارغاً ولا يحتوي على أقسام فرعية أو منتجات.`)) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="id" value={category.id} />
          <button type="submit" className="rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-400">حذف القسم</button>
        </form>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium text-acc">تعديل القسم</summary>
        <div className="pt-4">{categoryForm(category)}</div>
      </details>
    </Card>
  );

  return (
    <div className="space-y-5">
      <Card className="space-y-3">
        <div><h2 className="text-lg font-bold">مصدر الأقسام المعروض</h2><p className="text-xs text-muted">اختر مجموعة واحدة لتظهر لك أثناء الإدارة، دون حذف أو تعديل بيانات المصدر الآخر.</p></div>
        <div className="grid grid-cols-3 gap-2">
          {([{id:"all",label:"الكل"},{id:"taim",label:"أقسام TAIM"},{id:"aswad",label:"أقسام ASWAD"}] as const).map(option => <button key={option.id} type="button" onClick={() => setSourceFilter(option.id)} aria-pressed={sourceFilter === option.id} className={`rounded-xl border px-3 py-3 text-sm font-bold transition ${sourceFilter === option.id ? "border-acc bg-acc/10 text-acc" : "border-line text-muted hover:border-acc/50"}`}>{option.label}</button>)}
        </div>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">اختر نوع الإدارة</h2>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => setSectionView("main")} aria-pressed={sectionView === "main"} className={`rounded-xl border px-3 py-3 text-sm font-bold ${sectionView === "main" ? "border-acc bg-acc/10 text-acc" : "border-line text-muted"}`}>الأقسام الرئيسية</button>
          <button type="button" onClick={() => setSectionView("sub")} aria-pressed={sectionView === "sub"} className={`rounded-xl border px-3 py-3 text-sm font-bold ${sectionView === "sub" ? "border-acc bg-acc/10 text-acc" : "border-line text-muted"}`}>الأقسام الفرعية</button>
          <button type="button" onClick={() => setSectionView("products")} aria-pressed={sectionView === "products"} className={`rounded-xl border px-3 py-3 text-sm font-bold ${sectionView === "products" ? "border-acc bg-acc/10 text-acc" : "border-line text-muted"}`}>المنتجات</button>
        </div>
      </Card>
      {sectionView === "products" ? (
        <Card className="space-y-3">
          <h2 className="text-xl font-bold">إدارة المنتجات بشكل مستقل</h2>
          <p className="text-sm text-muted">قائمة المنتجات ونماذج تعديلها موجودة في صفحة مستقلة حتى تبقى إدارة الأقسام خفيفة وواضحة.</p>
          <Link href="/admin/products" className="inline-flex w-fit rounded-xl bg-acc px-5 py-3 font-bold text-white">الانتقال إلى إدارة المنتجات</Link>
        </Card>
      ) : (
      <>
      {sourceFilter !== "aswad" && <><Card>
        <h2 className="mb-3 text-xl font-bold">إضافة قسم جديد</h2>
        {categoryForm()}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">البحث عن قسم</h2>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput.trim());
          }}
        >
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="ابحث باسم القسم أو الاسم الإنجليزي أو القسم الرئيسي..."
            className="field min-w-0 flex-1"
            aria-label="البحث عن قسم"
          />
          <button type="submit" className="rounded-xl bg-acc px-5 py-2 font-bold text-white">
            بحث
          </button>
          {search && (
            <button
              type="button"
              onClick={() => { setSearch(""); setSearchInput(""); }}
              className="rounded-xl border border-line px-4 py-2"
            >
              مسح
            </button>
          )}
        </form>
        {search && <p className="mt-2 text-xs text-muted">نتائج البحث عن: {search}</p>}
      </Card></>}

      {sourceFilter !== "aswad" && sectionView === "main" && <><HomeCategoryOrder title="ترتيب أقسام TAIM الرئيسية على الصفحة الرئيسية" source="taim" categories={mainCategories.filter(c => c.active).map(c => ({ id: c.id, title: c.title }))} initialOrder={homeOrder.taim} />

      </>}
      {sourceFilter !== "taim" && sectionView === "main" && <><section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">أقسام ASWAD المستوردة</h2>
            <p className="text-xs text-muted">إخفاء القسم الرئيسي يخفي جميع أقسامه الفرعية من واجهة المتجر، من دون حذفها أو التأثير على المزامنة.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-line px-3 py-1 text-sm">{aswadCategories.length} قسم · {hiddenAswadIds.length} مخفي</span><Link href="/admin/providers#aswad-category-images" className="rounded-lg border border-acc px-3 py-2 text-xs font-semibold text-acc">تعديل صور أقسام ASWAD</Link></div>
        </div>
        {aswadCategories.length ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {aswadCategories.map(category => {
              const hidden = hiddenAswadIds.includes(category.id);
              return <div key={category.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel p-3">
                <div className="min-w-0"><b className="block truncate">{category.name}</b><span className="text-xs text-muted" dir="ltr">ASWAD · #{category.id}</span></div>
                <form action={setAswadCategoryVisibility}>
                  <input type="hidden" name="id" value={category.id} />
                  <input type="hidden" name="hidden" value={hidden ? "false" : "true"} />
                  <button className={`shrink-0 rounded-lg border px-3 py-2 text-xs ${hidden ? "border-emerald-500/40 text-emerald-300" : "border-amber-500/40 text-amber-300"}`}>
                    {hidden ? "إعادة الإظهار" : "إخفاء"}
                  </button>
                </form>
              </div>;
            })}
          </div>
        ) : <Empty title="لم يتم العثور على أقسام ASWAD" hint="تأكد من وجود مزامنة محفوظة لكتالوج ASWAD." />}
      </section>

      <HomeCategoryOrder title="ترتيب أقسام ASWAD الرئيسية على الصفحة الرئيسية" source="aswad" categories={aswadCategories.filter(c => !hiddenAswadIds.includes(c.id)).map(c => ({ id: c.id, title: c.name }))} initialOrder={homeOrder.aswad} />

      </>}
      {sourceFilter !== "aswad" && sectionView === "main" && <><section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">الأقسام الرئيسية</h2>
            <p className="text-xs text-muted">الأقسام الأساسية التي لا تتبع لقسم آخر</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1 text-sm">{filteredMain.length}</span>
        </div>
        {filteredMain.length ? filteredMain.map(categoryCard) : (
          <Empty
            title={search ? "لا توجد أقسام رئيسية مطابقة" : "لا توجد أقسام رئيسية"}
            hint={search ? "جرّب كلمة بحث أخرى." : "أضف قسماً رئيسياً جديداً من النموذج أعلاه."}
          />
        )}
      </section></>}
      {sourceFilter !== "aswad" && sectionView === "sub" && <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">الأقسام الفرعية</h2>
            <p className="text-xs text-muted">جميع الأقسام المرتبطة بقسم رئيسي</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1 text-sm">{filteredSub.length}</span>
        </div>
        {filteredSub.length ? filteredSub.map(categoryCard) : (
          <Empty
            title={search ? "لا توجد أقسام فرعية مطابقة" : "لا توجد أقسام فرعية"}
            hint={search ? "جرّب كلمة بحث أخرى." : "الأقسام الفرعية التي تضيفها ستظهر هنا."}
          />
        )}
      </section>}
      </>)}
    </div>
  );
}
