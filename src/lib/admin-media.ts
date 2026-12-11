import "server-only";

import { randomUUID } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof supabaseServer>>;

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const ALLOWED_FOLDERS = new Set([
  "products",
  "categories",
  "banners",
  "payment-methods",
  "brand",
]);

/** Validate image bytes, then upload to the existing public product-images bucket. */
export async function uploadPublicMedia(
  sb: SupabaseServerClient,
  file: FormDataEntryValue | null,
  folder: string,
) {
  if (!ALLOWED_FOLDERS.has(folder)) throw new Error("وجهة الصورة غير مسموحة");
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) {
    throw new Error("اختر صورة لا يتجاوز حجمها 5 ميغابايت");
  }

  const extension = MIME_EXTENSIONS[file.type];
  if (!extension) throw new Error("الصيغ المدعومة JPG وPNG وWEBP فقط");

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = header.length >= 8 && header[0] === 0x89 && header[1] === 0x50
    && header[2] === 0x4e && header[3] === 0x47;
  const isWebp = header.length >= 12
    && String.fromCharCode(...header.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...header.slice(8, 12)) === "WEBP";

  if (!(isJpeg || isPng || isWebp)) {
    throw new Error("محتوى الملف لا يطابق صيغة الصورة المسموحة");
  }

  const path = `media/${folder}/${randomUUID()}.${extension}`;
  const { error } = await sb.storage.from("product-images").upload(path, file, {
    contentType: file.type,
    upsert: false,
    cacheControl: "3600",
  });
  if (error) throw new Error("تعذر رفع الصورة. تحقق من صلاحيات التخزين ثم أعد المحاولة.");

  const { data } = sb.storage.from("product-images").getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}

/** Remove only a newly uploaded object when its database write fails. */
export async function rollbackPublicMedia(
  sb: SupabaseServerClient,
  path: string | null,
) {
  if (!path || !path.startsWith("media/")) return;
  await sb.storage.from("product-images").remove([path]);
}
