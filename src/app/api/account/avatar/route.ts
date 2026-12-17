import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function redirectTo(request: NextRequest, status: string) {
  return NextResponse.redirect(new URL(`/account/avatar?avatar=${status}`, request.url), 303);
}

function getAvatarPath(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const marker = "/storage/v1/object/public/avatars/";
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return null;
    const path = decodeURIComponent(parsed.pathname.slice(index + marker.length));
    return path && !path.split("/").some((part) => part === "..") ? path : null;
  } catch {
    return null;
  }
}

function hasValidImageSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") {
    return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
      && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (mime === "image/webp") {
    return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export async function POST(request: NextRequest) {
  const { sb, user } = await requireUser();
  const formData = await request.formData();
  const action = String(formData.get("action") || "upload");
  const admin = supabaseAdmin();

  const { data: currentProfile, error: profileReadError } = await sb
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .single();
  if (profileReadError) return redirectTo(request, "error");

  const oldPath = getAvatarPath(currentProfile?.avatar_url);

  if (action === "remove") {
    const { error } = await sb.from("profiles").update({ avatar_url: null }).eq("id", user.id);
    if (error) return redirectTo(request, "error");
    if (oldPath) {
      const { error: removeError } = await admin.storage.from("avatars").remove([oldPath]);
      if (removeError) console.error("Profile avatar cleanup failed", removeError);
    }
    return redirectTo(request, "removed");
  }

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) return redirectTo(request, "invalid");
  if (file.size > MAX_AVATAR_BYTES) return redirectTo(request, "large");
  const extension = MIME_EXTENSIONS[file.type];
  if (!extension) return redirectTo(request, "invalid");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasValidImageSignature(bytes, file.type)) return redirectTo(request, "invalid");

  const path = `${user.id}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await admin.storage.from("avatars").upload(path, bytes, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (uploadError) {
    console.error("Profile avatar upload failed", uploadError);
    return redirectTo(request, "error");
  }

  const { data: publicUrl } = admin.storage.from("avatars").getPublicUrl(path);
  const { error: updateError } = await sb.from("profiles").update({ avatar_url: publicUrl.publicUrl }).eq("id", user.id);
  if (updateError) {
    await admin.storage.from("avatars").remove([path]);
    console.error("Profile avatar save failed", updateError);
    return redirectTo(request, "error");
  }

  if (oldPath) {
    const { error: removeError } = await admin.storage.from("avatars").remove([oldPath]);
    if (removeError) console.error("Previous profile avatar cleanup failed", removeError);
  }

  return redirectTo(request, "updated");
}
