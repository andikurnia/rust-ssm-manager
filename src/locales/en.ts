/** Every user-visible string in the app, in English.
 *
 *  `ja.ts` is typed against this file: a key added here and left out of the
 *  Japanese dict is a compile error, so the two can never drift apart.
 *  Interpolation uses `{{name}}`; variables that must render as a React node
 *  (a mono span, usually) are split out at the call site with `MARK`. */
export const en = {
  // Identity
  "brand.tagline": "AWS SSM sessions without the CLI",

  // Profile rail
  "rail.profile": "Profile",
  "rail.profileCount": "{{n}} profiles",
  "rail.session": "Session",
  "rail.validUntil": "valid until {{ts}}",
  "rail.details": "Profile details",
  "rail.definedIn": "Defined in",

  // Actions
  "action.refresh": "Refresh",
  "action.logout": "Log out",
  "action.logoutTitleOn":
    "Delete this profile's cached session and return to the login page",
  "action.logoutTitleOff": "This profile has no cached session to end",
  "action.cancel": "Cancel",
  "action.close": "Close",
  "action.done": "Done",
  "action.copy": "Copy",
  "action.copied": "Copied",
  "action.retry": "Retry",
  "action.signIn": "Sign in",
  "action.reload": "Reload",

  // Preferences
  "pref.display": "Display",
  "pref.dark": "Dark",
  "pref.light": "Light",
  "pref.language": "Language",

  // Profile kinds — CLI/INI concepts keep their English spelling in both
  // languages, exactly as the config files write them.
  "kind.login": "aws login",
  "kind.static": "access keys",
  "kind.sso": "SSO",
  "kind.sso-session": "SSO session",
  "kind.assume-role": "assume role",
  "kind.incomplete": "incomplete",

  // Profile details
  "field.region": "Region",
  "field.account": "Account",
  "field.ssoRole": "SSO role",
  "field.ssoSession": "SSO session",
  "field.ssoRegion": "SSO region",
  "field.loginSession": "Login session",
  "field.startUrl": "Start URL",
  "field.roleArn": "Role ARN",
  "field.sourceProfile": "Source profile",

  // Command bar
  "bar.title": "Managed instances",
  "list.matchOne": "{{n}} match",
  "list.matchMany": "{{n}} matches",
  "list.loadedMore": "{{n}}+ loaded",
  "search.placeholder": "Search id, hostname, IP…",
  "search.label": "Search instances",
  "search.submitTitle": "Search the whole fleet",
  "search.submit": "Search",
  "search.resetTitle": "Clear the search and return to the full list",
  "search.reset": "Reset",
  "region.label": "Region",
  "region.auto": "Auto",
  "bar.refreshTitle": "Reload the current list",

  // Loading and empty states
  "list.searching": "Searching for “{{q}}”",
  "list.listingIn": "Listing instances in {{region}}",
  "list.emptyRegion": "No SSM-managed instances in {{region}}.",
  "list.emptyMatch": "No instances match “{{q}}”.",
  "list.loadMore": "Load more ({{n}} at a time)",
  "list.footnote":
    "SSM-managed nodes only. Stopped, terminated and never-registered EC2 instances are not listed.",
  "list.footnoteTz": "Times shown in {{tz}}.",

  // Instance table
  "table.nameTitle": "Hover a status chip to see its last ping time",
  "table.name": "Name",
  "table.instance": "Instance",
  "table.ip": "IP",
  "table.platform": "Platform",
  "row.connectTitle": "Open a shell on this instance",
  "row.notReady": "Not ready",
  "row.connect": "Connect",
  "row.terminalTitle": "Open this session in your default terminal instead",
  "row.terminal": "Terminal",

  // Tags
  "tags.label": "Tags",
  "tag.filter": "Filter by {{label}}",

  // Status badge — `Online` / `ConnectionLost` are AWS's own values and stay
  // as they come; only the surrounding prose is translated.
  "status.unknown": "unknown",
  "status.lastPing": "{{status}} · last ping {{ts}}",
  "status.noPing": "{{status}} · no ping recorded",

  // Terminal confirmation dialog
  "dialog.connectAria": "Connect in your default terminal",
  "dialog.connectTitle": "Connect in your default terminal?",
  "dialog.connectLead":
    "This starts the terminal application your operating system has set as default, and runs:",
  "dialog.connectOutside":
    "The session runs outside this app. Closing the terminal ends it.",
  "dialog.openTerminal": "Open terminal",

  // Session overlay
  "session.instanceName": "Instance Name: {{value}}",

  // Sign-in overlay
  "signin.title": "Sign in to {{name}}",
  "signin.lead": "The command runs here; when it finishes, close this pane.",

  // Profile menu
  "menu.noProfileSelected": "No profile selected",
  "menu.noProfile": "No profile",
  "menu.profiles": "Profiles",
  "menu.loading": "Loading profiles…",
  "menu.noneFound": "No profiles found",

  // Terminal overlay
  "terminal.connecting": "Connecting to {{target}}…",
  "terminal.startingSignIn": "Starting the sign-in command…",

  // Login rail
  "login.checking": "Checking session…",
  "login.credsFoot": "Credentials come from your local AWS CLI caches.",
  "login.credsFootPath":
    "Credentials come from your local AWS CLI caches ({{path}}).",

  // Login plane
  "login.loadingProfiles": "Loading AWS profiles…",

  // No profiles
  "none.title": "No AWS profiles found",
  "none.body": "Create one with {{a}} or {{b}}, then refresh.",

  // Dependencies card — "AWS CLI" and "Session Manager plugin" are product
  // names and stay as they are; the version suffix is built in the code.
  "deps.title": "Dependencies",
  "deps.lead":
    "Sign-in and remote sessions shell out to these. Install once, then press Refresh.",
  "deps.detected": "Detected:",
  "deps.installFor": "Install for",
  "deps.osLabel": "Operating system to install for",
  "deps.installed": " · installed",
  "deps.notInstalled": " · not installed",
  "deps.statusUnavailable": "Status unavailable; refresh to retry.",
  "deps.steps": "Install steps",
  "deps.cliWhy": "Runs the sign-in commands: {{a}}, {{b}}",
  "deps.smpWhy": "Carries the {{a}} / {{b}} sessions to the instance",
  "deps.pathFoot":
    "Status is read from your {{path}}; links and commands target the selected OS and fall back to the official AWS docs.",
  "deps.installGuide": "Installation guide",

  // Download buttons
  "dl.zip": "Download .zip",
  "dl.rpm": "Download .rpm",
  "dl.deb": "Download .deb",
  "dl.pkg": "Download .pkg",
  "dl.msi": "Download .msi",

  // Install footnotes
  "foot.debianRpm":
    "Debian and Ubuntu: the docs page links the .deb build for this same release.",
  "foot.rpmFamily":
    "Amazon Linux, Fedora, RHEL: the docs page links the .rpm build for this same release.",
  "foot.arm64Rpm":
    "The docs page also lists an ARM64 .rpm build for RPM-based distros.",
  "foot.homebrew":
    "Homebrew also works: brew install --cask session-manager-plugin.",
  "foot.windows":
    "Run from PowerShell or cmd; no admin shell needed for the per-user install.",
} as const;

export type MsgKey = keyof typeof en;
