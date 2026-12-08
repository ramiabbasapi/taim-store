"use client";
import { useEffect } from "react";
import { Icon } from "@/components/icons";
import { useT } from "@/components/I18n";
import { toggleSidebar } from "@/components/sidebar-state";

export function SidebarToggle() {
  const t = useT();
  useEffect(() => {
    try { if (localStorage.getItem("sb-closed") === "1" && !window.matchMedia("(max-width:900px)").matches) document.body.classList.add("sb-closed"); } catch { /* ignore */ }
  }, []);
  return <button type="button" className="tb-btn" onClick={toggleSidebar} aria-label={t("القائمة")}><Icon name="menu" /></button>;
}
