"use client";

import { useState } from "react";

type FieldRow = {
  key: string;
  label_ar: string;
  label_en: string;
  type: "text" | "number" | "email" | "tel" | "password";
  required: boolean;
  min_length?: number;
  max_length?: number;
  pattern?: string;
  placeholder_ar?: string;
  help_ar?: string;
};

function normalize(raw: Record<string, unknown>, index: number, required: boolean): FieldRow {
  const key = typeof raw.key === "string" && /^[a-zA-Z0-9_.-]{1,64}$/.test(raw.key) ? raw.key : `field_${index + 1}`;
  const label = typeof raw.label_ar === "string" ? raw.label_ar : typeof raw.label_en === "string" ? raw.label_en : "";
  const type = ["text", "number", "email", "tel", "password"].includes(String(raw.type)) ? raw.type as FieldRow["type"] : "text";
  return {
    key, label_ar: label, label_en: label, type, required,
    ...(typeof raw.min_length === "number" ? { min_length: raw.min_length } : {}),
    ...(typeof raw.max_length === "number" ? { max_length: raw.max_length } : {}),
    ...(typeof raw.pattern === "string" ? { pattern: raw.pattern } : {}),
    ...(typeof raw.placeholder_ar === "string" ? { placeholder_ar: raw.placeholder_ar } : {}),
    ...(typeof raw.help_ar === "string" ? { help_ar: raw.help_ar } : {}),
  };
}

export default function PurchaseFieldsEditor({ requiredFields, optionalFields }: { requiredFields: Record<string, unknown>[]; optionalFields: Record<string, unknown>[] }) {
  const [fields, setFields] = useState<FieldRow[]>([
    ...requiredFields.map((f, i) => normalize(f, i, true)),
    ...optionalFields.map((f, i) => normalize(f, requiredFields.length + i, false)),
  ]);
  const [nextId, setNextId] = useState(() => Math.max(fields.length, ...fields.map((field) => Number(/^custom_(\\d+)$/.exec(field.key)?.[1] || 0))) + 1);
  const required = fields.filter((f) => f.required);
  const optional = fields.filter((f) => !f.required);

  function update(index: number, patch: Partial<FieldRow>) {
    setFields((current) => current.map((field, i) => i === index ? { ...field, ...patch, label_en: patch.label_ar ?? field.label_ar } : field));
  }

  return (
    <section className="space-y-3 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-bold">حقول نموذج الشراء</h3><p className="text-xs text-muted">أضف أي عدد تحتاجه واكتب الاسم الذي سيظهر للعميل. لا توجد أسماء جاهزة مفروضة.</p></div>
        <button type="button" disabled={fields.length >= 50} onClick={() => { setFields((current) => [...current, { key: `custom_${nextId}`, label_ar: "", label_en: "", type: "text", required: true }]); setNextId((n) => n + 1); }} className="rounded-lg bg-acc px-3 py-2 text-sm font-bold text-white disabled:opacity-50">+ إضافة حقل</button>
      </div>
      <input type="hidden" name="required_fields" value={JSON.stringify(required)} />
      <input type="hidden" name="optional_fields" value={JSON.stringify(optional)} />
      {!fields.length && <p className="rounded-lg border border-dashed border-line p-4 text-center text-sm text-muted">لم تضف أي حقول إضافية لهذا المنتج.</p>}
      {fields.map((field, index) => (
        <div key={field.key} className="grid gap-2 rounded-lg bg-black/5 p-3 dark:bg-white/5 sm:grid-cols-[minmax(0,1fr)_130px_auto_auto] sm:items-end">
          <label className="text-sm">اسم الحقل الذي سيظهر للعميل
            <input value={field.label_ar} required maxLength={100} onChange={(e) => update(index, { label_ar: e.target.value })} className="field mt-1" placeholder="اكتب اسم الحقل" />
          </label>
          <label className="text-sm">نوع الإدخال
            <select value={field.type} onChange={(e) => update(index, { type: e.target.value as FieldRow["type"] })} className="field mt-1">
              <option value="text">نص</option><option value="password">كلمة مرور (تظهر للإدارة)</option><option value="email">بريد إلكتروني</option><option value="number">رقم</option><option value="tel">هاتف</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={field.required} onChange={(e) => update(index, { required: e.target.checked })} /> إلزامي</label>
          <button type="button" onClick={() => setFields((current) => current.filter((_, i) => i !== index))} className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-500">حذف</button>
          <p className="text-xs text-muted sm:col-span-4">طلب {index + 1}</p>
        </div>
      ))}
      <p className="text-xs text-muted">الحد الأقصى 50 حقلاً لكل منتج. حقول كلمة المرور تُحفظ ضمن بيانات الطلب وتظهر للإدارة المخوّلة بشكل واضح لإدخالها لدى مزوّد الخدمة.</p>
    </section>
  );
}
