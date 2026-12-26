"use client";

import { useMemo, useState } from "react";
import { saveHomeCategoryOrder } from "./actions";

type Category = { id: number; title: string };

export default function HomeCategoryOrder({
  title,
  source,
  categories,
  initialOrder,
}: {
  title: string;
  source: "taim" | "aswad";
  categories: Category[];
  initialOrder: number[];
}) {
  const validIds = useMemo(() => new Set(categories.map(category => category.id)), [categories]);
  const [order, setOrder] = useState<number[]>(() => {
    const saved = [...new Set(initialOrder.filter(id => validIds.has(id)))];
    return [...saved, ...categories.map(category => category.id).filter(id => !saved.includes(id))];
  });
  const byId = useMemo(() => new Map(categories.map(category => [category.id, category.title])), [categories]);

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    setOrder(current => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-panel p-4">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-xs text-muted">استخدم السهمين لتقديم القسم أو تأخيره، ثم اضغط حفظ. الترتيب المحفوظ هو ترتيب ظهوره للزوار.</p>
      </div>
      {!order.length ? <p className="text-sm text-muted">لا توجد أقسام رئيسية فعالة لترتيبها حالياً.</p> : (
        <ol className="space-y-2">
          {order.map((id, index) => (
            <li key={id} className="flex items-center gap-3 rounded-xl border border-line bg-panel2 p-3">
              <span className="w-7 text-center text-sm font-bold text-acc">{index + 1}</span>
              <b className="min-w-0 flex-1 truncate">{byId.get(id) || `قسم #${id}`}</b>
              <div className="flex shrink-0 gap-1">
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="رفع القسم" className="rounded-lg border border-line px-3 py-2 disabled:opacity-30">↑</button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === order.length - 1} aria-label="خفض القسم" className="rounded-lg border border-line px-3 py-2 disabled:opacity-30">↓</button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <form action={saveHomeCategoryOrder} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="source" value={source} />
        <input type="hidden" name="order" value={JSON.stringify(order)} />
        <button type="submit" disabled={!order.length} className="rounded-xl bg-acc px-5 py-2.5 font-bold text-white disabled:opacity-40">حفظ ترتيب الصفحة الرئيسية</button>
        <span className="text-xs text-muted">{order.length} قسم</span>
      </form>
    </section>
  );
}
