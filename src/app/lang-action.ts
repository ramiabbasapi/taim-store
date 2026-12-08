"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

/** يحفظ لغة الواجهة في كوكي (سنة) ويعيد رسم الصفحة الحالية. القيمة محصورة بـ ar/en. */
export async function setLang(formData: FormData) {
  const v = formData.get("lang") === "en" ? "en" : "ar";
  (await cookies()).set("lang", v, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  revalidatePath("/", "layout");
}
