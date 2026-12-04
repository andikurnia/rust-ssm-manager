import type { MsgKey } from "./en";

/** The Japanese side of every key in `en.ts`. Typed as `Record<MsgKey, …>`,
 *  so adding a string to `en` without translating it fails the build. */
export const ja: Record<MsgKey, string> = {
  // Meta
  "meta.title": "SSM Manager — CLI なしの AWS SSM セッション",
  "meta.description":
    "AWS SSM セッションを開くデスクトップアプリ：プロファイルの準備状況、組み込みターミナル、フリート検索、ディストロ別のセットアップ、英語・日本語・中国語（簡体字）UI をひとつのウィンドウに。",

  // Header
  "nav.sections": "セクション",
  "nav.workflow": "ワークフロー",
  "nav.features": "機能",
  "nav.run": "インストール",
  "theme.group": "カラーテーマ",
  "theme.dark": "ダークテーマ",
  "theme.light": "ライトテーマ",
  "lang.group": "言語",
  "nav.github": "GitHub",

  // Hero
  "hero.tagline": "CLI なしの AWS SSM セッション",
  "hero.body":
    "Session Manager のシェルを開くデスクトップウィンドウ。ターミナルに触れる前にプロファイルの準備状況を伝え、サインインとセッションはアプリの中で実行し、接続したいマネージドインスタンスをどこでも探せます。UI は英語・日本語・中国語（簡体字）に対応しています。",
  "hero.download": "{{version}} をダウンロード",
  "donate.alt": "PayPal で寄付",

  // Workflow
  "workflow.title": "1 セッション、4 ステップ",
  "workflow.lead": "ターミナルを開かずに、プロファイルからシェルまで。",
  "workflow.1.title": "プロファイルを選択",
  "workflow.1.line":
    "準備状況とトークンの有効期限は AWS CLI のキャッシュから読み取ります。",
  "workflow.2.title": "必要ならサインイン",
  "workflow.2.line":
    "コマンドはアプリ内のターミナルで実行され、終了するとリストが再読み込みされます。",
  "workflow.3.title": "インスタンスを見つける",
  "workflow.3.line":
    "ID・ホスト名・IP で検索し、タグでさらに絞り込みます。",
  "workflow.4.title": "セッションを開く",
  "workflow.4.line":
    "ここから接続するか、セッションをターミナルに引き渡します。",

  // Inside the window
  "reel.title": "ウィンドウの中身",
  "reel.lead": "準備状況・検索・接続・セットアップの順に。",
  "reel.loading": "デモを読み込み中…",
  "reel.play": "アニメーションを再生",
  "reel.pause": "アニメーションを停止",
  "reel.sample": "サンプルデータ：ドキュメント用のアドレスとプレースホルダーのアカウント。",
  "reel.beat1": "レールで見守るプロファイルの準備状況",
  "reel.beat2": "フリート全体を検索：ID・ホスト名・IP",
  "reel.beat3": "ここから接続するか、セッションをターミナルへ",
  "reel.beat4": "サインインはアプリ内のターミナルで",
  "reel.beat5": "Ubuntu を検出、適切なパッケージを提示",
  "reel.beat6": "インストール手順は不足したときだけ",

  // Every feature
  "features.title": "各機能がどこにあるか",
  "features.lead":
    "機能を選ぶと、右のウィンドウがアプリの中での位置を正確に示します。",
  "features.caption":
    "アンバーの枠がその機能の位置を示し、ズームしても切り取らずに表示します。",
  "features.altMain": "SSM Manager：{{title}}（メインウィンドウの位置）",
  "features.altLogin": "SSM Manager：{{title}}（ログイン画面の位置）",

  "feature.readiness.title": "プロファイルの準備状況",
  "feature.readiness.body":
    "読み込み前にすべてのプロファイルをチェックします。キャッシュ済み・期限切れ・更新可能な SSO および aws login トークンを AWS CLI のキャッシュから直接読み取り、結果と正確な有効期限をレールに表示します。",
  "feature.profiles.title": "プロファイルの切り替え",
  "feature.profiles.body":
    "ウィンドウを離れずにプロファイルを切り替えられます。レール下の開閉欄に、ロール ARN・開始 URL・セッション名・定義ファイルが入っています。",
  "feature.search.title": "フリート全体を検索",
  "feature.search.body":
    "検索は表示中のページだけでなくフリート全体にかかります。ID・ホスト名・プライベート IP・パブリック IP のどれも一致します。リセットで全件に戻ります。",
  "feature.tags.title": "タグで絞り込み",
  "feature.tags.body":
    "タグはそのままフィルターになります。env=staging を一度クリックするだけで、そのタグがフリート全体への検索クエリになります。",
  "feature.status.title": "ステータスと最終ピング",
  "feature.status.body":
    "各行はチェックボックスのステータスから始まり、ホバーで最終ピング時刻を表示します。繋がらないノードは、シェルを開く前に分かります。",
  "feature.ips.title": "プライベートとパブリック IP",
  "feature.ips.body":
    "2 つのアドレスが同じカラムに入り、それぞれにコピーボタンが付きます。上にプライベート、インスタンスに公有 IP があれば下にパブリック、なければダッシュで表示されます。",
  "feature.connect.title": "接続、または引き渡し",
  "feature.connect.body":
    "Connect はウィンドウの中にターミナルを開きます。Terminal は実行されるコマンドを確認した上で、セッションをデフォルトのターミナルアプリに引き渡します。リストをスクロールしても 2 つのボタンは右端に固定されます。",
  "feature.sticky.title": "固定されるリスト見出し",
  "feature.sticky.body":
    "リストをスクロールしてもカラム見出しがツールバーの下に留まり、名前・インスタンス・IP が画面から消えません。",
  "feature.themes.title": "2 つのスキン",
  "feature.themes.body":
    "アプリには 2 つのスキンを搭載：デフォルトのグラファイト（ダーク）と、レール下の Display スイッチで切り替わるウォーパーペーパー（ライト）。選択は保存され、次回起動時に復元されます。",
  "feature.signin.title": "アプリ内でのサインイン",
  "feature.signin.body":
    "サインインを押すと、そのプロファイルのコマンド（aws sso login、aws login など）が見えるターミナルペインで実行されます。終了するとプロファイルが再チェックされ、リストが読み込まれます。",
  "feature.distro.title": "ディストロに合わせたセットアップ",
  "feature.distro.body":
    "ログイン画面は /etc/os-release を読み取ります。Ubuntu には .deb、Amazon Linux には .rpm のコマンドを出し、2 つのチェックボックスが不足しているツールを示します。",
  "feature.install.title": "必要なときだけ現れる手順",
  "feature.install.body":
    "2 つのツールが揃っていれば手順は折りたたまれたまま。ひとつでも欠けると、実行するコマンドとともに自分で開きます。",

  // The two-skins demo chips
  "skins.sso": "SSO トークンをキャッシュ済み",
  "skins.display": "表示",
  "skins.dark": "ダーク",
  "skins.light": "ライト",
  "skins.language": "言語",

  // Install
  "run.title": "インストール",
  "run.lead":
    "Intel/AMD（x86_64）と ARM（arm64）の両ハードウェア向けに、Linux、Windows、macOS 向けのビルド済みパッケージをインストールし、お手持ちの AWS 資格情報キャッシュでサインインできます。CLI のラッパーもエージェントもありません。",
  "run.download": "GitHub Releases からダウンロード",
  "run.dlAria": "{{platform}} 向けの {{pkg}} をダウンロード",

  // Support
  "support.body":
    "SSM Manager は無料のオープンソフトウェアです。ターミナルタブを 1 つ減らせたら、PayPal で開発を支援できます。",
};
