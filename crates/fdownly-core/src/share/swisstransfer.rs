//! SwissTransfer links: `https://www.swisstransfer.com/d/<link>`, and
//! `…/d/<link>#file=<id>` for one file of a transfer (FDownly's own form, made
//! when files are chosen; the part after `#` is never sent).
//!
//! The site's API (the one its apps use) lists the transfer's files and gives
//! a signed address for each. It has no address for the whole transfer: a
//! transfer of several files is chosen from in New Download.

use super::{direct, Answer, SharedFile};
use crate::error::FDownlyError;
use serde::Deserialize;

pub(super) const NAME: &str = "SwissTransfer";
const API: &str = "https://swisstransfer.infomaniak.com/api/1";
const SITE: &str = "https://www.swisstransfer.com";

fn error(message: impl Into<String>) -> FDownlyError {
    FDownlyError::Share(NAME, message.into())
}

/// Ids are UUIDs: letters, digits and dashes.
pub(crate) fn valid_id(id: &str) -> bool {
    (8..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

#[derive(Debug, Deserialize)]
pub(crate) struct TransferFile {
    pub id: String,
    /// The name, after the folders it is in, with "/" between them.
    pub path: String,
    pub size: Option<u64>,
    #[serde(default)]
    pub mime_type: Option<String>,
}

impl TransferFile {
    fn name(&self) -> Option<String> {
        crate::filename::sanitize_filename(self.path.rsplit('/').next().unwrap_or(&self.path))
    }
}

#[derive(Debug, Deserialize)]
pub(crate) struct Transfer {
    #[serde(default)]
    pub title: Option<String>,
    pub files: Vec<TransferFile>,
}

/// The address of a transfer's page with one of its files.
pub(crate) fn file_link(link: &str, file: &str) -> String {
    format!("{SITE}/d/{link}#file={file}")
}

/// `data` of an answer, or why there is none.
fn data(status: u16, answer: &str) -> Result<serde_json::Value, FDownlyError> {
    let json: serde_json::Value = serde_json::from_str(answer).unwrap_or_default();
    if json["result"] == "success" && !json["data"].is_null() {
        return Ok(json["data"].clone());
    }
    Err(refusal(status, json["error"]["code"].as_str().unwrap_or("")))
}

/// What a refusal means, from its code (the site's apps go by it) or status.
fn refusal(status: u16, code: &str) -> FDownlyError {
    error(match code {
        "object_not_found" | "transfer_expired" => {
            "the transfer does not exist any more. SwissTransfer keeps files for a limited time: ask the sender for a new link"
        }
        "transfer_cancelled" => "the sender deleted the transfer",
        "access_denied" | "invalid_password" => "the transfer is protected by a password. Download it in a browser",
        "download_limit_reached" => "the transfer was downloaded as many times as its sender allowed",
        "transfer_scan_virus_pending" => "it is still checking the files for viruses. Try again in a few minutes",
        "transfer_virus_detected" => "it found a virus in the transfer and does not give its files",
        _ if status == 404 || status == 410 => "the transfer does not exist any more. Ask the sender for a new link",
        _ => "it did not offer the file. Open the link in your browser and start the download there: FDownly's extension passes it to the app",
    })
}

/// The transfer behind `link`, from the site's API or, in tests, the server
/// at `base`.
pub(crate) async fn transfer(client: &reqwest::Client, link: &str, base: Option<&str>) -> Result<Transfer, FDownlyError> {
    let api = base.map_or(API.to_string(), |b| format!("{b}/api/1"));
    let response = client.get(format!("{api}/links/{link}?with=transfer")).timeout(super::TIMEOUT).send().await?;
    let status = response.status().as_u16();
    let data = data(status, &response.text().await.unwrap_or_default())?;
    serde_json::from_value(data["transfer"].clone()).map_err(|_| refusal(status, ""))
}

/// A link to a transfer, or to one file of it.
pub struct SwissTransferLink {
    link: String,
    file: Option<String>,
}

impl SwissTransferLink {
    /// `url` is on swisstransfer.com. `None` when it is another page.
    pub(super) fn parse(url: &url::Url) -> Option<Result<Self, FDownlyError>> {
        let mut path = url.path_segments()?.filter(|s| !s.is_empty());
        let (Some("d"), Some(link)) = (path.next(), path.next()) else { return None };
        if !valid_id(link) {
            return Some(Err(error("the link is not complete. Copy the whole link from the e-mail or message")));
        }
        let file = url.fragment().and_then(|f| f.strip_prefix("file=")).filter(|f| valid_id(f));
        Some(Ok(Self { link: link.into(), file: file.map(str::to_string) }))
    }

    pub async fn fetch(&self, client: &reqwest::Client, base: Option<&str>) -> Result<SharedFile, FDownlyError> {
        let transfer = transfer(client, &self.link, base).await?;
        let file = match (&self.file, transfer.files.as_slice()) {
            (Some(id), files) => files.iter().find(|f| &f.id == id).ok_or_else(|| error("the sender removed this file from the transfer"))?,
            (None, [only]) => only,
            (None, []) => return Err(refusal(404, "")),
            (None, files) => {
                return Err(error(format!(
                    "the transfer has {} files and no address for all of them. Paste its link in New Download to choose them",
                    files.len()
                )))
            }
        };

        let api = base.map_or(API.to_string(), |b| format!("{b}/api/1"));
        let response = client.get(format!("{api}/links/{}/files/{}", self.link, file.id)).timeout(super::TIMEOUT).send().await?;
        let status = response.status().as_u16();
        let data = data(status, &response.text().await.unwrap_or_default())?;
        let Some(address) = data["url"].as_str().filter(|a| a.starts_with("http")) else {
            return Err(refusal(status, ""));
        };
        match direct(client, address).await? {
            // The API knows the name; a signed address often does not.
            Answer::File(found) => Ok(SharedFile {
                name: file.name().or(found.name),
                size: found.size.or(file.size),
                content_type: file.mime_type.clone().or(found.content_type),
                ..found
            }),
            Answer::Page { status, .. } => Err(refusal(status, "")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::ShareLink;
    use super::*;

    const LINK: &str = "1b2c3d4e-0000-4a5b-8c9d-0123456789ab";

    fn parsed(url: &str) -> SwissTransferLink {
        match ShareLink::parse(url) {
            Some(Ok(ShareLink::SwissTransfer(link))) => link,
            _ => panic!("{url}"),
        }
    }

    #[test]
    fn links() {
        let link = parsed(&format!("https://www.swisstransfer.com/d/{LINK}"));
        assert_eq!((link.link.as_str(), link.file), (LINK, None));
        let link = parsed(&format!("https://swisstransfer.com/d/{LINK}/#file=f1e2d3c4-0000"));
        assert_eq!(link.file.as_deref(), Some("f1e2d3c4-0000"));
        // Another fragment is not a file.
        assert_eq!(parsed(&format!("https://www.swisstransfer.com/d/{LINK}#top")).file, None);
        assert_eq!(file_link(LINK, "f1"), format!("https://www.swisstransfer.com/d/{LINK}#file=f1"));

        for url in ["https://www.swisstransfer.com/", "https://www.swisstransfer.com/en-gb/faq", "https://dl-abc.swisstransfer.com/api/download/a/b"] {
            assert!(ShareLink::parse(url).is_none(), "{url}");
        }
        let error = ShareLink::parse("https://www.swisstransfer.com/d/abc").unwrap().err().unwrap().to_string();
        assert!(error.starts_with("SwissTransfer: the link is not complete"), "{error}");
    }

    #[test]
    fn answers_and_refusals() {
        let ok = r#"{"result":"success","data":{"url":"https://x"}}"#;
        assert_eq!(data(200, ok).unwrap()["url"], "https://x");
        let refused = |status, code: &str| {
            let answer = format!(r#"{{"result":"error","error":{{"code":"{code}","description":"x"}}}}"#);
            data(status, &answer).unwrap_err().to_string()
        };
        assert!(refused(404, "transfer_expired").contains("does not exist any more"));
        assert!(refused(404, "object_not_found").contains("does not exist any more"));
        assert!(refused(401, "access_denied").contains("password"));
        assert!(refused(429, "download_limit_reached").contains("as many times"));
        assert!(refused(404, "transfer_scan_virus_pending").contains("checking the files"));
        assert!(refused(404, "transfer_virus_detected").contains("virus"));
        assert!(refused(409, "transfer_cancelled").contains("deleted"));
        assert!(refused(404, "something_new").contains("does not exist any more"));
        assert!(data(500, "<html>").unwrap_err().to_string().contains("extension"));
    }

    #[test]
    fn a_file_is_named_after_its_path() {
        let file = TransferFile { id: "f".into(), path: "photos/2026/a b.jpg".into(), size: Some(1), mime_type: None };
        assert_eq!(file.name().as_deref(), Some("a b.jpg"));
        let transfer: Transfer = serde_json::from_str(r#"{"title":null,"files":[{"id":"f","path":"a.txt","size":3}]}"#).unwrap();
        assert_eq!((transfer.files[0].size, transfer.files[0].mime_type.as_deref()), (Some(3), None));
    }
}
