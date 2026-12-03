/** The two skins of the console theme; see styles.css `@plugin daisyui/theme`. */
export type ThemeName = "console" | "console-light";

/** Where the manual choice lives across launches. */
export const THEME_KEY = "ssm-theme";

/** The saved skin, or the dark default. Storage can be unavailable in a
 *  locked-down webview; the default stands rather than failing the launch. */
export function storedTheme(): ThemeName {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "console" || saved === "console-light") return saved;
  } catch {
    /* no storage, default stands */
  }
  return "console";
}
