import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";

import App from "./App";
import { LANG_KEY, LangProvider, normalizeLang, type Lang } from "./i18n";
import "./styles.css";

/** The language is settled before the first paint: a saved choice wins,
 *  then the OS locale through Rust (sys-locale), then whatever the webview
 *  reports. Awaiting the command is one local round trip and keeps a
 *  non-English machine from flashing English on launch. */
async function detectLang(): Promise<Lang> {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "ja" || saved === "zh") return saved;
  } catch {
    /* no storage, detection stands */
  }
  try {
    return normalizeLang(await invoke<string>("system_locale"));
  } catch {
    // Plain browser (no Tauri bridge): the webview's own locale is the
    // closest thing to the OS default.
    return normalizeLang(navigator.language);
  }
}

async function boot() {
  const lang = await detectLang();

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <LangProvider initial={lang}>
        <App />
      </LangProvider>
    </React.StrictMode>,
  );
}

void boot();
