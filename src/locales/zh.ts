import type { MsgKey } from "./en";

/** The Simplified Chinese side of every key in `en.ts`. Typed as
 *  `Record<MsgKey, …>`, so adding a string to `en` without translating it
 *  fails the build. */
export const zh: Record<MsgKey, string> = {
  // Identity
  "brand.tagline": "无需 CLI 的 AWS SSM 会话",

  // Profile rail
  "rail.profile": "配置文件",
  "rail.profileCount": "{{n}} 个配置文件",
  "rail.session": "会话",
  "rail.validUntil": "有效期至 {{ts}}",
  "rail.details": "配置文件详情",
  "rail.definedIn": "定义于",

  // Actions
  "action.refresh": "刷新",
  "action.logout": "退出登录",
  "action.logoutTitleOn": "删除此配置文件的缓存会话并返回登录页面",
  "action.logoutTitleOff": "此配置文件没有可结束的缓存会话",
  "action.cancel": "取消",
  "action.close": "关闭",
  "action.done": "完成",
  "action.copy": "复制",
  "action.copied": "已复制",
  "action.retry": "重试",
  "action.signIn": "登录",
  "action.reload": "重新加载",

  // Preferences
  "pref.display": "显示",
  "pref.dark": "深色",
  "pref.light": "浅色",
  "pref.language": "语言",

  // Profile kinds — CLI/INI concepts keep their English spelling, exactly as
  // the config files write them.
  "kind.login": "aws login",
  "kind.static": "访问密钥",
  "kind.sso": "SSO",
  "kind.sso-session": "SSO 会话",
  "kind.assume-role": "代入角色",
  "kind.incomplete": "不完整",

  // Profile details
  "field.region": "区域",
  "field.account": "账户",
  "field.ssoRole": "SSO 角色",
  "field.ssoSession": "SSO 会话",
  "field.ssoRegion": "SSO 区域",
  "field.loginSession": "登录会话",
  "field.startUrl": "起始 URL",
  "field.roleArn": "角色 ARN",
  "field.sourceProfile": "源配置文件",

  // Command bar
  "bar.title": "托管实例",
  "list.matchOne": "{{n}} 项匹配",
  "list.matchMany": "{{n}} 项匹配",
  "list.loadedMore": "已加载 {{n}}+ 项",
  "search.placeholder": "搜索 ID、主机名、IP…",
  "search.label": "搜索实例",
  "search.submitTitle": "搜索全部实例",
  "search.submit": "搜索",
  "search.resetTitle": "清除搜索并返回完整列表",
  "search.reset": "重置",
  "region.label": "区域",
  "region.auto": "自动",
  // AWS location names, shown beside the region code in the picker.
  "region.name.af-south-1": "非洲（开普敦）",
  "region.name.ap-east-1": "亚太地区（香港）",
  "region.name.ap-east-2": "亚太地区（台北）",
  "region.name.ap-northeast-1": "亚太地区（东京）",
  "region.name.ap-northeast-2": "亚太地区（首尔）",
  "region.name.ap-northeast-3": "亚太地区（大阪）",
  "region.name.ap-south-1": "亚太地区（孟买）",
  "region.name.ap-south-2": "亚太地区（海得拉巴）",
  "region.name.ap-southeast-1": "亚太地区（新加坡）",
  "region.name.ap-southeast-2": "亚太地区（悉尼）",
  "region.name.ap-southeast-3": "亚太地区（雅加达）",
  "region.name.ap-southeast-4": "亚太地区（墨尔本）",
  "region.name.ap-southeast-5": "亚太地区（马来西亚）",
  "region.name.ap-southeast-6": "亚太地区（新西兰）",
  "region.name.ap-southeast-7": "亚太地区（泰国）",
  "region.name.ca-central-1": "加拿大（中部）",
  "region.name.ca-west-1": "加拿大西部（卡尔加里）",
  "region.name.cn-north-1": "中国（北京）",
  "region.name.cn-northwest-1": "中国（宁夏）",
  "region.name.eu-central-1": "欧洲（法兰克福）",
  "region.name.eu-central-2": "欧洲（苏黎世）",
  "region.name.eu-north-1": "欧洲（斯德哥尔摩）",
  "region.name.eu-south-1": "欧洲（米兰）",
  "region.name.eu-south-2": "欧洲（西班牙）",
  "region.name.eu-west-1": "欧洲（爱尔兰）",
  "region.name.eu-west-2": "欧洲（伦敦）",
  "region.name.eu-west-3": "欧洲（巴黎）",
  "region.name.il-central-1": "以色列（特拉维夫）",
  "region.name.me-central-1": "中东（阿联酋）",
  "region.name.me-south-1": "中东（巴林）",
  "region.name.mx-central-1": "墨西哥（中部）",
  "region.name.sa-east-1": "南美洲（圣保罗）",
  "region.name.us-east-1": "美国东部（弗吉尼亚北部）",
  "region.name.us-east-2": "美国东部（俄亥俄）",
  "region.name.us-gov-east-1": "AWS GovCloud（美国东部）",
  "region.name.us-gov-west-1": "AWS GovCloud（美国西部）",
  "region.name.us-west-1": "美国西部（加利福尼亚北部）",
  "region.name.us-west-2": "美国西部（俄勒冈）",
  "bar.refreshTitle": "重新加载当前列表",

  // Loading and empty states
  "list.searching": "正在搜索“{{q}}”",
  "list.listingIn": "正在列出 {{region}} 中的实例",
  "list.emptyRegion": "{{region}} 中没有由 SSM 管理的实例。",
  "list.emptyMatch": "没有与“{{q}}”匹配的实例。",
  "list.loadMore": "加载更多（每次 {{n}} 项）",
  "list.footnote":
    "仅显示由 SSM 管理的节点。已停止、已终止和从未注册的 EC2 实例不会列出。",
  "list.footnoteTz": "时间以 {{tz}} 显示。",

  // Instance table
  "table.nameTitle": "将鼠标悬停在状态标记上可查看上次 ping 时间",
  "table.name": "名称",
  "table.instance": "实例",
  "table.ip": "IP",
  "row.connectTitle": "在此实例上打开 shell",
  "row.notReady": "未就绪",
  "row.connect": "连接",
  "row.terminalTitle": "改为在默认终端中打开此会话",
  "row.terminal": "终端",
  "row.copyPrivateIp": "复制私有 IP",
  "row.copyPublicIp": "复制公有 IP",
  "ip.private": "私有",
  "ip.public": "公有",

  // Tags
  "tags.label": "标签",
  "tag.filter": "按 {{label}} 筛选",

  // Status badge — `Online` / `ConnectionLost` are AWS's own values and stay
  // as they come; only the surrounding prose is translated.
  "status.unknown": "未知",
  "status.lastPing": "{{status}} · 上次 ping {{ts}}",
  "status.noPing": "{{status}} · 无 ping 记录",

  // Terminal confirmation dialog
  "dialog.connectAria": "在默认终端中连接",
  "dialog.connectTitle": "在默认终端中连接？",
  "dialog.connectLead": "这将启动操作系统设置为默认的终端应用，并运行：",
  "dialog.connectOutside": "会话在本应用之外运行。关闭终端即结束会话。",
  "dialog.openTerminal": "打开终端",
  "dialog.openExternalAria": "在浏览器中打开",
  "dialog.openExternalTitle": "在浏览器中打开？",
  "dialog.openExternalLead": "此链接将在应用之外打开：",
  "dialog.openBrowser": "打开浏览器",
  "dialog.logoutAria": "退出登录",
  "dialog.logoutTitle": "退出 {{name}}？",
  "dialog.logoutLead":
    "将从此配置文件的 AWS CLI 缓存中删除已缓存的会话。再次连接需要重新登录。",
  "dialog.credTitle": "重新登录",
  "dialog.credLead":
    "AWS 拒绝了此配置文件的凭证，请求无法继续。请从登录页面重新登录以继续。",
  "dialog.credAction": "前往登录",

  // Session overlay
  "session.instanceName": "实例名称：{{value}}",

  // Sign-in overlay
  "signin.title": "登录 {{name}}",
  "signin.lead": "命令将在此处运行；完成后，请关闭此窗格。",

  // Profile menu
  "menu.noProfileSelected": "未选择配置文件",
  "menu.noProfile": "无配置文件",
  "menu.profiles": "配置文件",
  "menu.loading": "正在加载配置文件…",
  "menu.noneFound": "未找到配置文件",

  // Terminal overlay
  "terminal.connecting": "正在连接 {{target}}…",
  "terminal.startingSignIn": "正在启动登录命令…",

  // Session link monitor
  "link.dead": "此会话已结束",
  "link.deadBody": "AWS 已不再列出该会话，因此您输入的内容无法到达实例。",
  "link.unreachable": "无法连接到 AWS",
  "link.unreachableBody": "会话可能仍然存活。请检查网络后重试。",
  "link.auth": "AWS 拒绝了此配置文件的凭据",
  "link.authBody": "请从登录页面重新登录以继续使用此配置文件。",
  "link.closeSession": "关闭会话",
  "link.probing": "检查中…",

  // Profile reachability
  "reach.unreachable": "无法连接到 AWS",
  "reach.unreachableBody":
    "对 AWS 的请求正在失败，因此此列表可能已过期。请检查网络后重试。",

  // Login rail
  "login.checking": "正在检查会话…",
  "login.credsFoot": "凭证来自本地 AWS CLI 缓存。",
  "login.credsFootPath": "凭证来自本地 AWS CLI 缓存（{{path}}）。",

  // Login plane
  "login.loadingProfiles": "正在加载 AWS 配置文件…",

  // No profiles
  "none.title": "未找到 AWS 配置文件",
  "none.body": "使用 {{a}} 或 {{b}} 创建一个，然后刷新。",

  // Dependencies card — product names stay as they are; the version suffix is
  // built in the code.
  "deps.title": "依赖项",
  "deps.lead": "登录和远程会话依赖这些工具。安装一次，然后按刷新。",
  "deps.detected": "已检测到：",
  "deps.installFor": "安装对象",
  "deps.osLabel": "要安装到的操作系统",
  "deps.installed": " · 已安装",
  "deps.notInstalled": " · 未安装",
  "deps.statusUnavailable": "无法获取状态；刷新以重试。",
  "deps.steps": "安装步骤",
  "deps.cliWhy": "运行登录命令：{{a}}、{{b}}",
  "deps.smpWhy": "将 {{a}} / {{b}} 会话传输到实例",
  "deps.pathFoot":
    "状态从 {{path}} 读取；链接和命令针对所选操作系统，并会回退到 AWS 官方文档。",
  "deps.installGuide": "安装指南",

  // Download buttons
  "dl.zip": "下载 .zip",
  "dl.rpm": "下载 .rpm",
  "dl.deb": "下载 .deb",
  "dl.pkg": "下载 .pkg",
  "dl.msi": "下载 .msi",

  // Install footnotes
  "foot.debianRpm": "Debian 和 Ubuntu：文档页面链接到同一版本的 .deb 构建。",
  "foot.rpmFamily":
    "Amazon Linux、Fedora、RHEL：文档页面链接到同一版本的 .rpm 构建。",
  "foot.arm64Rpm":
    "文档页面还列出了适用于 RPM 系发行版的 ARM64 .rpm 构建。",
  "foot.homebrew":
    "也可使用 Homebrew：brew install --cask session-manager-plugin。",
  "foot.windows": "从 PowerShell 或 cmd 运行；按用户安装无需管理员 shell。",
};
