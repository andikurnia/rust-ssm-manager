import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { en, type MsgKey } from "./locales/en";
import { ja } from "./locales/ja";

/** The two languages the app ships; anything else resolves to `en`. */
export type Lang = "en" | "ja";

/** Where a manual choice lives, mirroring the theme key's pattern. */
export const LANG_KEY = "ssm-lang";

/** The marker `{{var}}` becomes when the variable has to render as a React
 *  node — a mono span, usually. Pass it as the var's value, then feed the
 *  split pieces to `withNodes`. NUL, because it must never collide with the
 *  sentence around it: splitting on any printable character would eat the
 *  spaces and glue the words together. */
export const MARK = String.fromCharCode(0);

/** "ja", "ja-JP", "en-US", … → the language the app actually ships. */
export function normalizeLang(tag: string | null | undefined): Lang {
  return tag && tag.toLowerCase().startsWith("ja") ? "ja" : "en";
}

const DICTS: Record<Lang, Record<MsgKey, string>> = { en, ja };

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

/** Renders a translated template whose marked variables become `nodes`, in
 *  order — the pieces around the markers stay text, the markers themselves
 *  are replaced by whatever node sits in that gap. */
export function withNodes(template: string, nodes: ReactNode[]): ReactNode[] {
  const parts = template.split(MARK);
  return parts.flatMap((part, index) => {
    const out: ReactNode[] = [part];
    if (index < nodes.length) {
      out.push(<Fragment key={index}>{nodes[index]}</Fragment>);
    }
    return out;
  });
}

type I18n = {
  lang: Lang;
  setLang: (next: Lang) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18n | null>(null);

/** Holds the language for the whole app: applies `<html lang>`, remembers
 *  the choice across launches, and hands `t` to everything below. */
export function LangProvider({
  initial,
  children,
}: {
  initial: Lang;
  children: ReactNode;
}) {
  const [lang, setLang] = useState<Lang>(initial);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* no storage, session keeps the choice */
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
