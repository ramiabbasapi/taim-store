"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/components/I18n";
import { useDialogA11y } from "@/components/useDialogA11y";

type BIPEvent = Event & { prompt: () => Promise<void> };

/** «تثبيت التطبيق»: يستعمل مطالبة المتصفح عند توفرها، وإلا يعرض خطوات يدوية (آيفون/المتصفحات الأخرى). */
export function InstallApp({ className }: { className?: string }) {
  const t = useT();
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [help, setHelp] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeHelp = useCallback(() => setHelp(false), []);
  useDialogA11y(dialogRef, help, closeHelp);

  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => { /* التسجيل اختياري */ });
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (standalone) return null;
  const click = async () => { if (evt) { await evt.prompt(); setEvt(null); } else setHelp(true); };
  return <>
    <button type="button" className={className} onClick={click}><Icon name="download" color="#93c5fd" size={21} /><span>{t("تثبيت التطبيق")}</span></button>
    {help && (
      <div className="modal-back" onClick={closeHelp}>
        <div ref={dialogRef} tabIndex={-1} className="modal-glass" role="dialog" aria-modal="true" aria-label={t("تثبيت التطبيق")} onClick={(e) => e.stopPropagation()}>
          <div className="mg-head"><h3>{t("تثبيت التطبيق")}</h3></div>
          <div className="mg-info" style={{ border: 0, background: "none", padding: 0, fontSize: 14, lineHeight: 2 }}>
            {t("آيفون (Safari): اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».")}{"\n"}{t("أندرويد/كمبيوتر (Chrome): افتح قائمة المتصفح ثم «تثبيت التطبيق».")}
          </div>
          <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="btn-buy" onClick={closeHelp}>{t("موافق")}</button></div>
        </div>
      </div>
    )}
  </>;
}
