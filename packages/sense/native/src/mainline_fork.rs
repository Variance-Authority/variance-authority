//! Where the checkout left the line it merges into: the base branch of its pull
//! request, a mainline or not, else its nearest mainline.

// compass: variance-authority.reach

use serde_json::Value;

/// What git answers in one line, or none where it refuses or says nothing.
pub(super) fn said(root: &str, args: &[&str]) -> Option<String> {
    let out = String::from_utf8(crate::git::plainly(root, args, None).ok()?).ok()?;
    let out = out.trim();
    (!out.is_empty()).then(|| out.to_owned())
}

/// The commit two others share, or none where git finds none.
pub(super) fn shared(root: &str, one: &str, other: &str) -> Option<String> {
    said(root, &["merge-base", "--end-of-options", one, other])
}

/// The commit checked out.
pub(super) fn head(root: &str) -> Option<String> {
    said(root, &["rev-parse", "HEAD"])
}

/// An environment variable, or none where it is empty.
fn var(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.is_empty())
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
    if let Some(base) = base_ref().filter(|base| names.contains(base)) {
        names = vec![base];
    }
    Some((remote.to_owned(), names))
}

/// The branch this pull request merges into, or none outside one.
fn base_ref() -> Option<String> {
    var("GITHUB_BASE_REF")
}

/// Where a checkout's own change begins.
pub(super) struct Fork {
    pub(super) commit: String,
    /// The base branch the commit is shared with, or none where it is a mainline.
    pub(super) onto: Option<String>,
}

/// The base branch that is no mainline, as in a stack of pull requests, and
/// the commit this checkout shares with it, or none where git finds none.
fn stacked(root: &str, remote: &str, names: &[String]) -> Option<(String, Option<String>)> {
    let base = base_ref().filter(|base| !names.contains(base))?;
    let commit = shared(root, "HEAD", &format!("refs/remotes/{remote}/{base}"));
    Some((base, commit))
}

/// Where this checkout's change begins, and what a selection says where that is not the base branch it merges into.
pub(super) struct Forked {
    pub(super) fork: Option<Fork>,
    pub(super) missed: Option<String>,
}

/// The commit shared with the base branch, else the nearest merge base with a
/// mainline, or none where no remote names one.
pub(super) fn fork(root: &str, config: Option<&Value>) -> Forked {
    let Some((remote, names)) = mainlines(root, config) else {
        return Forked { fork: None, missed: None };
    };
    let missed = match stacked(root, &remote, &names) {
        Some((base, Some(commit))) => return Forked { fork: Some(Fork { commit, onto: Some(base) }), missed: None },
        Some((base, None)) => Some(format!(
            "git finds no commit this checkout shares with {remote}/{base}, the branch this pull request merges into, so what that branch \
             changed is read as this checkout's own change, and the tests it reaches run too. Fetch that branch and its history: \
             `git fetch {remote} {base}`, or `fetch-depth: 0` in `actions/checkout`"
        )),
        None => None,
    };
    let mut best: Option<(String, Option<u64>)> = None;
    for name in &names {
        let mainline = format!("refs/remotes/{remote}/{name}");
        let Some(base) = shared(root, "HEAD", &mainline) else {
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
    Forked { fork: best.map(|(commit, _)| Fork { commit, onto: None }), missed }
}

/// Whether the checkout stands on a line of its own: a branch that is no
/// mainline. A detached head and a fork's pull request name none.
pub(super) fn own_line(root: &str, config: Option<&Value>) -> bool {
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
