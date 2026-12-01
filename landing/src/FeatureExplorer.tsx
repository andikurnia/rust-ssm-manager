import { useState, type CSSProperties } from "react";

type Shot = "main" | "login";

type Feature = {
  id: string;
  title: string;
  body: string;
  shot: Shot;
  /** Highlight frame over the screenshot, in percent: left, top, width, height. */
  box: [number, number, number, number];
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
    title: "Profile readiness",
    shot: "main",
    box: [0.8, 22.5, 13.3, 8.1],
    body: "Every profile is checked before anything loads. Cached, expired, or refreshable SSO and aws login tokens are read straight from your AWS CLI cache, and the rail reports the verdict with the exact expiry time.",
  },
  {
    id: "profiles",
    title: "Profile switcher",
    shot: "main",
    box: [0.8, 8.7, 13.3, 12.6],
    body: "Swap profiles without leaving the window. The disclosure under the rail holds the role ARN, start URL, session name, and the file each profile is defined in.",
  },
  {
    id: "search",
    title: "Search the whole fleet",
    shot: "main",
    box: [25.8, 1, 58.6, 4.2],
    body: "Search runs against the whole fleet, not the loaded page: ids, hostnames, and private IPs all match. Reset drops you back to the full list.",
  },
  {
    id: "tags",
    title: "Tag filtering",
    shot: "main",
    box: [33.3, 15.3, 27.9, 4.3],
    body: "Tags double as filters. One click on env=staging turns that tag into the search query for the whole fleet.",
  },
  {
    id: "status",
    title: "Status and last ping",
    shot: "main",
    box: [14.8, 11.4, 18.9, 29.9],
    body: "Every row opens with a checkbox status and carries its last ping time on hover, so a dead node is visible before you open a shell that cannot connect.",
  },
  {
    id: "connect",
    title: "Connect or hand off",
    shot: "main",
    box: [81.3, 13.3, 11.2, 4.4],
    body: "Connect opens a terminal inside the window. Terminal hands the session to your default terminal app after showing the exact command it will run.",
  },
  {
    id: "sticky",
    title: "Sticky list header",
    shot: "main",
    box: [14.8, 7.6, 85.2, 4.6],
    body: "The column header pins directly under the toolbar while the list scrolls, so status and platform never leave the screen.",
  },
  {
    id: "themes",
    title: "Two skins",
    shot: "main",
    box: [0.8, 92.5, 13.3, 6.5],
    body: "Graphite dark by default, warm paper light when you prefer it. The choice is stored and restored the next time the app opens.",
  },
  {
    id: "signin",
    title: "Sign-in in the app",
    shot: "login",
    box: [42.3, 3.8, 38.7, 17.9],
    body: "Press Sign in and the aws sso login command runs in a visible terminal pane. When it exits, the profile re-checks itself and the list loads.",
  },
  {
    id: "distro",
    title: "Distro-aware setup",
    shot: "login",
    box: [42.3, 31.1, 38.7, 12.4],
    body: "The login view reads /etc/os-release: Ubuntu gets the .deb command, Amazon Linux the .rpm, and two checkboxes report which tool is still missing.",
  },
  {
    id: "install",
    title: "Install steps on demand",
    shot: "login",
    box: [42.3, 43.5, 38.7, 25.2],
    body: "With both tools installed the instructions stay collapsed. The moment one goes missing, they open themselves with the command to run.",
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

export default function FeatureExplorer() {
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
            <span>{feature.title}</span>
          </button>
        ))}
      </div>

      <div className="explorer-detail">
        {/* Keyed so the copy re-enters per feature while the shot below stays
            mounted and animates its pan-and-zoom instead. */}
        <div className="rise" key={active.id}>
          <h3>{active.title}</h3>
          <p className="detail-body">{active.body}</p>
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
                      ? `SSM Manager: ${active.title} framed in the main window`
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
                      ? `SSM Manager: ${active.title} framed in the login view`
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
          The amber frame marks where this lives in the app; the view zooms to
          it without cropping the screenshot.
        </p>
      </div>
    </div>
  );
}
