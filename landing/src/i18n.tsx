import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { en, type MsgKey } from "./locales/en";
import { ja } from "./locales/ja";
import { zh } from "./locales/zh";

/** The languages the landing ships; anything else resolves to `en`. */
export type Lang = "en" | "ja" | "zh";

/** Where a manual choice lives, mirroring the theme key's pattern. */
export const LANG_KEY = "ssm-landing-lang";

const DICTS: Record<Lang, Record<MsgKey, string>> = { en, ja, zh };

/** A saved choice wins; otherwise the browser's own languages decide, so a
 *  Japanese or Chinese visitor lands in that language without touching
 *  anything. */
function detect(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "ja" || saved === "zh") return saved;
  } catch {
    /* no storage, detection stands */
  }
  const tags = navigator.languages ?? [navigator.language];
  if (tags.some((tag) => tag.toLowerCase().startsWith("zh"))) return "zh";
  return tags.some((tag) => tag.toLowerCase().startsWith("ja")) ? "ja" : "en";
}

/** The message with every `{{name}}` replaced. Missing keys fall back to
 *  English — the types make that unreachable, it is only a safety net. */
function translate(
  lang: Lang,
  key: MsgKey,
  vars?: Record<string, string | number>,
): string {
  let out: string = DICTS[lang][key] ?? en[key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      out = out.split(`{{${name}}}`).join(String(value));
    }
  }
  return out;
}

type I18n = {
  lang: Lang;
  setLang: (next: Lang) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18n | null>(null);

/** Holds the language for the page: applies `<html lang>`, keeps the title
 *  and description meta in step, remembers the choice, and hands `t` out. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(detect);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    document.title = translate(lang, "meta.title");
    root
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", translate(lang, "meta.description"));
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* session keeps the choice */
    }
  }, [lang]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <LangProvider>");
  return value;
}

/** The translate function alone, for components that only need strings. */
export const useT = () => useI18n().t;
