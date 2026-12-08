/** حالات التذاكر: [النص، لون الشارة]. في ملف مستقل لأن Next لا يسمح بتصدير ثوابت إضافية من ملفات page. */
export const TICKET_STATUS: Record<string, [string, string]> = {
  open: ["مفتوحة", "warn"], in_progress: ["قيد المعالجة", ""], waiting_user: ["بانتظارك", "warn"], resolved: ["تم الحل", "ok"], archived: ["مؤرشفة", ""],
};
