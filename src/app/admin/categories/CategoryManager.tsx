"use client";

import { useMemo, useState } from "react";
import { Card, Empty } from "@/components/ui";
import { deleteCategory, disableCategory, saveCategory } from "./actions";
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

type Props = { categories: CategoryRow[] };
const PAGE_SIZE = 20;

function Pagination({
  total,
  page,
  onPageChange,
}: {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pageCount <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-3 pt-2" dir="rtl">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-40"
      >
        السابق
      </button>
      <span className="text-sm text-muted">صفحة {page} من {pageCount}</span>
      <button
        type="button"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-40"
      >
        التالي
      </button>
    </div>
  );
}

export default function CategoryManager({ categories }: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [mainPage, setMainPage] = useState(1);
  const [subPage, setSubPage] = useState(1);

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
    <BrandedImageForm action={saveCategory} titleField="title" transformImage={false} className="grid gap-3 sm:grid-cols-2">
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
      {category && category.parent_id === null ? (
        <>
          <input type="hidden" name="parent_id" value="" />
          <div className="text-sm">
            <span className="text-muted">نوع القسم</span>
            <p className="field mt-1">قسم رئيسي</p>
          </div>
        </>
      ) : (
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
      )}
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
      <div className="sm:col-span-2 space-y-2">
        <label className="block text-sm font-medium">صورة القسم</label>
        {category?.image_url && (
          <div className="flex items-center gap-3 rounded-xl border border-line p-2">
            <img src={category.image_url} alt={category.title} className="h-20 w-20 rounded-lg object-cover" />
            <span className="text-xs text-muted">الصورة الحالية — اختر صورة جديدة لاستبدالها</span>
          </div>
        )}
        <label className="block text-sm">
          {category?.image_url ? "استبدال صورة القسم" : "رفع صورة للقسم"}
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" />
          <span className="mt-1 block text-xs text-muted">سيتم حفظ الصورة كما هي دون إضافة قالب المنتج · JPG / PNG / WEBP · حتى 5 MB</span>
        </label>
      </div>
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
        {category.active ? (
          <form action={disableCategory}>
            <input type="hidden" name="id" value={category.id} />
            <button className="rounded-lg border border-line px-3 py-2 text-xs">تعطيل</button>
          </form>
        ) : (
          <span className="rounded-lg border border-line px-3 py-2 text-xs text-muted">متوقف</span>
        )}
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
      <Card>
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
            setMainPage(1);
            setSubPage(1);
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
              onClick={() => {
                setSearch("");
                setSearchInput("");
                setMainPage(1);
                setSubPage(1);
              }}
              className="rounded-xl border border-line px-4 py-2"
            >
              مسح
            </button>
          )}
        </form>
        {search && <p className="mt-2 text-xs text-muted">نتائج البحث عن: {search}</p>}
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">الأقسام الرئيسية</h2>
            <p className="text-xs text-muted">الأقسام الأساسية التي لا تتبع لقسم آخر</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1 text-sm">{filteredMain.length}</span>
        </div>
        {filteredMain.length ? (
          <>
            {filteredMain
              .slice((mainPage - 1) * PAGE_SIZE, mainPage * PAGE_SIZE)
              .map(categoryCard)}
            <Pagination
              total={filteredMain.length}
              page={mainPage}
              onPageChange={setMainPage}
            />
          </>
        ) : (
          <Empty
            title={search ? "لا توجد أقسام رئيسية مطابقة" : "لا توجد أقسام رئيسية"}
            hint={search ? "جرّب كلمة بحث أخرى." : "أضف قسماً رئيسياً جديداً من النموذج أعلاه."}
          />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">الأقسام الفرعية</h2>
            <p className="text-xs text-muted">جميع الأقسام المرتبطة بقسم رئيسي</p>
          </div>
          <span className="rounded-full border border-line px-3 py-1 text-sm">{filteredSub.length}</span>
        </div>
        {filteredSub.length ? (
          <>
            {filteredSub
              .slice((subPage - 1) * PAGE_SIZE, subPage * PAGE_SIZE)
              .map(categoryCard)}
            <Pagination
              total={filteredSub.length}
              page={subPage}
              onPageChange={setSubPage}
            />
          </>
        ) : (
          <Empty
            title={search ? "لا توجد أقسام فرعية مطابقة" : "لا توجد أقسام فرعية"}
            hint={search ? "جرّب كلمة بحث أخرى." : "الأقسام الفرعية التي تضيفها ستظهر هنا."}
          />
        )}
      </section>
    </div>
  );
}
