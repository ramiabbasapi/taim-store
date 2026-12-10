"use client";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { EN } from "@/lib/i18n-en";
import { tr, type Lang } from "@/lib/i18n";

const Ctx = createContext<Lang>("ar");

function translateTextNodes(lang: Lang) {
  const dictionary: Record<string, string> = lang === "en"
    ? EN
    : Object.fromEntries(Object.entries(EN).map(([ar, en]) => [en, ar]));
  const translateNode = (node: Node) => {
    if (node.nodeType !== Node.TEXT_NODE) return;
    const parent = node.parentElement;
    if (!parent || parent.closest("script,style,textarea,input,[contenteditable='true']")) return;
    const value = node.nodeValue || "";
    const key = value.trim();
    const translated = dictionary[key];
    if (!translated || translated === key) return;
    const start = value.indexOf(key);
    node.nodeValue = value.slice(0, start) + translated + value.slice(start + key.length);
  };
  const translateAttributes = (root: Node) => {
    if (!(root instanceof Element)) return;
    for (const name of ["placeholder", "title", "aria-label", "alt"]) {
      const value = root.getAttribute(name);
      if (value && dictionary[value]) root.setAttribute(name, dictionary[value]);
    }
  };
  const walk = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) { translateNode(root); return; }
    translateAttributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) translateNode(node);
    if (root instanceof Element) root.querySelectorAll("*").forEach(translateAttributes);
  };
  walk(document.body);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData" && record.target.nodeType === Node.TEXT_NODE) translateNode(record.target);
      if (record.type === "attributes") translateAttributes(record.target);
      for (const added of Array.from(record.addedNodes)) walk(added);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label", "alt"] });
  return () => observer.disconnect();
}

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  useEffect(() => translateTextNodes(lang), [lang]);
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
export function useT() { const l = useContext(Ctx); return (s: string) => tr(l, s); }
