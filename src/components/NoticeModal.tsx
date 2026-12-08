"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

/** نافذة «إشعار» تظهر مرة واحدة لكل جلسة عند فتح المتجر، ونصها من إعداد popup_notice في لوحة الإدارة. */
export function NoticeModal({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const key = "notice:" + text.length + ":" + text.slice(0, 24);
  useEffect(() => {
    try { if (!sessionStorage.getItem(key)) setOpen(true); } catch { setOpen(true); }
  }, [key]);
  if (!open) return null;
  const close = () => { try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } setOpen(false); };
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal-glass" role="dialog" aria-modal="true" aria-label="إشعار" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="mg-close" onClick={close} aria-label="إغلاق"><Icon name="close" size={16} /></button>
        <div className="mg-head"><h3>إشعار</h3></div>
        <div className="mg-info" style={{ border: 0, background: "none", padding: 0, fontSize: 14 }}>{text}</div>
        <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="btn-buy" onClick={close}>موافق</button></div>
      </div>
    </div>
  );
}
