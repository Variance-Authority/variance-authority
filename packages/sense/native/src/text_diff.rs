//! How texts nobody committed differ, by git's own `diff` over scratch files:
//! git owns the hunk arithmetic every reading of a change here takes.

// compass: variance-authority.reach

use napi_derive::napi;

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
    // Each pair's section opens with a header naming its file, and its hunks with the first `@@`.
    let (mut pair, mut in_hunks) = (None, false);
    for line in String::from_utf8_lossy(&printed).split_inclusive('\n') {
        if line.starts_with("diff --git ") {
            let named = line.strip_prefix("diff --git a/before/").and_then(|named| named.split(' ').next()?.parse::<usize>().ok());
            pair = Some(named.ok_or_else(|| format!("git's diff of two texts opens with a header this reading does not follow: {}", line.trim_end()))?);
            in_hunks = false;
        }
        in_hunks |= line.starts_with("@@ ");
        if let Some(hunks) = pair.filter(|_| in_hunks).and_then(|at| hunks.get_mut(at)) { hunks.push_str(line); }
    }
    Ok(hunks)
}
