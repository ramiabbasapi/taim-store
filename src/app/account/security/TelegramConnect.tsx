"use client";
import { useState, useTransition } from "react";
import { createTelegramLink, disconnectTelegram, diagnoseTelegramWebhook } from "./actions";

export function TelegramConnect({ linked, username, botUsername }: { linked: boolean; username: string | null; botUsername: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [isLinked, setIsLinked] = useState(linked);
  const [linkedName, setLinkedName] = useState(username || "");
  const [diagnostic, setDiagnostic] = useState<{ username?: string; webhookUrl?: string; pendingUpdates?: number; lastError?: string | null; error?: string } | null>(null);
  return (
    <section className="space-y-3">
      {isLinked ? (
        <>
          <div className="mg-msg" role="status">حسابك مرتبط بنجاح مع بوت @{botUsername}{linkedName ? ` (@${linkedName})` : ""}.</div>
          <button type="button" className="btn-solid" disabled={pending} onClick={() => {
            setError("");
            startTransition(async () => {
              const result = await disconnectTelegram();
              if (result.ok) { setIsLinked(false); setLinkedName(""); setUrl(""); }
              else setError(result.error || "تعذر فصل الربط.");
            });
          }}>{pending ? "جارٍ التنفيذ..." : "فصل حساب تلغرام"}</button>
        </>
      ) : (
        <>
          <p className="text-sm" style={{ color: "var(--muted)", lineHeight: 1.8 }}>اربط حسابك ببوت TAIM STORE لتصلك إشعارات إنشاء الطلبات وتغيّر حالتها مباشرة على تلغرام.</p>
          <button type="button" className="btn-solid" disabled={pending} onClick={() => {
            setError(""); setUrl("");
            startTransition(async () => {
              const result = await createTelegramLink();
              if (result.url) setUrl(result.url);
              else setError(result.error || "تعذر إنشاء رابط الربط.");
            });
          }}>{pending ? "جارٍ تجهيز رابط الربط..." : "ربط حساب تلغرام"}</button>
          {url && <a className="btn-solid inline-flex items-center justify-center" href={url} target="_blank" rel="noreferrer">افتح بوت تلغرام وأكمل الربط</a>}
          <button type="button" className="btn-solid" disabled={pending} onClick={() => {
            setDiagnostic(null);
            startTransition(async () => {
              const result = await diagnoseTelegramWebhook();
              setDiagnostic(result);
            });
          }}>{pending ? "جارٍ فحص الاتصال..." : "فحص اتصال تلغرام"}</button>
          {diagnostic && <div className="mg-msg" role="status" style={{ lineHeight: 1.9 }}>
            {diagnostic.error ? diagnostic.error : <>
              <div>البوت: @{diagnostic.username || botUsername}</div>
              <div>رابط Webhook: {diagnostic.webhookUrl || "غير مضبوط"}</div>
              <div>التحديثات المعلقة: {diagnostic.pendingUpdates ?? "—"}</div>
              <div>آخر خطأ من تلغرام: {diagnostic.lastError || "لا يوجد خطأ مسجل"}</div>
            </>}
          </div>}
        </>
      )}
      {error && <p className="mg-msg err" role="alert">{error}</p>}
      <p className="text-xs" style={{ color: "var(--muted)" }}>رابط الربط صالح لمدة 10 دقائق ويستخدم مرة واحدة فقط.</p>
    </section>
  );
}
