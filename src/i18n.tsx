import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { en, type MsgKey } from "./locales/en";
import { ja } from "./locales/ja";
import { zh } from "./locales/zh";

/** The three languages the app ships; anything else resolves to `en`. */
export type Lang = "en" | "ja" | "zh";

/** Where a manual choice lives, mirroring the theme key's pattern. */
export const LANG_KEY = "ssm-lang";

/** The language-swap cascade: each text starts its wave this many ms after
 *  the previous one, but the whole sweep never spans more than LANE_SPREAD —
 *  a crowded page tightens its tempo instead of trailing off. */
const LANE_STEP = 24;
const LANE_SPREAD = 600;

/** The marker `{{var}}` becomes when the variable has to render as a React
 *  node — a mono span, usually. Pass it as the var's value, then feed the
 *  split pieces to `withNodes`. NUL, because it must never collide with the
 *  sentence around it: splitting on any printable character would eat the
 *  spaces and glue the words together. */
export const MARK = String.fromCharCode(0);

/** "ja", "ja-JP", "zh-CN", "en-US", … → the language the app actually ships.
 *  Every Chinese tag maps to Simplified Chinese, the only variant this app
 *  carries. */
export function normalizeLang(tag: string | null | undefined): Lang {
  const lower = tag?.toLowerCase() ?? "";
  if (lower.startsWith("zh")) return "zh";
  if (lower.startsWith("ja")) return "ja";
  return "en";
}

const DICTS: Record<Lang, Record<MsgKey, string>> = { en, ja, zh };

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
  /** Bumped on every real language change. Text renderers key their animated
   *  spans on it, so an element that mounts after the swap stays still. */
  swapKey: number;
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
  const [lang, setLangState] = useState<Lang>(initial);
  const [swapKey, setSwapKey] = useState(0);

  // A select can fire change for the language already active; counting that
  // as a swap would replay the whole flip for nothing.
  const setLang = useCallback(
    (next: Lang) => {
      if (next === lang) return;
      setLangState(next);
      setSwapKey((key) => key + 1);
    },
    [lang],
  );

  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* no storage, session keeps the choice */
    }
  }, [lang]);

  // Every text on screen joins the wave in document order: the rail leads,
  // the table follows, so the swap sweeps instead of bursting. A layout
  // effect, so the lanes are stamped before the first frame paints.
  useLayoutEffect(() => {
    const texts = document.querySelectorAll<HTMLElement>(".flip-text");
    const step = texts.length
      ? Math.min(LANE_STEP, LANE_SPREAD / texts.length)
      : 0;
    document.documentElement.style.setProperty("--flip-lane-step", `${step}ms`);
    texts.forEach((node, index) =>
      node.style.setProperty("--flip-lane", String(index)),
    );
  }, [swapKey]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      swapKey,
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang, setLang, swapKey],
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
