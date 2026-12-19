//! The remote branches whose unmerged commits touch a scope, for `view --concurrent`.
//!
//! It asks by the scope rather than reading every branch: one walk over the
//! commits no mainline holds, limited to the scope's paths, answers which
//! branches touch it and with which files. A branch whose tip is older than the
//! window is not concurrent work, and its commits are never walked: at scale
//! those are years of stale branches.

// compass: variance-authority.reach

use std::collections::{BTreeMap, BTreeSet};

use napi_derive::napi;

use crate::git::answer;

/// One remote branch that touches the scope, and the files of the scope its unmerged commits change.
#[napi(object)]
pub struct BranchTouching {
    /// The ref as git names it, such as `refs/remotes/origin/fix`.
    pub branch: String,
    pub files: Vec<String>,
}

/// The branches that touch the scope, and how many were left out because their tip is older than the window.
#[napi(object)]
pub struct BranchesTouching {
    pub branches: Vec<BranchTouching>,
    pub stale: u32,
}

/// As many bytes of paths as go on git's command line; Windows refuses one past 32,767 characters.
const SCOPE_NAMED: usize = 16_000;

/// The remote branches of the clone at `root` whose tip was committed at or after
/// `since` (seconds since the epoch) and whose commits that `mainline` does not hold
/// change a path of `scope`, each file or directory a literal path from the top level.
/// bound: the branches that touch the scope, each with the files of the scope it changes
#[napi]
pub fn branches_touching(root: String, mainline: String, since: i64, scope: Vec<String>) -> napi::Result<BranchesTouching> {
    touching(&root, &mainline, since, &scope).map_err(napi::Error::from_reason)
}

fn touching(root: &str, mainline: &str, since: i64, scope: &[String]) -> Result<BranchesTouching, String> {
    let mainline = full_ref(root, mainline)?;
    let listed = answer(root, &["for-each-ref", "--format=%(objectname) %(committerdate:unix) %(symref) %(refname)", "refs/remotes"], None)?;
    let (recent, stale) = recent_tips(&String::from_utf8_lossy(&listed), &mainline, since);
    if recent.is_empty() || scope.is_empty() {
        return Ok(BranchesTouching { branches: Vec::new(), stale });
    }
    let mut asked: Vec<u8> = recent.iter().flat_map(|tip| format!("{tip}\n").into_bytes()).collect();
    asked.extend(format!("--not\n{mainline}\n").into_bytes());
    let paths = fitted(scope);
    let mut args = vec!["--literal-pathspecs", "-c", "core.quotePath=false", "log", "--stdin", "--source", "--no-merges", "--no-renames", "--name-only", "-z", "--format=%x01%S", "--"];
    args.extend(paths.iter().map(String::as_str));
    let walked = answer(root, &args, Some(asked))?;
    Ok(BranchesTouching { branches: by_branch(&walked), stale })
}

/// `mainline` as the full ref git reads it, so a branch is told apart from it by name.
fn full_ref(root: &str, mainline: &str) -> Result<String, String> {
    let said = answer(root, &["rev-parse", "--symbolic-full-name", mainline], None)?;
    let full = String::from_utf8_lossy(&said).trim().to_owned();
    let full = if full.is_empty() { mainline.to_owned() } else { full };
    // `refs/remotes/origin/HEAD` names the branch it points at, which is then no concurrent work.
    let pointed = answer(root, &["symbolic-ref", "--quiet", &full], None).map(|said| String::from_utf8_lossy(&said).trim().to_owned()).unwrap_or_default();
    Ok(if pointed.is_empty() { full } else { pointed })
}

/// The refs of `listed` whose tip is at or after `since`, the mainline and symbolic refs apart, and how many are older.
fn recent_tips(listed: &str, mainline: &str, since: i64) -> (Vec<String>, u32) {
    let mut recent = Vec::new();
    let mut stale = 0;
    for line in listed.lines() {
        let mut parts = line.splitn(4, ' ');
        let (Some(_), Some(date), Some(symref), Some(name)) = (parts.next(), parts.next(), parts.next(), parts.next()) else { continue };
        if !symref.is_empty() || name == mainline {
            continue;
        }
        if date.parse::<i64>().is_ok_and(|date| date >= since) {
            recent.push(name.to_owned());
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

/// The files each branch's commits change, from a `log --source --name-only -z --format=%x01%S`.
fn by_branch(walked: &[u8]) -> Vec<BranchTouching> {
    let mut files: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for record in walked.split(|byte| *byte == 1).filter(|record| !record.is_empty()) {
        let mut fields = record.split(|byte| *byte == 0);
        let Some(branch) = fields.next() else { continue };
        let held = files.entry(String::from_utf8_lossy(branch).into_owned()).or_default();
        for name in fields {
            let name = name.strip_prefix(b"\n").unwrap_or(name);
            if !name.is_empty() {
                held.insert(String::from_utf8_lossy(name).into_owned());
            }
        }
    }
    files.into_iter().filter(|(_, held)| !held.is_empty()).map(|(branch, held)| BranchTouching { branch, files: held.into_iter().collect() }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tip_older_than_the_window_the_mainline_and_a_symbolic_ref_are_not_walked() {
        let listed = "a 200 refs/remotes/origin/HEAD refs/remotes/origin/HEAD\nb 200  refs/remotes/origin/main\nc 50  refs/remotes/origin/old\nd 150  refs/remotes/origin/new\n";
        assert_eq!(recent_tips(listed, "refs/remotes/origin/main", 100), (vec!["refs/remotes/origin/new".to_owned()], 1));
    }

    #[test]
    fn files_are_gathered_per_branch_and_a_commit_outside_the_scope_names_none() {
        let walked = b"\x01refs/remotes/origin/a\0\na/x.ts\0a/y.ts\0\x01refs/remotes/origin/a\0\na/x.ts\0\x01refs/remotes/origin/b\0";
        let read = by_branch(walked);
        assert_eq!(read.len(), 1);
        assert_eq!((read[0].branch.as_str(), read[0].files.clone()), ("refs/remotes/origin/a", vec!["a/x.ts".to_owned(), "a/y.ts".to_owned()]));
    }

    #[test]
    fn a_scope_too_long_for_a_command_line_is_read_by_its_folders() {
        let scope: Vec<String> = (0..2000).map(|at| format!("packages/core/src/file-{at:04}.ts")).collect();
        assert_eq!(fitted(&scope), vec!["packages/core/src".to_owned()]);
    }
}
