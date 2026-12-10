"use client";
import { useState } from "react";
import { useT } from "@/components/I18n";

/** مفتاح الوضع الداكن في أسفل القائمة. نحفظ الاختيار في كوكي كي يقرأه الخادم ولا يحدث وميض عند التحميل. */
export function ThemeToggle({ initial }: { initial: "dark" | "light" }) {
  const tt = useT();
  const [t] = useState<"dark">("dark");
  void initial;
  const toggle = () => {
    document.documentElement.dataset.theme = "dark";
    document.cookie = "theme=dark;path=/;max-age=31536000;samesite=lax";
  };
  return (
    <div className="side-switch">
      <span>{tt("الوضع الداكن")}</span>
      <button type="button" role="switch" aria-checked={t === "dark"} aria-label={tt("الوضع الداكن")} className="switch" onClick={toggle} />
    </div>
  );
}
