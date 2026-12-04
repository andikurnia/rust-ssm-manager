import { useT } from "../i18n";
import type { ThemeName } from "../theme";
import FlipText from "./FlipText";

/** The Display row, shared by the app rail and the login page: one line,
 *  label on the left, state word and switch on the right. The switch reports
 *  the action, so the light skin is "on". */
export default function ThemeSwitch({
  theme,
  onTheme,
}: {
  theme: ThemeName;
  onTheme: (next: ThemeName, origin: HTMLElement) => void;
}) {
  const t = useT();
  const isLight = theme === "console-light";

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="micro">
        <FlipText>{t("pref.display")}</FlipText>
      </span>
      <label className="flex cursor-pointer items-center gap-1.5">
        <span className="text-xs text-base-content/70">
          <FlipText>{isLight ? t("pref.light") : t("pref.dark")}</FlipText>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="toggle toggle-sm toggle-primary"
          aria-label={t("pref.display")}
          checked={isLight}
          onChange={(event) =>
            onTheme(
              event.target.checked ? "console-light" : "console",
              event.currentTarget,
            )
          }
        />
      </label>
    </div>
  );
}
