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
  // AWS location names, shown beside the region code in the picker.
  "region.name.af-south-1": "Africa (Cape Town)",
  "region.name.ap-east-1": "Asia Pacific (Hong Kong)",
  "region.name.ap-east-2": "Asia Pacific (Taipei)",
  "region.name.ap-northeast-1": "Asia Pacific (Tokyo)",
  "region.name.ap-northeast-2": "Asia Pacific (Seoul)",
  "region.name.ap-northeast-3": "Asia Pacific (Osaka)",
  "region.name.ap-south-1": "Asia Pacific (Mumbai)",
  "region.name.ap-south-2": "Asia Pacific (Hyderabad)",
  "region.name.ap-southeast-1": "Asia Pacific (Singapore)",
  "region.name.ap-southeast-2": "Asia Pacific (Sydney)",
  "region.name.ap-southeast-3": "Asia Pacific (Jakarta)",
  "region.name.ap-southeast-4": "Asia Pacific (Melbourne)",
  "region.name.ap-southeast-5": "Asia Pacific (Malaysia)",
  "region.name.ap-southeast-6": "Asia Pacific (New Zealand)",
  "region.name.ap-southeast-7": "Asia Pacific (Thailand)",
  "region.name.ca-central-1": "Canada (Central)",
  "region.name.ca-west-1": "Canada West (Calgary)",
  "region.name.cn-north-1": "China (Beijing)",
  "region.name.cn-northwest-1": "China (Ningxia)",
  "region.name.eu-central-1": "Europe (Frankfurt)",
  "region.name.eu-central-2": "Europe (Zurich)",
  "region.name.eu-north-1": "Europe (Stockholm)",
  "region.name.eu-south-1": "Europe (Milan)",
  "region.name.eu-south-2": "Europe (Spain)",
  "region.name.eu-west-1": "Europe (Ireland)",
  "region.name.eu-west-2": "Europe (London)",
  "region.name.eu-west-3": "Europe (Paris)",
  "region.name.il-central-1": "Israel (Tel Aviv)",
  "region.name.me-central-1": "Middle East (UAE)",
  "region.name.me-south-1": "Middle East (Bahrain)",
  "region.name.mx-central-1": "Mexico (Central)",
  "region.name.sa-east-1": "South America (São Paulo)",
  "region.name.us-east-1": "US East (N. Virginia)",
  "region.name.us-east-2": "US East (Ohio)",
  "region.name.us-gov-east-1": "AWS GovCloud (US-East)",
  "region.name.us-gov-west-1": "AWS GovCloud (US-West)",
  "region.name.us-west-1": "US West (N. California)",
  "region.name.us-west-2": "US West (Oregon)",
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
  "row.connectTitle": "Open a shell on this instance",
  "row.notReady": "Not ready",
  "row.connect": "Connect",
  "row.terminalTitle": "Open this session in your default terminal instead",
  "row.terminal": "Terminal",
  "row.copyPrivateIp": "Copy private IP",
  "row.copyPublicIp": "Copy public IP",
  "ip.private": "Private",
  "ip.public": "Public",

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
  "dialog.openExternalAria": "Open in browser",
  "dialog.openExternalTitle": "Open in your browser?",
  "dialog.openExternalLead": "This link opens outside the app:",
  "dialog.openBrowser": "Open browser",
  "dialog.logoutAria": "Log out",
  "dialog.logoutTitle": "Log out of {{name}}?",
  "dialog.logoutLead":
    "Deletes this profile's cached session from the AWS CLI cache. You will need to sign in again to connect.",
  "dialog.credTitle": "Sign in again",
  "dialog.credLead":
    "AWS refused this profile's credentials, so requests can no longer run. Sign in again from the login page to continue.",
  "dialog.credAction": "Go to login",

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

  // Session link monitor — the background poll's verdict on one open session
  "link.dead": "This session has ended",
  "link.deadBody":
    "AWS no longer lists it, so what you type no longer reaches the instance.",
  "link.unreachable": "AWS cannot be reached",
  "link.unreachableBody":
    "The session may still be alive. Check your network, then retry.",
  "link.auth": "AWS refused this profile's credentials",
  "link.authBody":
    "Sign in again from the login page to keep using this profile.",
  "link.closeSession": "Close session",
  "link.probing": "Checking…",

  // Profile reachability — the background probe behind the workspace
  "reach.unreachable": "AWS cannot be reached",
  "reach.unreachableBody":
    "Requests to AWS are failing, so this list may be stale. Check your network, then retry.",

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
