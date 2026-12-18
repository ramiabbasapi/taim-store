/** تحويل رموز أخطاء قاعدة البيانات إلى رسائل عربية مفهومة. */
const MAP: Record<string, string> = {
  AUTH: "يجب تسجيل الدخول أولاً",
  BANNED: "الحساب موقوف أو مجمّد",
  MAINT: "المتجر في وضع الصيانة حالياً",
  NO_PRODUCT: "المنتج غير متاح",
  NO_VARIANT: "الباقة غير متاحة",
  BAD_TARGET: "المعرّف أو الرقم المُدخل غير صالح لهذا المنتج",
  BAD_QTY: "الكمية خارج الحدود المسموحة",
  LOW_BALANCE: "رصيدك غير كافٍ، اشحن محفظتك أولاً",
  INSUFFICIENT_STOCK_CODES: "الكمية المطلوبة غير متوفرة حالياً في المخزون. لم يُخصم أي مبلغ من رصيدك.",
  MINIMUM_ORDER_AMOUNT: "قيمة الطلب أقل من الحد الأدنى القابل للخصم (0.01 دولار). زِد الكمية أو تواصل مع الإدارة.",
  API_PROVIDER_MAPPING_REQUIRED: "هذه الخدمة غير جاهزة للتنفيذ التلقائي. تأكد من تفعيل المزود وربط الخدمة بشكل صحيح.",
  PROVIDER_QUANTITY_NOT_ALLOWED: "الكمية المحددة غير مسموحة من مزود الخدمة. اختر إحدى الكميات المتاحة.",
  RATE: "طلبات كثيرة خلال وقت قصير، حاول بعد دقيقة",
  BAD_IDEM: "طلب غير صالح، أعد تحميل الصفحة",
  FORBIDDEN: "لا تملك صلاحية لهذه العملية",
};
export function dbMessage(err: { message?: string } | null | undefined): string {
  const m = err?.message ?? "";
  for (const k of Object.keys(MAP)) if (m.includes(k)) return MAP[k];
  return "حدث خطأ غير متوقع، حاول مرة أخرى";
}
