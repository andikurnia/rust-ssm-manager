import { useI18n } from "../i18n";
import FlipText from "./FlipText";

/** The Language row: same single-line shape as Display, with a select so the
 *  rail stays compact while every shipped language remains one click away. */
export default function LanguageSwitch() {
  const { t, lang, setLang } = useI18n();

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="micro">
        <FlipText>{t("pref.language")}</FlipText>
      </span>
      <select
        className="select select-xs w-24"
        aria-label={t("pref.language")}
        value={lang}
        onChange={(event) => {
          const next = event.target.value;
          setLang(next === "ja" ? "ja" : next === "zh" ? "zh" : "en");
        }}
      >
        <option value="en">EN</option>
        <option value="ja">日本語</option>
        <option value="zh">简体中文</option>
      </select>
    </div>
  );
}
