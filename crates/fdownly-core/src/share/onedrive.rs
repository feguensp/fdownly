//! Public OneDrive file shares. Keep the original share in the database.
use super::{direct, rebase, Answer, SharedFile};
use crate::error::FDownlyError;
use url::Url;

pub struct OneDriveLink(Url);

impl OneDriveLink {
    pub(super) fn parse(mut url: Url) -> Option<Result<Self, FDownlyError>> {
        if url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
            return None;
        }
        let short = url.host_str()?.trim_start_matches("www.") == "1drv.ms";
        let path = url.path().trim_matches('/');
        if short && (path.starts_with("f/") || path.starts_with(":f:/")) {
            return Some(Err(FDownlyError::Share(
                "OneDrive",
                "choose a public file inside the folder".into(),
            )));
        }
        let resource = url
            .query_pairs()
            .find(|(k, v)| k.eq_ignore_ascii_case("resid") && !v.is_empty());
        let legacy =
            !short && matches!(path, "" | "embed" | "view.aspx" | "redir") && resource.is_some();
        if !legacy
            && !(short && path.contains('/')
                || !short && path.starts_with(':') && path.contains('/'))
        {
            return None;
        }
        let params: Vec<_> = url
            .query_pairs()
            .filter(|(k, _)| !k.eq_ignore_ascii_case("download"))
            .map(|(k, v)| (k.into_owned(), v.into_owned()))
            .collect();
        url.set_scheme("https").ok()?;
        url.set_fragment(None);
        url.query_pairs_mut().clear().extend_pairs(params);
        if legacy {
            url.set_path("/download");
        } else {
            url.query_pairs_mut().append_pair("download", "1");
        }
        Some(Ok(Self(url)))
    }

    pub async fn fetch(
        &self,
        client: &reqwest::Client,
        base: Option<&str>,
    ) -> Result<SharedFile, FDownlyError> {
        match direct(client, &rebase(self.0.as_str(), base)).await? {
            Answer::File(file)
                if !file
                    .content_type
                    .as_deref()
                    .unwrap_or_default()
                    .starts_with("text/html") =>
            {
                Ok(file)
            }
            _ => Err(FDownlyError::Share(
                "OneDrive",
                "no public file was returned. Open the link in your browser and download it there"
                    .into(),
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::ShareLink;

    #[test]
    fn public_files_only() {
        for (input, expected) in [
            (
                "https://1drv.ms/u/s!abc?e=x&download=0#part",
                "https://1drv.ms/u/s!abc?e=x&download=1",
            ),
            (
                "https://onedrive.live.com/embed?resid=A%211&authkey=x",
                "https://onedrive.live.com/download?resid=A%211&authkey=x",
            ),
            (
                "https://1drv.ms/:b:/s/example",
                "https://1drv.ms/:b:/s/example?download=1",
            ),
        ] {
            let Some(Ok(ShareLink::OneDrive(link))) = ShareLink::parse(input) else {
                panic!("{input}")
            };
            assert_eq!(link.0.as_str(), expected);
        }
        assert!(matches!(
            ShareLink::parse("https://1drv.ms/f/s!abc"),
            Some(Err(_))
        ));
        assert!(ShareLink::parse("https://onedrive.live.com/download?resid=x").is_none());
        assert!(ShareLink::parse("https://1drv.ms.example.org/u/abc").is_none());
    }
}
