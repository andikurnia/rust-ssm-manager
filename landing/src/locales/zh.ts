import type { MsgKey } from "./en";

/** The Simplified Chinese side of every key in `en.ts`. Typed as
 *  `Record<MsgKey, …>`, so adding a string to `en` without translating it
 *  fails the build. */
export const zh: Record<MsgKey, string> = {
  // Meta
  "meta.title": "SSM Manager — 无需 CLI 的 AWS SSM 会话",
  "meta.description":
    "一款打开 AWS SSM 会话的桌面应用：配置文件就绪状态、内嵌终端、实例搜索、按发行版定制的安装步骤，以及英语、日语、简体中文界面，尽在一个窗口。",

  // Header
  "nav.sections": "章节",
  "nav.workflow": "工作流程",
  "nav.features": "功能",
  "nav.run": "安装",
  "theme.group": "颜色主题",
  "theme.dark": "深色主题",
  "theme.light": "浅色主题",
  "lang.group": "语言",
  "nav.github": "GitHub",

  // Hero
  "hero.tagline": "无需 CLI 的 AWS SSM 会话",
  "hero.body":
    "一个用于打开 Session Manager shell 的桌面窗口：在你接触终端之前就告诉你配置文件是否就绪，在应用内运行登录和会话，找到任何值得连接的托管实例，并支持英语、日语和简体中文。",
  "hero.download": "下载 {{version}}",
  "donate.alt": "通过 PayPal 捐赠",

  // Workflow
  "workflow.title": "一次会话，四步完成",
  "workflow.lead": "无需先打开终端，从配置文件直达 shell。",
  "workflow.1.title": "选择配置文件",
  "workflow.1.line": "就绪状态和令牌有效期直接从 AWS CLI 缓存读取。",
  "workflow.2.title": "按需登录",
  "workflow.2.line": "命令在应用内终端中运行；退出后列表会自动重新加载。",
  "workflow.3.title": "找到实例",
  "workflow.3.line": "按 ID、主机名或 IP 搜索，再用标签缩小范围。",
  "workflow.4.title": "打开会话",
  "workflow.4.line": "在此连接，或将会话交给你的终端。",

  // Inside the window
  "reel.title": "窗口内部",
  "reel.lead": "就绪、搜索、连接和安装，按此顺序。",
  "reel.loading": "正在加载演示…",
  "reel.play": "播放动画",
  "reel.pause": "暂停动画",
  "reel.sample": "示例数据：文档中的地址和占位账户。",
  "reel.beat1": "在侧栏中查看配置文件就绪状态",
  "reel.beat2": "搜索全部实例：ID、主机名或 IP",
  "reel.beat3": "在此连接，或将会话交给终端",
  "reel.beat4": "登录在应用内终端中运行",
  "reel.beat5": "检测到 Ubuntu，推荐正确的软件包",
  "reel.beat6": "仅在缺少组件时显示安装步骤",

  // Every feature
  "features.title": "每项功能的位置",
  "features.lead": "选择一项功能：右侧窗口会准确框出它在应用中的位置。",
  "features.caption":
    "琥珀色边框标出该功能在应用中的位置；视图会放大到该处，但不会裁切截图。",
  "features.altMain": "SSM Manager：主窗口中框出的{{title}}",
  "features.altLogin": "SSM Manager：登录视图中框出的{{title}}",

  "feature.readiness.title": "配置文件就绪状态",
  "feature.readiness.body":
    "所有内容加载前都会检查每个配置文件。已缓存、已过期或可刷新的 SSO 和 aws login 令牌直接从 AWS CLI 缓存读取，侧栏会给出结论和准确的到期时间。",
  "feature.profiles.title": "配置文件切换",
  "feature.profiles.body":
    "无需离开窗口即可切换配置文件。侧栏下方的展开区包含角色 ARN、起始 URL、会话名称，以及每个配置文件的定义文件。",
  "feature.search.title": "搜索全部实例",
  "feature.search.body":
    "搜索覆盖全部实例，而不只是已加载的页面：ID、主机名、私有和公有 IP 都能匹配。重置即可回到完整列表。",
  "feature.tags.title": "标签筛选",
  "feature.tags.body":
    "标签也可作为筛选器。单击 env=staging 即可将该标签变为针对全部实例的搜索查询。",
  "feature.status.title": "状态与上次 ping",
  "feature.status.body":
    "每一行都以复选框状态开头，悬停时显示上次 ping 时间，让你在打开无法连接的 shell 之前就发现失效节点。",
  "feature.ips.title": "私有和公有 IP",
  "feature.ips.body":
    "两个地址共用一列，各自带有复制按钮：私有地址在上，实例有公有地址时显示在下方。缺少地址时显示短横线。",
  "feature.connect.title": "连接或移交",
  "feature.connect.body":
    "连接会在窗口内打开终端。终端会先显示将要运行的确切命令，再将会话交给默认终端应用。列表滚动时，两个操作始终固定在右边缘。",
  "feature.sticky.title": "固定的列表表头",
  "feature.sticky.body":
    "列表滚动时，列标题会固定在工具栏正下方，让名称、实例和 IP 始终留在屏幕上。",
  "feature.themes.title": "两套皮肤",
  "feature.themes.body":
    "应用内置两套皮肤：默认的石墨深色，以及通过侧栏底部显示开关切换的暖纸浅色。你的选择会被保存，并在下次打开应用时恢复。",
  "feature.signin.title": "应用内登录",
  "feature.signin.body":
    "按下登录后，该配置文件自己的命令（aws sso login、aws login 等）会在可见的终端窗格中运行。退出后，配置文件会重新检查，列表随之加载。",
  "feature.distro.title": "按发行版定制安装",
  "feature.distro.body":
    "登录视图会读取 /etc/os-release：Ubuntu 显示 .deb 命令，Amazon Linux 显示 .rpm，两个复选框会报告仍缺少哪个工具。",
  "feature.install.title": "按需显示安装步骤",
  "feature.install.body":
    "两个工具都安装后，说明会保持折叠。一旦缺少其中一个，它们会自动展开并显示要运行的命令。",

  // The two-skins demo chips
  "skins.sso": "SSO 令牌已缓存",
  "skins.display": "显示",
  "skins.dark": "深色",
  "skins.light": "浅色",
  "skins.language": "语言",

  // Install
  "run.title": "安装",
  "run.lead":
    "面向 Intel/AMD（x86_64）与 ARM（arm64）硬件的 Linux、Windows 和 macOS 预构建软件包。安装一个即可用现有的 AWS 凭证缓存登录。无需包装 CLI，也没有代理。",
  "run.download": "从 GitHub Releases 下载",
  "run.dlAria": "下载适用于 {{platform}} 的 {{pkg}}",

  // Support
  "support.body":
    "SSM Manager 免费且开源。如果它为你省下一个终端标签页，可以通过 PayPal 支持它的开发。",
};
