//! The remote branches whose unmerged commits touch a scope, for `view --concurrent`.
//!
//! It asks by the scope rather than reading every branch. Two walks over the
//! commits the mainline does not hold, both from the recent tips of the
//! mainline's remote, answer which tips reach a commit that changes the scope:
//! one lists the commits with their parents, the other those that change a
//! path of the scope. A tip that reaches one is a branch touching the scope,
//! whose files the caller reads as it reads any change, from where it left the
//! mainline. A branch whose tip is older than the window is not concurrent work
//! and its commits are never walked: at scale those are years of stale branches.

// compass: variance-authority.reach

use std::collections::{BTreeSet, HashSet};

use napi_derive::napi;

use crate::git::answer;

/// One remote branch that touches the scope: its ref, such as `refs/remotes/origin/fix`, and the commit at its tip.
#[napi(object)]
pub struct BranchTouching {
    pub branch: String,
    pub head: String,
}

/// The branches that touch the scope, and how many were left out because their tip is older than the window.
#[napi(object)]
pub struct BranchesTouching {
    pub branches: Vec<BranchTouching>,
    pub stale: u32,
}

/// As many bytes of paths as go on git's command line; Windows refuses one past 32,767 characters.
const SCOPE_NAMED: usize = 16_000;

/// The branches of `remote` in the clone at `root`, `mainline` apart, whose tip
/// was committed at or after `since` (seconds since the epoch) and reaches a
/// commit `mainline` does not hold that changes a path of `scope`, each file or
/// directory a literal path from the top level. `mainline` is the full ref of
/// the mainline branch, as `refs/remotes/origin/main`.
/// bound: the recent tips of one remote, and the commits they hold that the mainline does not
#[napi]
pub fn branches_touching(root: String, remote: String, mainline: String, since: i64, scope: Vec<String>) -> napi::Result<BranchesTouching> {
    touching(&root, &remote, &mainline, since, &scope).map_err(napi::Error::from_reason)
}

fn touching(root: &str, remote: &str, mainline: &str, since: i64, scope: &[String]) -> Result<BranchesTouching, String> {
    let listed = answer(root, &["for-each-ref", "--format=%(objectname) %(committerdate:unix) %(symref) %(refname)", &format!("refs/remotes/{remote}/")], None)?;
    let (recent, stale) = recent_tips(&String::from_utf8_lossy(&listed), mainline, since);
    if recent.is_empty() || scope.is_empty() {
        return Ok(BranchesTouching { branches: Vec::new(), stale });
    }
    let mut asked: Vec<u8> = recent.iter().flat_map(|(_, tip)| format!("{tip}\n").into_bytes()).collect();
    // `^<ref>` rather than `--not`, which `--stdin` reads only from git 2.42.
    asked.extend(format!("^{mainline}\n").into_bytes());
    let graph = answer(root, &["rev-list", "--topo-order", "--parents", "--stdin"], Some(asked.clone()))?;
    let paths = fitted(scope);
    let mut args = vec!["--literal-pathspecs", "rev-list", "--stdin", "--no-merges", "--full-history", "--"];
    args.extend(paths.iter().map(String::as_str));
    let changing = answer(root, &args, Some(asked))?;
    let changing: HashSet<&str> = std::str::from_utf8(&changing).map_err(|error| error.to_string())?.lines().collect();
    let reaching = reaching(std::str::from_utf8(&graph).map_err(|error| error.to_string())?, &changing);
    let branches = recent.into_iter().filter(|(_, tip)| reaching.contains(tip.as_str())).map(|(branch, head)| BranchTouching { branch, head }).collect();
    Ok(BranchesTouching { branches, stale })
}

/// The commits of `graph`, a `rev-list --topo-order --parents` listing, that
/// are or reach through their parents one of `changing`. Topological order
/// lists a commit before its parents, so read from the end each parent is
/// settled before its children: one pass, however long the chains.
fn reaching<'a>(graph: &'a str, changing: &HashSet<&str>) -> HashSet<&'a str> {
    let mut reaches: HashSet<&str> = HashSet::new();
    for line in graph.lines().rev() {
        let mut commits = line.split(' ');
        let Some(commit) = commits.next() else { continue };
        if changing.contains(commit) || commits.any(|parent| reaches.contains(parent)) {
            reaches.insert(commit);
        }
    }
    reaches
}

/// The refs of `listed` whose tip is at or after `since`, each with its tip, the mainline and symbolic refs apart, and how many are older.
fn recent_tips(listed: &str, mainline: &str, since: i64) -> (Vec<(String, String)>, u32) {
    let mut recent = Vec::new();
    let mut stale = 0;
    for line in listed.lines() {
        let mut parts = line.splitn(4, ' ');
        let (Some(tip), Some(date), Some(symref), Some(name)) = (parts.next(), parts.next(), parts.next(), parts.next()) else { continue };
        if !symref.is_empty() || name == mainline {
            continue;
        }
        if date.parse::<i64>().is_ok_and(|date| date >= since) {
            recent.push((name.to_owned(), tip.to_owned()));
        } else {
            stale += 1;
        }
    }
    (recent, stale)
}

/// `scope` on one command line: past the limit, each path is replaced by its folder until they fit, which reads more and never less.
fn fitted(scope: &[String]) -> Vec<String> {
    let mut paths: BTreeSet<String> = scope.iter().cloned().collect();
    while paths.iter().map(|path| path.len() + 1).sum::<usize>() > SCOPE_NAMED {
        let folders: BTreeSet<String> = paths.iter().map(|path| path.rsplit_once('/').map_or(String::new(), |(folder, _)| folder.to_owned())).collect();
        if folders.contains("") {
            return vec![".".to_owned()];
        }
        paths = folders;
    }
    paths.into_iter().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tip_older_than_the_window_the_mainline_and_a_symbolic_ref_are_not_walked() {
        let listed = "a 200 refs/remotes/origin/HEAD refs/remotes/origin/HEAD\nb 200  refs/remotes/origin/main\nc 50  refs/remotes/origin/old\nd 150  refs/remotes/origin/new\n";
        assert_eq!(recent_tips(listed, "refs/remotes/origin/main", 100), (vec![("refs/remotes/origin/new".to_owned(), "d".to_owned())], 1));
    }

    #[test]
    fn a_branch_cut_from_another_reaches_the_commits_of_that_one() {
        // b sits on a, which changes the scope; c changes nothing of it and holds nothing that does.
        let graph = "b a\na m\nc m\n";
        let changing: HashSet<&str> = ["a"].into_iter().collect();
        let reaches = reaching(graph, &changing);
        assert!(reaches.contains("a") && reaches.contains("b"));
        assert!(!reaches.contains("c"));
    }

    #[test]
    fn a_scope_too_long_for_a_command_line_is_read_by_its_folders() {
        let scope: Vec<String> = (0..2000).map(|at| format!("packages/core/src/file-{at:04}.ts")).collect();
        assert_eq!(fitted(&scope), vec!["packages/core/src".to_owned()]);
    }
}
