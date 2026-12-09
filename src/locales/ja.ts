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
  // リージョンコードの隣に表示する AWS のロケーション名。
  "region.name.af-south-1": "アフリカ (ケープタウン)",
  "region.name.ap-east-1": "アジアパシフィック (香港)",
  "region.name.ap-east-2": "アジアパシフィック (台北)",
  "region.name.ap-northeast-1": "アジアパシフィック (東京)",
  "region.name.ap-northeast-2": "アジアパシフィック (ソウル)",
  "region.name.ap-northeast-3": "アジアパシフィック (大阪)",
  "region.name.ap-south-1": "アジアパシフィック (ムンバイ)",
  "region.name.ap-south-2": "アジアパシフィック (ハイデラバード)",
  "region.name.ap-southeast-1": "アジアパシフィック (シンガポール)",
  "region.name.ap-southeast-2": "アジアパシフィック (シドニー)",
  "region.name.ap-southeast-3": "アジアパシフィック (ジャカルタ)",
  "region.name.ap-southeast-4": "アジアパシフィック (メルボルン)",
  "region.name.ap-southeast-5": "アジアパシフィック (マレーシア)",
  "region.name.ap-southeast-6": "アジアパシフィック (ニュージーランド)",
  "region.name.ap-southeast-7": "アジアパシフィック (タイ)",
  "region.name.ca-central-1": "カナダ (中部)",
  "region.name.ca-west-1": "カナダ西部 (カルガリー)",
  "region.name.cn-north-1": "中国 (北京)",
  "region.name.cn-northwest-1": "中国 (寧夏)",
  "region.name.eu-central-1": "欧州 (フランクフルト)",
  "region.name.eu-central-2": "欧州 (チューリッヒ)",
  "region.name.eu-north-1": "欧州 (ストックホルム)",
  "region.name.eu-south-1": "欧州 (ミラノ)",
  "region.name.eu-south-2": "欧州 (スペイン)",
  "region.name.eu-west-1": "欧州 (アイルランド)",
  "region.name.eu-west-2": "欧州 (ロンドン)",
  "region.name.eu-west-3": "欧州 (パリ)",
  "region.name.il-central-1": "イスラエル (テルアビブ)",
  "region.name.me-central-1": "中東 (アラブ首長国連邦)",
  "region.name.me-south-1": "中東 (バーレーン)",
  "region.name.mx-central-1": "メキシコ (中部)",
  "region.name.sa-east-1": "南米 (サンパウロ)",
  "region.name.us-east-1": "米国東部 (バージニア北部)",
  "region.name.us-east-2": "米国東部 (オハイオ)",
  "region.name.us-gov-east-1": "AWS GovCloud (米国東部)",
  "region.name.us-gov-west-1": "AWS GovCloud (米国西部)",
  "region.name.us-west-1": "米国西部 (北カリフォルニア)",
  "region.name.us-west-2": "米国西部 (オレゴン)",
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
  "row.connectTitle": "このインスタンスでシェルを開きます",
  "row.notReady": "準備未完了",
  "row.connect": "接続",
  "row.terminalTitle": "代わりにこのセッションをデフォルトのターミナルで開きます",
  "row.terminal": "ターミナル",
  "row.copyPrivateIp": "プライベート IP をコピー",
  "row.copyPublicIp": "パブリック IP をコピー",
  "ip.private": "プライベート",
  "ip.public": "パブリック",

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
  "dialog.openExternalAria": "ブラウザで開く",
  "dialog.openExternalTitle": "ブラウザで開きますか？",
  "dialog.openExternalLead": "このリンクはアプリの外で開きます：",
  "dialog.openBrowser": "ブラウザで開く",
  "dialog.logoutAria": "ログアウト",
  "dialog.logoutTitle": "{{name}} からログアウトしますか？",
  "dialog.logoutLead":
    "このプロファイルのキャッシュ済みセッションを AWS CLI キャッシュから削除します。接続するには再度サインインしてください。",
  "dialog.credTitle": "再度サインイン",
  "dialog.credLead":
    "AWS がこのプロファイルの資格情報を拒否しました。ログインページから再度サインインして続行してください。",
  "dialog.credAction": "ログインページへ",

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

  // Session link monitor
  "link.dead": "このセッションは終了しました",
  "link.deadBody":
    "AWS がセッションを一覧から削除したため、入力がインスタンスに届きません。",
  "link.unreachable": "AWS に接続できません",
  "link.unreachableBody":
    "セッションは生きている可能性があります。ネットワークを確認して再試行してください。",
  "link.auth": "AWS がこのプロファイルの資格情報を拒否しました",
  "link.authBody": "ログインページから再度サインインしてください。",
  "link.closeSession": "セッションを閉じる",
  "link.probing": "確認中…",

  // Profile reachability
  "reach.unreachable": "AWS に接続できません",
  "reach.unreachableBody":
    "AWS へのリクエストが失敗しているため、この一覧が古くなっている可能性があります。ネットワークを確認して再試行してください。",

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
