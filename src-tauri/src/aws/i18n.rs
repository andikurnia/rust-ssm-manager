//! The readiness check's prose, in English, Japanese, and Simplified Chinese.
//!
//! Every message carries all three languages in one struct literal, so the
//! compiler refuses a translation that exists in only some of them. Shell
//! commands inside the sentences are copied verbatim into all three — they are
//! typed as-is, never localized. Raw AWS error text stays English by design;
//! it contains SDK detail the UI shows unchanged.

/// The three languages the app ships. Any other tag resolves to `En`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lang {
    En,
    Ja,
    Zh,
}

impl Lang {
    /// Accepts the tag the frontend sends: "ja", "ja-JP", "zh-CN", "en-US", …
    pub fn from_tag(tag: &str) -> Lang {
        let lower = tag.to_ascii_lowercase();
        if lower.starts_with("zh") {
            Lang::Zh
        } else if lower.starts_with("ja") {
            Lang::Ja
        } else {
            Lang::En
        }
    }
}

struct Message {
    en: &'static str,
    ja: &'static str,
    zh: &'static str,
}

/// Key → all three translations. Keys are dotted, grouped by the sentence's
/// job, and interpolation uses the same `{{name}}` placeholders as the
/// frontend.
const MESSAGES: &[(&str, Message)] = &[
    // ---------------------------------------------------------- headlines
    (
        "headline.signed_in",
        Message {
            en: "Signed in with `aws login`",
            ja: "`aws login` でサインイン済み",
            zh: "`aws login` 已登录",
        },
    ),
    (
        "headline.login_expired",
        Message {
            en: "`aws login` session expired",
            ja: "`aws login` のセッションが期限切れ",
            zh: "`aws login` 会话已过期",
        },
    ),
    (
        "headline.not_signed_in",
        Message {
            en: "Not signed in",
            ja: "未サインイン",
            zh: "尚未登录",
        },
    ),
    (
        "headline.login_session_empty",
        Message {
            en: "`login_session` is empty",
            ja: "`login_session` が空です",
            zh: "`login_session` 为空",
        },
    ),
    (
        "headline.static_keys",
        Message {
            en: "Static access keys found",
            ja: "静的アクセスキーあり",
            zh: "发现静态访问密钥",
        },
    ),
    (
        "headline.sso_cached",
        Message {
            en: "SSO token cached",
            ja: "SSO トークンをキャッシュ済み",
            zh: "SSO 令牌已缓存",
        },
    ),
    (
        "headline.sso_expired",
        Message {
            en: "SSO token expired",
            ja: "SSO トークンの有効期限切れ",
            zh: "SSO 令牌已过期",
        },
    ),
    (
        "headline.not_logged_in",
        Message {
            en: "Not logged in",
            ja: "未ログイン",
            zh: "未登录",
        },
    ),
    (
        "headline.sso_incomplete",
        Message {
            en: "SSO configuration is incomplete",
            ja: "SSO 設定が不完全です",
            zh: "SSO 配置不完整",
        },
    ),
    (
        "headline.assumes_via_profile",
        Message {
            en: "Assumes a role via profile '{{source}}'",
            ja: "プロファイル '{{source}}' 経由でロールを引き受けます",
            zh: "通过配置文件 '{{source}}' 代入角色",
        },
    ),
    (
        "headline.broken_chain",
        Message {
            en: "Broken assume-role chain",
            ja: "assume-role のチェーンが壊れています",
            zh: "assume-role 链已断裂",
        },
    ),
    (
        "headline.assumes_via_credential_source",
        Message {
            en: "Assumes a role via credential_source",
            ja: "credential_source 経由でロールを引き受けます",
            zh: "通过 credential_source 代入角色",
        },
    ),
    (
        "headline.no_credentials",
        Message {
            en: "No credentials configured",
            ja: "資格情報が設定されていません",
            zh: "未配置凭证",
        },
    ),
    // ------------------------------------------------------------- notes
    (
        "note.token_valid_until",
        Message {
            en: "Access token valid until {{ts}}.",
            ja: "アクセストークンは {{ts}} まで有効です。",
            zh: "访问令牌有效期至 {{ts}}。",
        },
    ),
    (
        "note.token_expired_refreshable",
        Message {
            en: "Access token expired at {{ts}}; a refresh token is present and will be tried on the next call. If that fails, run `aws login --profile {{name}}`.",
            ja: "アクセストークンは {{ts}} に期限切れです。リフレッシュトークンがあるため、次の呼び出しで更新を試みます。失敗した場合は `aws login --profile {{name}}` を実行してください。",
            zh: "访问令牌已于 {{ts}} 过期；存在刷新令牌，将在下次调用时尝试刷新。若刷新失败，请运行 `aws login --profile {{name}}`。",
        },
    ),
    (
        "note.expired_at",
        Message {
            en: "Expired at {{ts}}.",
            ja: "{{ts}} に期限切れです。",
            zh: "已于 {{ts}} 过期。",
        },
    ),
    (
        "note.run_aws_login_again",
        Message {
            en: "Run `aws login --profile {{name}}` to sign in again.",
            ja: "再サインインするには `aws login --profile {{name}}` を実行してください。",
            zh: "运行 `aws login --profile {{name}}` 重新登录。",
        },
    ),
    (
        "note.no_cached_login",
        Message {
            en: "No cached `aws login` session matches this profile.",
            ja: "このプロファイルに一致するキャッシュ済み `aws login` セッションがありません。",
            zh: "没有与此配置文件匹配的已缓存 `aws login` 会话。",
        },
    ),
    (
        "note.run_aws_login",
        Message {
            en: "Run `aws login --profile {{name}}` to sign in.",
            ja: "サインインするには `aws login --profile {{name}}` を実行してください。",
            zh: "运行 `aws login --profile {{name}}` 登录。",
        },
    ),
    (
        "note.remove_login_session",
        Message {
            en: "Remove the `login_session` line or set it to a valid session ARN.",
            ja: "`login_session` 行を削除するか、有効なセッション ARN を設定してください。",
            zh: "删除 `login_session` 行，或将其设置为有效的会话 ARN。",
        },
    ),
    (
        "note.plain_text_keys",
        Message {
            en: "Credentials are stored in plain text in the shared credentials file.",
            ja: "資格情報は共有認証情報ファイルに平文で保存されています。",
            zh: "凭证以明文存储在共享凭证文件中。",
        },
    ),
    (
        "note.session_valid_until",
        Message {
            en: "Session valid until {{ts}}.",
            ja: "セッションは {{ts}} まで有効です。",
            zh: "会话有效期至 {{ts}}。",
        },
    ),
    (
        "note.no_cached_sso",
        Message {
            en: "No cached SSO token for this start URL.",
            ja: "この開始 URL に対するキャッシュ済み SSO トークンがありません。",
            zh: "此起始 URL 没有已缓存的 SSO 令牌。",
        },
    ),
    (
        "note.no_start_url",
        Message {
            en: "No `sso_start_url` could be resolved for this profile.",
            ja: "このプロファイルの `sso_start_url` を解決できませんでした。",
            zh: "无法为此配置文件解析 `sso_start_url`。",
        },
    ),
    (
        "note.no_region",
        Message {
            en: "No default region set, so calls will need one explicitly.",
            ja: "デフォルトのリージョンが設定されていないため、呼び出し時に明示的な指定が必要です。",
            zh: "未设置默认区域，调用时需明确指定。",
        },
    ),
    (
        "note.source_profile_undefined",
        Message {
            en: "`source_profile = {{source}}` is not defined.",
            ja: "`source_profile = {{source}}` が定義されていません。",
            zh: "`source_profile = {{source}}` 未定义。",
        },
    ),
    (
        "note.no_source",
        Message {
            en: "Neither `source_profile` nor `credential_source` is set.",
            ja: "`source_profile` も `credential_source` も設定されていません。",
            zh: "`source_profile` 和 `credential_source` 均未设置。",
        },
    ),
    (
        "note.add_sso_or_configure",
        Message {
            en: "Add an SSO block or run `aws configure --profile {{name}}`.",
            ja: "SSO ブロックを追加するか、`aws configure --profile {{name}}` を実行してください。",
            zh: "添加 SSO 配置块，或运行 `aws configure --profile {{name}}`。",
        },
    ),
    // ---------------------------------------------------------- sign-in steps
    (
        "step.install_cli",
        Message {
            en: "Install AWS CLI v2 if `aws --version` does not report it.",
            ja: "`aws --version` で表示されない場合は AWS CLI v2 をインストールしてください。",
            zh: "如果 `aws --version` 未显示，请安装 AWS CLI v2。",
        },
    ),
    (
        "step.aws_login",
        Message {
            en: "Run `aws login --profile {{name}}`; it opens a browser to sign in.",
            ja: "`aws login --profile {{name}}` を実行すると、ブラウザが開いてサインインします。",
            zh: "运行 `aws login --profile {{name}}`；它会打开浏览器进行登录。",
        },
    ),
    (
        "step.refresh",
        Message {
            en: "Come back here and press Refresh.",
            ja: "ここに戻り、更新を押してください。",
            zh: "回到此处并点击刷新。",
        },
    ),
    (
        "step.configure_sso",
        Message {
            en: "Run `aws configure sso --profile {{name}}` to register the start URL.",
            ja: "開始 URL を登録するには `aws configure sso --profile {{name}}` を実行してください。",
            zh: "运行 `aws configure sso --profile {{name}}` 注册起始 URL。",
        },
    ),
    (
        "cmd.sso_login_session",
        Message {
            en: "Run `aws sso login --sso-session {{session}}` to sign in.",
            ja: "サインインするには `aws sso login --sso-session {{session}}` を実行してください。",
            zh: "运行 `aws sso login --sso-session {{session}}` 登录。",
        },
    ),
    (
        "cmd.sso_login_profile",
        Message {
            en: "Run `aws sso login --profile {{name}}` to sign in.",
            ja: "サインインするには `aws sso login --profile {{name}}` を実行してください。",
            zh: "运行 `aws sso login --profile {{name}}` 登录。",
        },
    ),
    (
        "step.source_profile_ok",
        Message {
            en: "Make sure `source_profile = {{source}}` points at a profile that exists and can authenticate itself.",
            ja: "`source_profile = {{source}}` が、存在し自分自身で認証できるプロファイルを指していることを確認してください。",
            zh: "确保 `source_profile = {{source}}` 指向存在且能自行认证的配置文件。",
        },
    ),
    (
        "step.set_source",
        Message {
            en: "Set `source_profile`, or `credential_source`, on this profile.",
            ja: "このプロファイルに `source_profile` または `credential_source` を設定してください。",
            zh: "在此配置文件上设置 `source_profile` 或 `credential_source`。",
        },
    ),
    (
        "step.fix_chain",
        Message {
            en: "Fix the chain in your config file, then press Refresh.",
            ja: "設定ファイルのチェーンを直してから、更新を押してください。",
            zh: "修复配置文件中的链，然后点击刷新。",
        },
    ),
    (
        "step.configure_keys",
        Message {
            en: "Run `aws configure --profile {{name}}` for access keys, or `aws configure sso --profile {{name}}` for SSO.",
            ja: "アクセスキーなら `aws configure --profile {{name}}`、SSO なら `aws configure sso --profile {{name}}` を実行してください。",
            zh: "访问密钥运行 `aws configure --profile {{name}}`，SSO 运行 `aws configure sso --profile {{name}}`。",
        },
    ),
    (
        "step.refresh_creds",
        Message {
            en: "Press Refresh once the profile has credentials.",
            ja: "プロファイルに資格情報ができたら更新を押してください。",
            zh: "配置文件拥有凭证后，点击刷新。",
        },
    ),
];

/// The template for `key` in `lang` with every `{{name}}` replaced from
/// `vars`.
pub fn t(lang: Lang, key: &str, vars: &[(&str, &str)]) -> String {
    let mut out = match MESSAGES.iter().find(|(k, _)| *k == key) {
        Some((_, message)) => match lang {
            Lang::En => message.en,
            Lang::Ja => message.ja,
            Lang::Zh => message.zh,
        },
        // Unreachable from the typed call sites in `profiles`; a visible key
        // beats a panic in a readiness banner.
        None => key,
    }
    .to_string();
    for (name, value) in vars {
        out = out.replace(&format!("{{{{{name}}}}}"), value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_tag_recognizes_shipped_languages_and_defaults_elsewhere() {
        assert_eq!(Lang::from_tag("ja"), Lang::Ja);
        assert_eq!(Lang::from_tag("ja-JP"), Lang::Ja);
        assert_eq!(Lang::from_tag("JA-jp"), Lang::Ja);
        assert_eq!(Lang::from_tag("zh"), Lang::Zh);
        assert_eq!(Lang::from_tag("zh-CN"), Lang::Zh);
        assert_eq!(Lang::from_tag("ZH-sg"), Lang::Zh);
        assert_eq!(Lang::from_tag("en-US"), Lang::En);
        assert_eq!(Lang::from_tag(""), Lang::En);
    }

    #[test]
    fn every_message_exists_in_every_language() {
        // A message whose `ja` or `zh` side was left as the English text
        // would still compile; this catches the ones nobody actually
        // translated.
        for (key, message) in MESSAGES {
            assert_ne!(
                message.en, message.ja,
                "{key} still has an untranslated Japanese side"
            );
            assert_ne!(
                message.en, message.zh,
                "{key} still has an untranslated Chinese side"
            );
        }
    }

    #[test]
    fn placeholders_survive_translation() {
        for (key, message) in MESSAGES {
            let en: Vec<String> = placeholders(message.en);
            let ja: Vec<String> = placeholders(message.ja);
            let zh: Vec<String> = placeholders(message.zh);
            assert_eq!(en, ja, "{key} placeholders differ between languages");
            assert_eq!(en, zh, "{key} placeholders differ between languages");
        }
    }

    fn placeholders(text: &str) -> Vec<String> {
        let mut found = Vec::new();
        let mut rest = text;
        while let Some(start) = rest.find("{{") {
            let Some(end) = rest[start..].find("}}") else {
                break;
            };
            found.push(rest[start + 2..start + end].to_string());
            rest = &rest[start + end + 2..];
        }
        found
    }

    #[test]
    fn fill_replaces_placeholders() {
        let out = t(
            Lang::Ja,
            "note.expired_at",
            &[("ts", "2026-12-01 19:00:00")],
        );
        assert_eq!(out, "2026-12-01 19:00:00 に期限切れです。");

        let out = t(
            Lang::Zh,
            "note.expired_at",
            &[("ts", "2026-12-01 19:00:00")],
        );
        assert_eq!(out, "已于 2026-12-01 19:00:00 过期。");
    }
}
