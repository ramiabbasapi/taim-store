"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/components/I18n";
import { useDialogA11y } from "@/components/useDialogA11y";

/** نافذة «إشعار» تظهر مرة واحدة لكل جلسة عند فتح المتجر، ونصها من إعداد popup_notice في لوحة الإدارة. */
export function NoticeModal({ text }: { text: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const key = "notice:" + text.length + ":" + text.slice(0, 24);
  useEffect(() => {
    try { if (!sessionStorage.getItem(key)) setOpen(true); } catch { setOpen(true); }
  }, [key]);
  const close = useCallback(() => { try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } setOpen(false); }, [key]);
  useDialogA11y(dialogRef, open, close);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={close}>
      <div ref={dialogRef} tabIndex={-1} className="modal-glass" role="dialog" aria-modal="true" aria-label={t("إشعار")} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="mg-close" onClick={close} aria-label={t("إغلاق")}><Icon name="close" size={16} /></button>
        <div className="mg-head"><h3>{t("إشعار")}</h3></div>
        <div className="mg-info" style={{ border: 0, background: "none", padding: 0, fontSize: 14 }}>{text}</div>
        <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="btn-buy" onClick={close}>{t("موافق")}</button></div>
      </div>
    </div>
  );
}
