import type { MsgKey } from "./en";

/** The Japanese side of every key in `en.ts`. Typed as `Record<MsgKey, …>`,
 *  so adding a string to `en` without translating it fails the build. */
export const ja: Record<MsgKey, string> = {
  // Identity
  "brand.tagline": "CLI なしの AWS SSM セッション",

  // Profile rail
  "rail.profile": "プロファイル",
  "rail.profileCount": "{{n}} 件のプロファイル",
  "rail.session": "セッション",
  "rail.validUntil": "{{ts}} まで有効",
  "rail.details": "プロファイルの詳細",
  "rail.definedIn": "定義元",

  // Actions
  "action.refresh": "更新",
  "action.logout": "ログアウト",
  "action.logoutTitleOn":
    "このプロファイルのキャッシュ済みセッションを削除してログインページに戻ります",
  "action.logoutTitleOff":
    "このプロファイルに終了できるキャッシュ済みセッションはありません",
  "action.cancel": "キャンセル",
  "action.close": "閉じる",
  "action.done": "完了",
  "action.copy": "コピー",
  "action.copied": "コピーしました",
  "action.retry": "再試行",
  "action.signIn": "サインイン",
  "action.reload": "再読み込み",

  // Preferences
  "pref.display": "表示",
  "pref.dark": "ダーク",
  "pref.light": "ライト",
  "pref.language": "言語",

  // Profile kinds
  "kind.login": "aws login",
  "kind.static": "アクセスキー",
  "kind.sso": "SSO",
  "kind.sso-session": "SSO セッション",
  "kind.assume-role": "assume role",
  "kind.incomplete": "不完全",

  // Profile details
  "field.region": "リージョン",
  "field.account": "アカウント",
  "field.ssoRole": "SSO ロール",
  "field.ssoSession": "SSO セッション",
  "field.ssoRegion": "SSO リージョン",
  "field.loginSession": "ログインセッション",
  "field.startUrl": "開始 URL",
  "field.roleArn": "ロール ARN",
  "field.sourceProfile": "ソースプロファイル",

  // Command bar
  "bar.title": "マネージドインスタンス",
  "list.matchOne": "{{n}} 件一致",
  "list.matchMany": "{{n}} 件一致",
  "list.loadedMore": "{{n}}+ 件を表示中",
  "search.placeholder": "ID、ホスト名、IP を検索…",
  "search.label": "インスタンスを検索",
  "search.submitTitle": "フリート全体を検索",
  "search.submit": "検索",
  "search.resetTitle": "検索をクリアして全件のリストに戻します",
  "search.reset": "リセット",
  "region.label": "リージョン",
  "region.auto": "自動",
  "bar.refreshTitle": "現在のリストを再読み込み",

  // Loading and empty states
  "list.searching": "「{{q}}」を検索中",
  "list.listingIn": "{{region}} のインスタンスを取得中",
  "list.emptyRegion": "{{region}} に SSM 管理のインスタンスはありません。",
  "list.emptyMatch": "「{{q}}」に一致するインスタンスはありません。",
  "list.loadMore": "さらに読み込む（1回 {{n}} 件）",
  "list.footnote":
    "SSM 管理ノードのみを表示します。停止中・終了済み・未登録の EC2 インスタンスは一覧に含まれません。",
  "list.footnoteTz": "時刻は {{tz}} 表示です。",

  // Instance table
  "table.nameTitle": "ステータスにカーソルを乗せると最終ピング時刻を表示します",
  "table.name": "名前",
  "table.instance": "インスタンス",
  "table.ip": "IP",
  "table.platform": "プラットフォーム",
  "row.connectTitle": "このインスタンスでシェルを開きます",
  "row.notReady": "準備未完了",
  "row.connect": "接続",
  "row.terminalTitle": "代わりにこのセッションをデフォルトのターミナルで開きます",
  "row.terminal": "ターミナル",

  // Tags
  "tags.label": "タグ",
  "tag.filter": "{{label}} で絞り込み",

  // Status badge
  "status.unknown": "不明",
  "status.lastPing": "{{status}} · 最終ピング {{ts}}",
  "status.noPing": "{{status}} · ピング記録なし",

  // Terminal confirmation dialog
  "dialog.connectAria": "デフォルトのターミナルで接続",
  "dialog.connectTitle": "デフォルトのターミナルで接続しますか？",
  "dialog.connectLead":
    "OS のデフォルトに設定されたターミナルアプリを起動し、次のコマンドを実行します：",
  "dialog.connectOutside":
    "セッションはこのアプリの外で実行されます。ターミナルを閉じると終了します。",
  "dialog.openTerminal": "ターミナルを開く",

  // Session overlay
  "session.instanceName": "インスタンス名: {{value}}",

  // Sign-in overlay
  "signin.title": "{{name}} にサインイン",
  "signin.lead": "コマンドはここで実行されます。完了したら、このペインを閉じてください。",

  // Profile menu
  "menu.noProfileSelected": "プロファイル未選択",
  "menu.noProfile": "プロファイルなし",
  "menu.profiles": "プロファイル",
  "menu.loading": "プロファイルを読み込み中…",
  "menu.noneFound": "プロファイルが見つかりません",

  // Terminal overlay
  "terminal.connecting": "{{target}} に接続中…",
  "terminal.startingSignIn": "サインインコマンドを起動中…",

  // Login rail
  "login.checking": "セッションを確認中…",
  "login.credsFoot": "資格情報はローカルの AWS CLI キャッシュから取得します。",
  "login.credsFootPath":
    "資格情報はローカルの AWS CLI キャッシュ（{{path}}）から取得します。",

  // Login plane
  "login.loadingProfiles": "AWS プロファイルを読み込み中…",

  // No profiles
  "none.title": "AWS プロファイルが見つかりません",
  "none.body": "{{a}} か {{b}} で作成してから、更新してください。",

  // Dependencies card
  "deps.title": "依存関係",
  "deps.lead":
    "サインインとリモートセッションはこれらのツールに依存します。一度インストールしたら、更新を押してください。",
  "deps.detected": "検出:",
  "deps.installFor": "インストール対象",
  "deps.osLabel": "インストール対象の OS",
  "deps.installed": " · インストール済み",
  "deps.notInstalled": " · 未インストール",
  "deps.statusUnavailable": "ステータスを取得できません。更新して再試行してください。",
  "deps.steps": "インストール手順",
  "deps.cliWhy": "サインインコマンドを実行します: {{a}}, {{b}}",
  "deps.smpWhy": "{{a}} / {{b}} セッションをインスタンスへ受け渡します",
  "deps.pathFoot":
    "ステータスは {{path}} から読み取ります。リンクとコマンドは選択中の OS 向けで、公式 AWS ドキュメントにフォールバックします。",
  "deps.installGuide": "インストールガイド",

  // Download buttons
  "dl.zip": "ダウンロード（.zip）",
  "dl.rpm": "ダウンロード（.rpm）",
  "dl.deb": "ダウンロード（.deb）",
  "dl.pkg": "ダウンロード（.pkg）",
  "dl.msi": "ダウンロード（.msi）",

  // Install footnotes
  "foot.debianRpm":
    "Debian / Ubuntu: 同じリリースの .deb ビルドがドキュメントページにリンクされています。",
  "foot.rpmFamily":
    "Amazon Linux / Fedora / RHEL: 同じリリースの .rpm ビルドがドキュメントページにリンクされています。",
  "foot.arm64Rpm":
    "RPM 系ディストリ向けの ARM64 .rpm ビルドもドキュメントページに掲載されています。",
  "foot.homebrew":
    "Homebrew でも入手できます: brew install --cask session-manager-plugin",
  "foot.windows":
    "PowerShell または cmd から実行してください。ユーザー単位のインストールに管理者権限は不要です。",
};
