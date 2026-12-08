"use client";
import { createContext, useContext, type ReactNode } from "react";
import { tr, type Lang } from "@/lib/i18n";

const Ctx = createContext<Lang>("ar");
export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) { return <Ctx.Provider value={lang}>{children}</Ctx.Provider>; }
export const useLang = () => useContext(Ctx);
export function useT() { const l = useContext(Ctx); return (s: string) => tr(l, s); }
