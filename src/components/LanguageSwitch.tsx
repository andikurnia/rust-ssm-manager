import { useI18n } from "../i18n";

/** The Language row: same single-line shape as Display, with a select so the
 *  rail stays compact while both shipped languages remain one click away. */
export default function LanguageSwitch() {
  const { t, lang, setLang } = useI18n();

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="micro">{t("pref.language")}</span>
      <select
        className="select select-xs w-24"
        aria-label={t("pref.language")}
        value={lang}
        onChange={(event) => setLang(event.target.value === "ja" ? "ja" : "en")}
      >
        <option value="en">EN</option>
        <option value="ja">日本語</option>
      </select>
    </div>
  );
}
