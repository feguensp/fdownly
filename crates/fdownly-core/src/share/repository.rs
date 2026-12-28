//! Public file previews. Repository trees and release listings belong to folders.rs.
use super::{direct, rebase, Answer, SharedFile};
use crate::error::FDownlyError;
use url::Url;

pub struct FileLink {
    url: Url,
    pub(super) site: &'static str,
}

impl FileLink {
    pub(super) fn parse(mut url: Url) -> Option<Self> {
        if url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
            return None;
        }
        let github = url.host_str()?.trim_start_matches("www.") == "github.com";
        let mut parts: Vec<_> = url.path_segments()?.collect();
        let marker = if !github && matches!(parts.first(), Some(&"datasets" | &"spaces")) {
            3
        } else {
            2
        };
        if parts.get(marker) != Some(&"blob") || parts.len() < marker + 3 || parts.contains(&"") {
            return None;
        }
        let (site, host, endpoint) = if github {
            ("GitHub", "github.com", "raw")
        } else {
            ("Hugging Face", "huggingface.co", "resolve")
        };
        parts[marker] = endpoint;
        let path = parts.join("/");
        url.set_scheme("https").ok()?;
        url.set_host(Some(host)).ok()?;
        url.set_path(&path);
        url.set_query(None);
        url.set_fragment(None);
        Some(Self { url, site })
    }

    pub async fn fetch(
        &self,
        client: &reqwest::Client,
        base: Option<&str>,
    ) -> Result<SharedFile, FDownlyError> {
        match direct(client, &rebase(self.url.as_str(), base)).await? {
            Answer::File(file) => Ok(file),
            Answer::Page { .. } => Err(FDownlyError::Share(
                self.site,
                "open the file in your browser and check that it is public".into(),
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::ShareLink;
    #[test]
    fn previews_only() {
        for (input, expected) in [
            (
                "https://github.com/a/b/blob/main/src/a%20b.rs#L5",
                "https://github.com/a/b/raw/main/src/a%20b.rs",
            ),
            (
                "https://hf.co/a/b/blob/main/model.bin",
                "https://huggingface.co/a/b/resolve/main/model.bin",
            ),
            (
                "https://huggingface.co/datasets/a/b/blob/v1/data.csv",
                "https://huggingface.co/datasets/a/b/resolve/v1/data.csv",
            ),
        ] {
            let Some(Ok(ShareLink::Repository(link))) = ShareLink::parse(input) else {
                panic!("{input}")
            };
            assert_eq!(link.url.as_str(), expected);
            assert!(ShareLink::parse(expected).is_none());
        }
        for url in [
            "https://github.com/a/b/releases",
            "https://huggingface.co/a/b/tree/main",
            "https://github.com/a/b/blob/main",
        ] {
            assert!(ShareLink::parse(url).is_none());
        }
    }
}
