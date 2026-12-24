//! How a change's lines are asked of git, which owns the hunk arithmetic every
//! reading of a change here takes: the options a patch is read with, and the
//! diffs of what no commit holds, texts in memory and files git does not track.

// compass: variance-authority.reach

use napi_derive::napi;
use rayon::prelude::*;

/// Git's options for a plain patch of changed lines alone, renames read as a
/// removal and an addition; the package asks for them through `patch_options`.
/// The algorithm and the indent heuristic, which say where a hunk starts, are
/// stated because `diff-index` and `diff-tree` follow a file's diff driver for
/// the one and `diff.indentHeuristic` for the other.
pub(crate) const DIFF_LINES: [&str; 7] = ["-p", "--no-color", "--no-ext-diff", "--diff-algorithm=default", "--indent-heuristic", "--no-renames", "-U0"];

/// Git's options for the patch every reading of a change takes, for a caller that runs git itself.
/// bound: the options in [`DIFF_LINES`]
#[napi]
pub fn patch_options() -> Vec<String> {
    DIFF_LINES.map(str::to_owned).to_vec()
}

/// Each of `files`, named from `root` and untracked by git, as the addition it
/// is: its diff from nothing. One git shows no diff of, such as a nested
/// repository, a link to a directory or a file it cannot open, is its header
/// alone, which charges it by name: git ends with 1 for some of those too, so
/// what it printed decides. Each is a git process of its own, as many at once
/// as there are cores.
/// bound: the change's own new files
#[napi(catch_unwind)]
pub fn new_file_diffs(root: String, files: Vec<String>) -> Vec<String> {
    files.par_iter().map(|file| match crate::git::unindexed_diff(&root, "/dev/null", file) {
        Ok(diff) if !diff.is_empty() => String::from_utf8_lossy(&diff).into_owned(),
        _ => format!("diff --git a/{file} b/{file}\n"),
    }).collect()
}

/// The `-U0` hunks from `before[at]` to `after[at]`, headers and bodies, empty
/// where the two are equal.
/// bound: the texts the caller already holds
#[napi(catch_unwind)]
pub fn diff_text_pairs(before: Vec<String>, after: Vec<String>) -> napi::Result<Vec<String>> {
    if before.len() != after.len() { return Err(napi::Error::from_reason("each text is compared with one other")) }
    let pairs: Vec<_> = before.iter().map(String::as_str).zip(after.iter().map(String::as_str)).collect();
    diff_pairs(&pairs).map_err(napi::Error::from_reason)
}

/// [`diff_text_pairs`], from one git process: a run asks for hundreds, and a
/// process apiece cost more than the diffs.
pub(crate) fn diff_pairs(pairs: &[(&str, &str)]) -> Result<Vec<String>, String> {
    let mut hunks = vec![String::new(); pairs.len()];
    if pairs.iter().all(|(before, after)| before == after) { return Ok(hunks) }
    let scratch = tempfile::tempdir().map_err(|why| format!("no scratch directory to compare texts in: {why}"))?;
    let write = |side: &str, at: usize, text: &str| std::fs::write(scratch.path().join(side).join(at.to_string()), text);
    let written = ["before", "after"].iter().try_for_each(|side| std::fs::create_dir(scratch.path().join(side))).and_then(|()| {
        pairs.iter().enumerate().filter(|(_, (before, after))| before != after).try_for_each(|(at, (before, after))| {
            write("before", at, before)?;
            write("after", at, after)
        })
    });
    written.map_err(|why| format!("a text to compare was not written: {why}"))?;
    let printed = crate::git::unindexed_diff(&scratch.path().to_string_lossy(), "before", "after")?;
    // Each pair's section opens with a header naming its file.
    for (header, section) in crate::edits_since::sections(&String::from_utf8_lossy(&printed)) {
        let named = header.strip_prefix("diff --git a/before/").and_then(|named| named.split(' ').next()?.parse::<usize>().ok());
        let pair = named.ok_or_else(|| format!("git's diff of two texts opens with a header this reading does not follow: {header}"))?;
        if let Some(hunks) = hunks.get_mut(pair) { hunks.push_str(section); }
    }
    Ok(hunks)
}
