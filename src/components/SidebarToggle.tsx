"use client";
import { useEffect } from "react";
import { Icon } from "@/components/icons";
import { toggleSidebar } from "@/components/sidebar-state";

export function SidebarToggle() {
  useEffect(() => {
    try { if (localStorage.getItem("sb-closed") === "1" && !window.matchMedia("(max-width:900px)").matches) document.body.classList.add("sb-closed"); } catch { /* ignore */ }
  }, []);
  return <button type="button" className="tb-btn" onClick={toggleSidebar} aria-label="القائمة"><Icon name="menu" /></button>;
}
