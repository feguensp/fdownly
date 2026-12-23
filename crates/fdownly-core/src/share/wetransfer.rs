//! WeTransfer links: `https://we.tl/t-<code>` and
//! `https://wetransfer.com/downloads/<transfer>/[<recipient>/]<hash>`.
//!
//! WeTransfer has no public API for this. FDownly does what the download
//! button on the transfer's page does: it opens the page for its cookies and
//! CSRF token, then asks the site for the transfer's address. A transfer of
//! several files comes as one ZIP file.

use super::{direct, rebase, Answer, SharedFile};
use crate::error::FDownlyError;
use reqwest::header;

pub(super) const NAME: &str = "WeTransfer";
const SITE: &str = "https://wetransfer.com";

fn error(message: &str) -> FDownlyError {
    FDownlyError::Share(NAME, message.into())
}

/// For a link that stopped leading to a transfer.
const GONE: &str = "the transfer does not exist any more. WeTransfer keeps files for a few days only: ask the sender for a new link";

/// What a transfer's page address identifies.
#[derive(Debug, PartialEq)]
struct Transfer {
    id: String,
    recipient: Option<String>,
    hash: String,
}

impl Transfer {
    /// From `/downloads/<transfer>/[<recipient>/]<hash>`.
    fn from_path(path: &str) -> Option<Self> {
        let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
        let valid = |s: &&str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric());
        if parts.first() != Some(&"downloads") || !parts[1..].iter().all(valid) {
            return None;
        }
        let owned = |s: &str| s.to_string();
        match parts[1..] {
            [id, hash] => Some(Self { id: owned(id), recipient: None, hash: owned(hash) }),
            [id, recipient, hash] => Some(Self { id: owned(id), recipient: Some(owned(recipient)), hash: owned(hash) }),
            _ => None,
        }
    }

    /// What the site's download button sends.
    fn request(&self) -> serde_json::Value {
        let mut body = serde_json::json!({ "intent": "entire_transfer", "security_hash": self.hash });
        if let Some(recipient) = &self.recipient {
            body["recipient_id"] = recipient.as_str().into();
        }
        body
    }
}

/// The page's CSRF token, from `<meta name="csrf-token" content="…">`.
fn csrf_token(page: &str) -> Option<&str> {
    let token = page.split_once(r#"name="csrf-token" content=""#)?.1.split('"').next()?;
    (!token.is_empty()).then_some(token)
}

/// `name=value` of every cookie the response sets, for one `Cookie` header.
fn cookies(headers: &header::HeaderMap) -> Option<String> {
    let pairs: Vec<&str> = headers
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok()?.split(';').next())
        .map(str::trim)
        .filter(|pair| pair.contains('='))
        .collect();
    (!pairs.is_empty()).then(|| pairs.join("; "))
}

/// Why the site gave no address, from its status and answer.
fn refusal(status: u16, answer: &str) -> FDownlyError {
    let answer = answer.to_ascii_lowercase();
    error(if status == 404 || answer.contains("expired") || answer.contains("not_found") {
        GONE
    } else if answer.contains("password") {
        "the transfer is protected by a password. Download it in a browser"
    } else {
        "it did not offer the file. Open the link in your browser and start the download there: FDownly's extension passes it to the app"
    })
}

/// A link to a transfer.
pub struct WeTransferLink {
    /// The link as given: a short link is followed each time.
    url: String,
}

impl WeTransferLink {
    /// `url` is on we.tl or wetransfer.com. `None` when it is another page of
    /// the site.
    pub(super) fn parse(url: &url::Url) -> Option<Result<Self, FDownlyError>> {
        let host = url.host_str()?.trim_start_matches("www.");
        let first = url.path_segments()?.next().unwrap_or("");
        let link = |url: &url::Url| {
            let mut url = url.clone();
            url.set_fragment(None);
            Self { url: url.into() }
        };
        match host {
            "we.tl" if !first.is_empty() && first.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_')) => {
                Some(Ok(link(url)))
            }
            "we.tl" => None,
            _ if first != "downloads" => None,
            _ if Transfer::from_path(url.path()).is_some() => Some(Ok(link(url))),
            _ => Some(Err(error("the link is not complete. Copy the whole link from the e-mail or message"))),
        }
    }

    /// Ask the site, or in tests the server at `base`, for the transfer.
    pub async fn fetch(&self, client: &reqwest::Client, base: Option<&str>) -> Result<SharedFile, FDownlyError> {
        // The transfer's page: a short link leads to it. It gives the cookies
        // and token that the request for the address needs.
        let response = client.get(rebase(&self.url, base)).timeout(super::TIMEOUT).send().await?;
        let status = response.status().as_u16();
        let transfer = Transfer::from_path(response.url().path());
        let cookie = cookies(response.headers());
        let page = response.text().await.unwrap_or_default();
        let transfer = match transfer {
            Some(transfer) if status != 404 && status != 410 => transfer,
            _ => return Err(error(GONE)),
        };

        let api = format!("{}/api/v4/transfers/{}/download", base.unwrap_or(SITE), transfer.id);
        let mut request = client
            .post(api)
            .header("x-requested-with", "XMLHttpRequest")
            .json(&transfer.request())
            .timeout(super::TIMEOUT);
        if let Some(token) = csrf_token(&page) {
            request = request.header("x-csrf-token", token);
        }
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        let response = request.send().await?;
        let status = response.status().as_u16();
        let answer = response.text().await.unwrap_or_default();
        let json: serde_json::Value = serde_json::from_str(&answer).unwrap_or_default();
        let Some(address) = json["direct_link"].as_str().filter(|a| a.starts_with("http")) else {
            return Err(refusal(status, &answer));
        };

        match direct(client, address).await? {
            Answer::File(file) => Ok(file),
            Answer::Page { status, .. } => Err(refusal(status, "")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::ShareLink;
    use super::*;

    #[test]
    fn links() {
        for url in [
            "https://we.tl/t-AbC123xyz",
            "https://wetransfer.com/downloads/0a1b2c/3d4e5f",
            "https://wetransfer.com/downloads/0a1b2c/99ff/3d4e5f?t_exp=1&t_lsid=x#top",
            "https://www.wetransfer.com/downloads/0a1b2c/3d4e5f",
        ] {
            assert!(matches!(ShareLink::parse(url), Some(Ok(ShareLink::WeTransfer(_)))), "{url}");
        }
        for url in [
            "https://wetransfer.com/",
            "https://wetransfer.com/pricing",
            "https://we.tl/",
            "https://download.wetransfer.com/eugv/abc/a.zip?token=1",
        ] {
            assert!(ShareLink::parse(url).is_none(), "{url}");
        }
        for url in ["https://wetransfer.com/downloads/0a1b2c", "https://wetransfer.com/downloads/a/b/c/d", "https://wetransfer.com/downloads/a/../b"] {
            let error = ShareLink::parse(url).unwrap().err().unwrap().to_string();
            assert!(error.starts_with("WeTransfer: the link is not complete"), "{url}: {error}");
        }
    }

    #[test]
    fn the_transfer_and_its_request() {
        let two = Transfer::from_path("/downloads/0a1b/3d4e").unwrap();
        assert_eq!(two, Transfer { id: "0a1b".into(), recipient: None, hash: "3d4e".into() });
        assert_eq!(two.request(), serde_json::json!({ "intent": "entire_transfer", "security_hash": "3d4e" }));

        let three = Transfer::from_path("/downloads/0a1b/99ff/3d4e/").unwrap();
        assert_eq!(three.recipient.as_deref(), Some("99ff"));
        assert_eq!(three.request()["recipient_id"], "99ff");

        for path in ["/downloads", "/downloads/a", "/en/downloads/a/b", "/downloads/a//b", "/downloads/a-b/c"] {
            assert_eq!(Transfer::from_path(path), None, "{path}");
        }
    }

    #[test]
    fn the_page_gives_its_token_and_cookies() {
        let page = r#"<head><meta name="csrf-param" content="authenticity_token" /><meta name="csrf-token" content="Tok+en/=="></head>"#;
        assert_eq!(csrf_token(page), Some("Tok+en/=="));
        assert_eq!(csrf_token(r#"<meta name="csrf-token" content="">"#), None);
        assert_eq!(csrf_token("<html></html>"), None);

        let mut headers = header::HeaderMap::new();
        headers.append(header::SET_COOKIE, "_wt_session=abc; path=/; HttpOnly".parse().unwrap());
        headers.append(header::SET_COOKIE, "wt_lang=en; Secure".parse().unwrap());
        headers.append(header::SET_COOKIE, "broken".parse().unwrap());
        assert_eq!(cookies(&headers).as_deref(), Some("_wt_session=abc; wt_lang=en"));
        assert_eq!(cookies(&header::HeaderMap::new()), None);
    }

    #[test]
    fn refusals_say_why() {
        let text = |status, answer| refusal(status, answer).to_string();
        assert!(text(404, "").contains("does not exist any more"));
        assert!(text(200, r#"{"message":"Transfer Expired"}"#).contains("does not exist any more"));
        assert!(text(403, r#"{"error":"password_required"}"#).contains("password"));
        assert!(text(422, "<html>Are you a robot?</html>").contains("extension"));
    }
}
