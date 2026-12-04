import { useCallback, useState } from "react";

import { type Profile } from "../api";
import { useI18n, type Lang } from "../i18n";
import FlipText from "./FlipText";

/** Overlay exit: the is-closing class lands first, the state clears after
 *  the same 150ms hold useDisclosure gives a disclosure. Shared by every
 *  confirm dialog: connect, log out, open in browser. */
export function useOverlayExit() {
  const [closing, setClosing] = useState(false);
  const dismiss = (onDone: () => void) => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      onDone();
    }, 150);
  };
  return [closing, dismiss] as const;
}

/**
 * A `<details>` that can fade before closing: opening is instant, closing
 * holds for 150ms so the content shows its own direction. `settle` forces a
 * state without animation — used when the system's truth changes it (an
 * install scan) rather than a person's click.
 */
export function useDisclosure(initiallyOpen = false) {
  const [open, setOpen] = useState(initiallyOpen);
  const [closing, setClosing] = useState(false);

  const toggle = useCallback(() => {
    if (!open) {
      setOpen(true);
      return;
    }
    setClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 150);
  }, [open]);

  const settle = useCallback((next: boolean) => {
    setClosing(false);
    setOpen(next);
  }, []);

  return { open, closing, toggle, settle };
}

export const ICONS = {
  refresh: ["M21 12a9 9 0 1 1-2.64-6.36L21 8", "M21 3v5h-5"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "m21 21-4.3-4.3"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  chevronDown: ["m6 9 6 6 6-6"],
  terminal: ["M4 17l6-6-6-6", "M12 19h8"],
  alertTriangle: [
    "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
    "M12 9v4",
    "M12 17h.01",
  ],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  copy: [
    "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
    "M8 8h13v13H8z",
  ],
  check: ["M20 6 9 17l-5-5"],
  info: [
    "M12 16v-4",
    "M12 8h.01",
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  ],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  globe: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
    "M2 12h20",
    "M12 2c2.5 2.7 4 6.2 4 10s-1.5 7.3-4 10c-2.5-2.7-4-6.2-4-10s1.5-7.3 4-10",
  ],
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"],
  checkSquare: [
    "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
    "m8.5 12 2.5 2.5 4.5-5",
  ],
  square: [
    "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
  ],
  sun: [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    "M12 2v2",
    "M12 20v2",
    "M4.93 4.93l1.41 1.41",
    "M17.66 17.66l1.41 1.41",
    "M2 12h2",
    "M20 12h2",
    "M6.34 17.66l-1.41 1.41",
    "M19.07 4.93l-1.41 1.41",
  ],
  externalLink: [
    "M15 3h6v6",
    "M10 14 21 3",
    "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  ],
} as const;

export type IconName = keyof typeof ICONS;

/** Formats an RFC3339 stamp in the language's own date conventions. */
export function formatTimestamp(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const locale = lang === "ja" ? "ja-JP" : lang === "zh" ? "zh-CN" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
}

/** Rust embeds UTC stamps in its note text; rewrite them to local time. */
export function localizeNotes(text: string, lang: Lang): string {
  return text.replace(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g,
    (stamp) => formatTimestamp(stamp, lang),
  );
}

export function Icon({
  name,
  className = "size-4",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function ProfileMenu({
  profiles,
  selected,
  onSelect,
}: {
  profiles: Profile[] | null;
  selected: string | null;
  onSelect: (name: string) => void;
}) {
  const { t } = useI18n();
  const active = profiles?.find((p) => p.name === selected) ?? null;

  return (
    <div className="dropdown dropdown-end">
      <div
        tabIndex={0}
        role="button"
        className="btn btn-sm gap-1.5"
        title={
          active
            ? `${active.name} (${t(`kind.${active.kind}`)})`
            : t("menu.noProfileSelected")
        }
      >
        <span className="max-w-[9rem] truncate font-mono">
          {active ? active.name : t("menu.noProfile")}
        </span>
        <Icon name="chevronDown" className="size-3 opacity-60" />
      </div>
      <ul
        tabIndex={0}
        className="menu dropdown-content z-50 mt-2 w-48 rounded-box bg-base-200 p-2 shadow-lg"
      >
        <li className="menu-title">
          <FlipText>{t("menu.profiles")}</FlipText>
        </li>
        {profiles?.map((p) => (
          <li key={p.name}>
            <button
              type="button"
              className={p.name === selected ? "menu-active" : undefined}
              onClick={() => onSelect(p.name)}
            >
              <span className="truncate font-mono">{p.name}</span>
              <span className="badge badge-ghost badge-xs ml-auto">
                <FlipText>{t(`kind.${p.kind}`)}</FlipText>
              </span>
            </button>
          </li>
        ))}
        {profiles === null && (
          <li>
            <span className="flex items-center gap-2 text-xs text-base-content/60">
              <span className="loading loading-spinner loading-xs" />
              <FlipText>{t("menu.loading")}</FlipText>
            </span>
          </li>
        )}
        {profiles?.length === 0 && (
          <li>
            <span className="text-xs text-base-content/60">
              <FlipText>{t("menu.noneFound")}</FlipText>
            </span>
          </li>
        )}
      </ul>
    </div>
  );
}
