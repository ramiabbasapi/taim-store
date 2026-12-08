"use client";
/** حالة القائمة الجانبية تُدار بأصناف على <body> (sb-open على الجوال، sb-closed على الحاسوب) فيتشاركها الهيدر والقائمة بلا Context. */
export function toggleSidebar() {
  const b = document.body;
  if (window.matchMedia("(max-width:900px)").matches) { b.classList.toggle("sb-open"); return; }
  b.classList.toggle("sb-closed");
  try { localStorage.setItem("sb-closed", b.classList.contains("sb-closed") ? "1" : "0"); } catch { /* التخزين غير متاح: نتجاهل */ }
}
export function closeSidebarOnMobile() { document.body.classList.remove("sb-open"); }
