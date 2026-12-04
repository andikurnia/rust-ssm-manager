/** Every user-visible string on the landing page, in English.
 *
 *  `ja.ts` is typed against this file: a key added here and left out of the
 *  Japanese dict is a compile error. Interpolation uses `{{name}}`. */
export const en = {
  // Meta (the og/twitter tags stay English — scrapers do not run JS)
  "meta.title": "SSM Manager — AWS SSM sessions without the CLI",
  "meta.description":
    "A desktop app that opens AWS SSM sessions: profile readiness, embedded terminals, fleet search, distro-aware setup, and an English/Japanese/Chinese UI in one window.",

  // Header
  "nav.sections": "Sections",
  "nav.workflow": "Workflow",
  "nav.features": "Features",
  "nav.run": "Install",
  "theme.group": "Color theme",
  "theme.dark": "Dark theme",
  "theme.light": "Light theme",
  "lang.group": "Language",
  "nav.github": "GitHub",

  // Hero
  "hero.tagline": "AWS SSM sessions without the CLI",
  "hero.body":
    "A desktop window for opening Session Manager shells: it tells you when a profile is ready before you touch a terminal, runs sign-in and sessions inside the app, finds any managed instance worth connecting to, and ships in English, Japanese, and Simplified Chinese.",
  "hero.download": "Download {{version}}",
  "donate.alt": "Donate with PayPal",

  // Workflow
  "workflow.title": "One session, four moves",
  "workflow.lead":
    "From profile to shell without opening a terminal to get there.",
  "workflow.1.title": "Select a profile",
  "workflow.1.line": "Readiness and token expiry are read from your AWS CLI cache.",
  "workflow.2.title": "Sign in if needed",
  "workflow.2.line":
    "The command runs in an in-app terminal; the list reloads when it exits.",
  "workflow.3.title": "Find the instance",
  "workflow.3.line": "Search by id, hostname, or IP, then narrow by tag.",
  "workflow.4.title": "Open the session",
  "workflow.4.line": "Connect here, or hand the session to your terminal.",

  // Inside the window
  "reel.title": "Inside the window",
  "reel.lead": "Readiness, search, connect, and setup, in that order.",
  "reel.loading": "Loading the demo…",
  "reel.play": "Play animation",
  "reel.pause": "Pause animation",
  "reel.sample": "Sample data: documentation addresses and placeholder accounts.",
  "reel.beat1": "profile readiness, watched in the rail",
  "reel.beat2": "search the whole fleet: id, hostname, or IP",
  "reel.beat3": "Connect here, or hand the session to your terminal",
  "reel.beat4": "sign-in runs in an in-app terminal",
  "reel.beat5": "Ubuntu detected, the right package offered",
  "reel.beat6": "install steps, only when something is missing",

  // Every feature
  "features.title": "Every feature, where it lives",
  "features.lead":
    "Pick a feature: the window on the right frames exactly where it appears in the app.",
  "features.caption":
    "The amber frame marks where this lives in the app; the view zooms to it without cropping the screenshot.",
  "features.altMain": "SSM Manager: {{title}} framed in the main window",
  "features.altLogin": "SSM Manager: {{title}} framed in the login view",

  "feature.readiness.title": "Profile readiness",
  "feature.readiness.body":
    "Every profile is checked before anything loads. Cached, expired, or refreshable SSO and aws login tokens are read straight from your AWS CLI cache, and the rail reports the verdict with the exact expiry time.",
  "feature.profiles.title": "Profile switcher",
  "feature.profiles.body":
    "Swap profiles without leaving the window. The disclosure under the rail holds the role ARN, start URL, session name, and the file each profile is defined in.",
  "feature.search.title": "Search the whole fleet",
  "feature.search.body":
    "Search runs against the whole fleet, not the loaded page: ids, hostnames, and private and public IPs all match. Reset drops you back to the full list.",
  "feature.tags.title": "Tag filtering",
  "feature.tags.body":
    "Tags double as filters. One click on env=staging turns that tag into the search query for the whole fleet.",
  "feature.status.title": "Status and last ping",
  "feature.status.body":
    "Every row opens with a checkbox status and carries its last ping time on hover, so a dead node is visible before you open a shell that cannot connect.",
  "feature.ips.title": "Private and public IPs",
  "feature.ips.body":
    "Both addresses share one column, each with its own copy button: the private address first, the public one beneath it when the instance has one. A missing address shows a dash.",
  "feature.connect.title": "Connect or hand off",
  "feature.connect.body":
    "Connect opens a terminal inside the window. Terminal hands the session to your default terminal app after showing the exact command it will run. Both actions stay pinned to the right edge while the list scrolls.",
  "feature.sticky.title": "Sticky list header",
  "feature.sticky.body":
    "The column header pins directly under the toolbar while the list scrolls, so name, instance, and IP never leave the screen.",
  "feature.themes.title": "Two skins",
  "feature.themes.body":
    "Both skins ship in the app: graphite dark by default, warm paper light from the Display switcher at the bottom of the rail. Your pick is stored and restored the next time the app opens.",
  "feature.signin.title": "Sign-in in the app",
  "feature.signin.body":
    "Press Sign in and the profile's own command (aws sso login, aws login, …) runs in a visible terminal pane. When it exits, the profile re-checks itself and the list loads.",
  "feature.distro.title": "Distro-aware setup",
  "feature.distro.body":
    "The login view reads /etc/os-release: Ubuntu gets the .deb command, Amazon Linux the .rpm, and two checkboxes report which tool is still missing.",
  "feature.install.title": "Install steps on demand",
  "feature.install.body":
    "With both tools installed the instructions stay collapsed. The moment one goes missing, they open themselves with the command to run.",

  // The two-skins demo chips (decorative, but visible)
  "skins.sso": "SSO token cached",
  "skins.display": "Display",
  "skins.dark": "Dark",
  "skins.light": "Light",
  "skins.language": "Language",

  // Install
  "run.title": "Install",
  "run.lead":
    "Prebuilt packages for Linux, Windows, and macOS, on Intel/AMD (x86_64) and ARM (arm64) hardware. Install one and sign in with the AWS credential cache you already have. No CLI wrapping, no agents.",
  "run.download": "Download from GitHub Releases",
  "run.dlAria": "Download {{pkg}} for {{platform}}",

  // Support
  "support.body":
    "SSM Manager is free and open source. If it saves you a terminal tab, you can support its development through PayPal.",
} as const;

export type MsgKey = keyof typeof en;
