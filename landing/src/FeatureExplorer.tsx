import { useState } from "react";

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

const FEATURES: Feature[] = [
  {
    id: "readiness",
    title: "Profile readiness",
    shot: "main",
    box: [1.5, 21, 13, 10],
    body: "Every profile is checked before anything loads. Cached, expired, or refreshable SSO and aws login tokens are read straight from your AWS CLI cache, and the rail reports the verdict with the exact expiry time.",
  },
  {
    id: "profiles",
    title: "Profile switcher",
    shot: "main",
    box: [1.5, 11, 13, 9],
    body: "Swap profiles without leaving the window. The disclosure under the rail holds the role ARN, start URL, session name, and the file each profile is defined in.",
  },
  {
    id: "search",
    title: "Search the whole fleet",
    shot: "main",
    box: [25.5, 1.2, 43, 4.5],
    body: "Search runs against the whole fleet, not the loaded page: ids, hostnames, and private IPs all match. Reset drops you back to the full list.",
  },
  {
    id: "tags",
    title: "Tag filtering",
    shot: "main",
    box: [33, 16, 15, 3.8],
    body: "Tags double as filters. One click on env=staging turns that tag into the search query for the whole fleet.",
  },
  {
    id: "status",
    title: "Status and last ping",
    shot: "main",
    box: [16.5, 14, 15, 7],
    body: "Every row opens with a checkbox status and carries its last ping time on hover, so a dead node is visible before you open a shell that cannot connect.",
  },
  {
    id: "connect",
    title: "Connect or hand off",
    shot: "main",
    box: [80.5, 13.5, 17.5, 4.2],
    body: "Connect opens a terminal inside the window. Terminal hands the session to your default terminal app after showing the exact command it will run.",
  },
  {
    id: "sticky",
    title: "Sticky list header",
    shot: "main",
    box: [16.5, 8.7, 81, 3],
    body: "The column header pins directly under the toolbar while the list scrolls, so status and platform never leave the screen.",
  },
  {
    id: "themes",
    title: "Two skins",
    shot: "main",
    box: [1.5, 91.5, 13, 7],
    body: "Graphite dark by default, warm paper light when you prefer it. The choice is stored and restored the next time the app opens.",
  },
  {
    id: "signin",
    title: "Sign-in in the app",
    shot: "login",
    box: [27, 4, 66, 17],
    body: "Press Sign in and the aws sso login command runs in a visible terminal pane. When it exits, the profile re-checks itself and the list loads.",
  },
  {
    id: "distro",
    title: "Distro-aware setup",
    shot: "login",
    box: [27, 31.5, 66, 12],
    body: "The login view reads /etc/os-release: Ubuntu gets the .deb command, Amazon Linux the .rpm, and two checkboxes report which tool is still missing.",
  },
  {
    id: "install",
    title: "Install steps on demand",
    shot: "login",
    box: [27, 44, 66, 16],
    body: "With both tools installed the instructions stay collapsed. The moment one goes missing, they open themselves with the command to run.",
  },
];

export default function FeatureExplorer() {
  const [activeId, setActiveId] = useState(FEATURES[0].id);
  const active = FEATURES.find((feature) => feature.id === activeId) ?? FEATURES[0];
  const shot = SHOTS[active.shot];
  const [left, top, width, height] = active.box;

  return (
    <div className="explorer">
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

      <div className="explorer-detail rise" key={active.id}>
        <h3>{active.title}</h3>
        <p className="detail-body">{active.body}</p>
        <figure className="shot detail-shot">
          <div
            className="shot-window"
            style={{ aspectRatio: `${shot.w} / ${shot.h}` }}
          >
            <img
              src={shot.src}
              width={shot.w}
              height={shot.h}
              loading="lazy"
              alt={`${active.title}: the SSM Manager window with this feature framed`}
            />
            <span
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
        </figure>
        <p className="muted note">The amber frame marks where this lives in the app.</p>
      </div>
    </div>
  );
}
