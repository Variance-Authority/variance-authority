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

/// The `-U0` hunks from `before[at]` to `after[at]`, headers and bodies: empty
/// where the two are equal, and absent where they differ and git wrote no line of
/// it, as for texts it reads as binary: a change a caller cannot see, never none.
/// bound: the texts the caller already holds
#[napi(catch_unwind)]
pub fn diff_text_pairs(before: Vec<String>, after: Vec<String>) -> napi::Result<Vec<Option<String>>> {
    if before.len() != after.len() { return Err(napi::Error::from_reason("each text is compared with one other")) }
    let pairs: Vec<_> = before.iter().map(String::as_str).zip(after.iter().map(String::as_str)).collect();
    diff_pairs(&pairs).map_err(napi::Error::from_reason)
}

/// [`diff_text_pairs`] over borrowed texts. From one git process: a run asks for hundreds, and a
/// process apiece cost more than the diffs.
pub(crate) fn diff_pairs(pairs: &[(&str, &str)]) -> Result<Vec<Option<String>>, String> {
    let mut hunks: Vec<_> = pairs.iter().map(|(before, after)| (before == after).then(String::new)).collect();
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
        if let Some(hunks) = hunks.get_mut(pair).filter(|_| !section.is_empty()) { *hunks = Some(section.to_owned()); }
    }
    Ok(hunks)
}

/// [`diff_pairs`] for a caller that charges what it cannot see: where git could not compare the
/// texts, each two that differ are absent, as where it wrote no line of them.
fn changes_of(pairs: &[(&str, &str)]) -> Vec<Option<String>> {
    diff_pairs(pairs).unwrap_or_else(|_| pairs.iter().map(|(before, after)| (before == after).then(String::new)).collect())
}

/// [`changes_of`] each `before[at]` to `after[at]`.
/// bound: the texts the caller already holds
#[napi(catch_unwind)]
pub fn text_pair_changes(before: Vec<String>, after: Vec<String>) -> Vec<Option<String>> {
    let pairs: Vec<_> = before.iter().map(String::as_str).zip(after.iter().map(String::as_str)).collect();
    changes_of(&pairs)
}

/// Where a hunk's old lines begin, as an offset: `-5,0` inserts after line 5, `-5,2` starts at it.
pub(crate) fn begin(at: u32, count: u32) -> Option<usize> {
    if count == 0 { Some(at as usize) } else { at.checked_sub(1).map(|at| at as usize) }
}

/// `before` with `hunks` applied, each by where it begins and its lines. None
/// where a context or removed line is not the text's own at that place.
pub(crate) fn patched<'t>(before: &'t str, hunks: impl IntoIterator<Item = (usize, &'t [&'t str])>) -> Option<String> {
    let old: Vec<_> = before.split('\n').collect();
    let mut cursor = 0;
    let mut after = Vec::new();
    for (begin, lines) in hunks {
        after.extend(old.get(cursor..begin)?);
        cursor = begin;
        for line in lines.iter().filter(|line| !line.starts_with('\\')) {
            if let Some(added) = line.strip_prefix('+') {
                after.push(added);
                continue;
            }
            let (kept, text) = line.strip_prefix('-').map_or((true, line.get(1..).unwrap_or_default()), |text| (false, text));
            if *old.get(cursor)? != text { return None }
            if kept { after.push(text); }
            cursor += 1;
        }
    }
    after.extend(&old[cursor..]);
    Some(after.join("\n"))
}

/// [`patched`] from the text the commit holds, or from nothing for a file the
/// change adds. None for one the commit does not hold and the change does not
/// add: it has an old text nobody read.
pub(crate) fn arrived<'t>(held: Option<&'t str>, added: bool, hunks: impl IntoIterator<Item = (usize, &'t [&'t str])>) -> Option<String> {
    patched(held.or(added.then_some(""))?, hunks)
}

/// A change written against one text, to be read from another.
pub(crate) struct Rebase<'t> {
    /// The text the change is read from.
    pub(crate) recorded: &'t str,
    /// The text the change arrives at, none where its hunks do not apply to the one it was written against.
    pub(crate) arrived: Option<String>,
}

/// The hunks from each recorded text to the one its change arrives at, from one
/// git process: empty where a run already held that text. Absent where the
/// change does not apply, or git wrote or could compare nothing of two texts
/// that differ; the caller charges the file whole either way.
pub(crate) fn rebased(changes: &[Rebase]) -> Vec<Option<String>> {
    let pairs: Vec<_> = changes.iter().map(|one| (one.recorded, one.arrived.as_deref().unwrap_or(one.recorded))).collect();
    let hunks = changes_of(&pairs);
    changes.iter().zip(hunks).map(|(one, hunks)| one.arrived.as_ref().and(hunks)).collect()
}

/// [`rebased`] for one file of a change the caller read: `at`, `count` and `lines` are its hunks',
/// and `base` the text they were written against, empty for a file that had none.
/// bound: one file's texts and its own hunks
#[napi(catch_unwind)]
pub fn rebased_hunks(recorded: String, base: String, at: Vec<u32>, count: Vec<u32>, lines: Vec<Vec<String>>) -> Option<String> {
    let arrived = with_hunks(&at, &count, &lines, |hunks| patched(&base, hunks));
    rebased(&[Rebase { recorded: &recorded, arrived }]).pop().flatten()
}

/// `base` under the diff whose hunk `at[i]` takes `count[i]` old lines and writes `lines[i]`; none when the diff was
/// written against another text.
/// bound: one file's text and its hunks
#[napi(catch_unwind)]
pub fn patched_text(base: String, at: Vec<u32>, count: Vec<u32>, lines: Vec<Vec<String>>) -> Option<String> {
    with_hunks(&at, &count, &lines, |hunks| patched(&base, hunks))
}

/// What a change leaves of a file, and the digest a test that ran over it recorded.
#[napi(object, object_from_js = false)]
pub struct ArrivedText {
    pub text: String,
    pub digest: String,
}

/// [`arrived`] for the selector in Node: `held` is the text the commit holds, and the hunks are [`patched_text`]'s.
/// bound: one file's text and its hunks
#[napi(catch_unwind)]
pub fn arrived_text(held: Option<String>, added: bool, at: Vec<u32>, count: Vec<u32>, lines: Vec<Vec<String>>) -> Option<ArrivedText> {
    let text = with_hunks(&at, &count, &lines, |hunks| arrived(held.as_deref(), added, hunks))?;
    Some(ArrivedText { digest: crate::digest::of_string(&text), text })
}

/// `apply` over the hunks these columns hold.
fn with_hunks(at: &[u32], count: &[u32], lines: &[Vec<String>], apply: impl for<'t> FnOnce(Vec<(usize, &'t [&'t str])>) -> Option<String>) -> Option<String> {
    let lines: Vec<Vec<&str>> = lines.iter().map(|lines| lines.iter().map(String::as_str).collect()).collect();
    let hunks: Option<Vec<_>> = at.iter().zip(count).zip(&lines).map(|((&at, &count), lines)| Some((begin(at, count)?, lines.as_slice()))).collect();
    apply(hunks?)
}
