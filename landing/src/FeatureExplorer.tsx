import { useState, type CSSProperties } from "react";

import { useT } from "./i18n";
import type { MsgKey } from "./locales/en";

type Shot = "main" | "login";

type Feature = {
  id: string;
  /** Dictionary keys: the copy lives in `locales/`, not here. */
  title: MsgKey;
  body: MsgKey;
  shot: Shot;
  /** Highlight frame over the screenshot, in percent: left, top, width, height. */
  box: [number, number, number, number];
  /** Extra furniture this feature's detail renders on its own. */
  demo?: "skins";
};

const SHOTS: Record<Shot, { src: string; w: number; h: number }> = {
  main: { src: "./assets/app-main.png", w: 1600, h: 900 },
  login: { src: "./assets/app-login.png", w: 1440, h: 900 },
};

// Box coordinates are measured against the real screenshots (percent of the
// image): element bounds read from the pixels, not eyeballed.
const FEATURES: Feature[] = [
  {
    id: "readiness",
    title: "feature.readiness.title",
    shot: "main",
    box: [0.8, 22.5, 13.3, 8.1],
    body: "feature.readiness.body",
  },
  {
    id: "profiles",
    title: "feature.profiles.title",
    shot: "main",
    box: [0.8, 8.7, 13.3, 12.6],
    body: "feature.profiles.body",
  },
  {
    id: "search",
    title: "feature.search.title",
    shot: "main",
    box: [25.8, 1, 58.6, 4.2],
    body: "feature.search.body",
  },
  {
    id: "tags",
    title: "feature.tags.title",
    shot: "main",
    box: [33.3, 15.3, 27.9, 4.3],
    body: "feature.tags.body",
  },
  {
    id: "status",
    title: "feature.status.title",
    shot: "main",
    box: [14.8, 11.4, 18.9, 29.9],
    body: "feature.status.body",
  },
  {
    id: "connect",
    title: "feature.connect.title",
    shot: "main",
    box: [81.3, 13.3, 11.2, 4.4],
    body: "feature.connect.body",
  },
  {
    id: "sticky",
    title: "feature.sticky.title",
    shot: "main",
    box: [14.8, 7.6, 85.2, 4.6],
    body: "feature.sticky.body",
  },
  {
    id: "themes",
    title: "feature.themes.title",
    shot: "main",
    box: [0.8, 92.5, 13.3, 6.5],
    demo: "skins",
    body: "feature.themes.body",
  },
  {
    id: "signin",
    title: "feature.signin.title",
    shot: "login",
    box: [42.3, 3.8, 38.7, 17.9],
    body: "feature.signin.body",
  },
  {
    id: "distro",
    title: "feature.distro.title",
    shot: "login",
    box: [42.3, 31.1, 38.7, 12.4],
    body: "feature.distro.body",
  },
  {
    id: "install",
    title: "feature.install.title",
    shot: "login",
    box: [42.3, 43.5, 38.7, 25.2],
    body: "feature.install.body",
  },
];

/**
 * Where to park the image so the framed region reads at a comfortable
 * distance: the region should span about 72% of the frame, never zoom out,
 * and pan so its center lands mid-frame. The bounds guarantee the image
 * always covers the viewport (a narrower shot zooms out just enough first),
 * so no empty edge can wander into view. Pure percentage math, no measuring.
 */
function zoomFor(
  box: [number, number, number, number],
  shotW: number,
  shotH: number,
) {
  const [left, top, width, height] = box;
  const FRAME_AR = 16 / 9;
  const boxWidth = shotW / shotH / FRAME_AR;
  const offsetX = (1 - boxWidth) / 2;
  const requested = Math.min(
    Math.max(Math.min(72 / width, 72 / height), 1.05),
    3.2,
  );
  const scale = Math.max(requested, 1 / boxWidth);
  const cx = (left + width / 2) / 100;
  const cy = (top + height / 2) / 100;
  const clampX = (value: number) =>
    Math.min(
      Math.max(value, (1 - offsetX) / boxWidth - scale),
      -offsetX / boxWidth,
    );
  const clampY = (value: number) =>
    Math.min(Math.max(value, 1 - scale), 0);
  return {
    scale,
    x: clampX(0.5 - cx * scale) * 100,
    y: clampY(0.5 - cy * scale) * 100,
  };
}

/** The two skins side by side: the rail's own furniture — mark, session
 *  line, Display switcher — rendered in graphite and in paper, so the pair
 *  reads even though the app ships no light-mode screenshot. Decorative:
 *  the body copy above says everything these chips show. */
function SkinsDemo() {
  const t = useT();

  return (
    <div className="skins-demo" aria-hidden="true">
      {(["dark", "light"] as const).map((skin) => (
        <div key={skin} className={`skin-chip skin-${skin}`}>
          <div className="chip-head">
            <span className="chip-mark">&gt;</span>
            <strong>SSM Manager</strong>
          </div>
          <p className="chip-status">
            <span className="chip-dot" />
            {t("skins.sso")}
          </p>
          <div className="chip-display">
            <span>{t("skins.display")}</span>
            <div className="chip-toggle">
              <span className={skin === "dark" ? "on" : ""}>
                {t("skins.dark")}
              </span>
              <span className={skin === "light" ? "on" : ""}>
                {t("skins.light")}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function FeatureExplorer() {
  const t = useT();
  const [activeId, setActiveId] = useState(FEATURES[0].id);
  const active = FEATURES.find((feature) => feature.id === activeId) ?? FEATURES[0];
  const shot = SHOTS[active.shot];
  const [left, top, width, height] = active.box;
  const zoom = zoomFor(active.box, shot.w, shot.h);

  return (
    <div className="explorer grid grid-cols-[minmax(0,300px)_minmax(0,1fr)] overflow-hidden rounded-box border border-base-300 bg-base-100 max-[760px]:grid-cols-1">
      <div className="explorer-list">
        {FEATURES.map((feature, index) => (
          <button
            key={feature.id}
            type="button"
            className={`explorer-item${feature.id === active.id ? " on" : ""}`}
            aria-pressed={feature.id === active.id}
            onClick={() => setActiveId(feature.id)}
          >
            <span className="explorer-num">{String(index + 1).padStart(2, "0")}</span>
            <span>{t(feature.title)}</span>
          </button>
        ))}
      </div>

      <div className="explorer-detail">
        {/* Keyed so the copy re-enters per feature while the shot below stays
            mounted and animates its pan-and-zoom instead. */}
        <div className="rise" key={active.id}>
          <h3>{t(active.title)}</h3>
          <p className="detail-body">{t(active.body)}</p>
          {active.demo === "skins" && <SkinsDemo />}
        </div>

        <figure className="m-0 overflow-hidden rounded-box border border-base-300">
          <div className="shot-frame">
            <div
              className="shot-zoom"
              style={
                {
                  "--z": zoom.scale,
                  transform: `translate(${zoom.x}%, ${zoom.y}%) scale(${zoom.scale})`,
                } as CSSProperties
              }
            >
              <div
                className="img-box"
                style={{ aspectRatio: `${shot.w} / ${shot.h}` }}
              >
                <img
                  src={SHOTS.main.src}
                  width={SHOTS.main.w}
                  height={SHOTS.main.h}
                  loading="lazy"
                  alt={
                    active.shot === "main"
                      ? t("features.altMain", { title: t(active.title) })
                      : ""
                  }
                  aria-hidden={active.shot !== "main"}
                  className={active.shot === "main" ? "show" : ""}
                />
                <img
                  src={SHOTS.login.src}
                  width={SHOTS.login.w}
                  height={SHOTS.login.h}
                  loading="lazy"
                  alt={
                    active.shot === "login"
                      ? t("features.altLogin", { title: t(active.title) })
                      : ""
                  }
                  aria-hidden={active.shot !== "login"}
                  className={active.shot === "login" ? "show" : ""}
                />
                <span
                  key={active.id}
                  className="spot"
                  aria-hidden="true"
                  style={{
                    left: `${left}%`,
                    top: `${top}%`,
                    width: `${width}%`,
                    height: `${height}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </figure>
        <p className="mt-3 text-[12.5px] text-base-content/70">
          {t("features.caption")}
        </p>
      </div>
    </div>
  );
}
