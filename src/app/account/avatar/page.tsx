import Image from "next/image";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  updated: "تم تحديث صورتك الشخصية بنجاح.",
  removed: "تم حذف الصورة الشخصية والعودة إلى الصورة الافتراضية.",
  invalid: "اختر صورة بصيغة JPG أو PNG أو WEBP صالحة.",
  large: "حجم الصورة يتجاوز الحد المسموح (2 ميغابايت).",
  error: "تعذر حفظ الصورة حالياً. حاول مجدداً.",
};

export default async function AccountAvatar({ searchParams }: { searchParams: Promise<{ avatar?: string }> }) {
  const { sb, user } = await requireUser();
  const [{ data: profile }, { avatar: status }] = await Promise.all([
    sb.from("profiles").select("name,avatar_url").eq("id", user.id).single(),
    searchParams,
  ]);
  const name = profile?.name?.trim() || user.email || "TAIM";
  const message = status ? messages[status] : null;
  const isError = status === "invalid" || status === "large" || status === "error";

  return (
    <div>
      <PageHead title="الصورة الشخصية" icon="user" back="/account/security" />
      <section className="panel mx-auto max-w-xl">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 grid h-32 w-32 place-items-center overflow-hidden rounded-full border-2 border-line bg-panel2 text-4xl font-extrabold text-white">
            {profile?.avatar_url ? (
              <Image src={profile.avatar_url} alt="الصورة الشخصية" width={128} height={128} unoptimized className="h-full w-full object-cover" />
            ) : (
              name[0]?.toUpperCase() || "T"
            )}
          </div>
          <h2 className="text-xl font-bold">{name}</h2>
          <p className="mt-2 max-w-sm text-sm leading-7 text-muted">أضف صورة تظهر بجانب اسمك في المتجر. هذه الخطوة اختيارية، ويمكنك حذف الصورة والعودة إلى الرمز الافتراضي بأي وقت.</p>
        </div>

        {message && <p role={isError ? "alert" : "status"} className={`mg-msg mt-4 ${isError ? "err" : ""}`}>{message}</p>}

        <form action="/api/account/avatar" method="post" encType="multipart/form-data" className="mt-5 space-y-3">
          <input type="hidden" name="action" value="upload" />
          <label className="block text-sm font-semibold">اختيار صورة شخصية
            <input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" required className="field mt-2 w-full" />
          </label>
          <p className="text-xs text-muted">الصيغ المدعومة: JPG وPNG وWEBP. الحد الأقصى: 2 ميغابايت.</p>
          <button type="submit" className="btn-solid w-full">رفع وحفظ الصورة</button>
        </form>

        {profile?.avatar_url && (
          <form action="/api/account/avatar" method="post" className="mt-3">
            <input type="hidden" name="action" value="remove" />
            <button type="submit" className="w-full rounded-xl border border-red-500/40 px-4 py-3 font-semibold text-red-500">حذف الصورة الشخصية</button>
          </form>
        )}
        <Link href="/account/security" className="mt-4 block text-center text-sm text-muted underline">العودة إلى إعدادات الحساب</Link>
      </section>
    </div>
  );
}
