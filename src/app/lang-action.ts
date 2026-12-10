"use server";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/** Save the language preference and return to the same route so every server-rendered page is rebuilt. */
export async function setLang(formData: FormData) {
  const v = formData.get("lang") === "en" ? "en" : "ar";
  (await cookies()).set("lang", v, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  revalidatePath("/", "layout");
  const requestHeaders = await headers();
  const currentPath = requestHeaders.get("x-pathname") || "/";
  const currentSearch = requestHeaders.get("x-search") || "";
  redirect(currentPath.startsWith("/") && !currentPath.startsWith("//") ? currentPath + currentSearch : "/");
}
