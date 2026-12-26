//! Where the checkout left its mainline, as `readerMainline` reads it.

// compass: variance-authority.reach

use serde_json::Value;

/// What git answers in one line, or none where it refuses or says nothing.
pub(super) fn said(root: &str, args: &[&str]) -> Option<String> {
    let out = String::from_utf8(crate::git::plainly(root, args, None).ok()?).ok()?;
    let out = out.trim();
    (!out.is_empty()).then(|| out.to_owned())
}

/// The remote, and the mainlines this checkout is read against.
fn mainlines(root: &str, config: Option<&Value>) -> Option<(String, Vec<String>)> {
    let share = config.and_then(|config| config.get("share"));
    let remote = match share.and_then(|share| share.get("remote")) {
        None => "origin",
        Some(remote) => remote.as_str()?,
    };
    let mut names: Vec<String> = match share.and_then(|share| share.get("mainlines")) {
        Some(names) => names
            .as_array()?
            .iter()
            .map(|name| name.as_str().map(str::to_owned))
            .collect::<Option<_>>()?,
        None => {
            let prefix = format!("refs/remotes/{remote}/");
            let head = said(root, &["symbolic-ref", "--quiet", &format!("{prefix}HEAD")])
                .and_then(|head| head.strip_prefix(&prefix).map(str::to_owned));
            head.or_else(default_branch).into_iter().collect()
        }
    };
    if let Ok(base) = std::env::var("GITHUB_BASE_REF") {
        if names.contains(&base) {
            names = vec![base];
        }
    }
    Some((remote.to_owned(), names))
}

/// The nearest merge base with a mainline, or none where no remote names one.
pub(super) fn fork(root: &str, config: Option<&Value>) -> Option<String> {
    let (remote, names) = mainlines(root, config)?;
    let mut best: Option<(String, Option<u64>)> = None;
    for name in &names {
        let mainline = format!("refs/remotes/{remote}/{name}");
        let Some(base) = said(root, &["merge-base", "HEAD", &mainline]) else {
            continue;
        };
        let since: Option<u64> =
            said(root, &["rev-list", "--count", "HEAD", &format!("^{base}"), "--"])
                .and_then(|count| count.parse().ok());
        let nearer = match &best {
            None => true,
            Some((_, held)) => since.is_some_and(|since| held.is_none_or(|held| since < held)),
        };
        if nearer {
            best = Some((base, since));
        }
    }
    best.map(|(base, _)| base)
}

/// Whether the checkout stands on a line of its own: a branch that is no
/// mainline. A detached head and a fork's pull request name none.
pub(super) fn own_line(root: &str, config: Option<&Value>) -> bool {
    let var = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
    let actions = var("GITHUB_ACTIONS").as_deref() == Some("true");
    if actions && matches!(var("GITHUB_EVENT_NAME").as_deref(), Some("pull_request" | "pull_request_target")) {
        let repo = |side: &str| event()?.pointer(&format!("/pull_request/{side}/repo/full_name")).cloned();
        if repo("head").is_some_and(|head| Some(head) != repo("base")) {
            return false;
        }
    }
    let named = var("GITHUB_HEAD_REF")
        .or_else(|| if actions && var("GITHUB_REF_TYPE").as_deref() == Some("branch") { var("GITHUB_REF_NAME") } else { None })
        .or_else(|| said(root, &["symbolic-ref", "--quiet", "--short", "HEAD"]));
    named.is_some_and(|name| mainlines(root, config).is_some_and(|(_, names)| !names.contains(&name)))
}

fn event() -> Option<Value> {
    serde_json::from_slice(&std::fs::read(std::env::var_os("GITHUB_EVENT_PATH")?).ok()?).ok()
}

fn default_branch() -> Option<String> {
    event()?
        .pointer("/repository/default_branch")?
        .as_str()
        .filter(|name| !name.is_empty())
        .map(str::to_owned)
}
