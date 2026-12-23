//! What changed since a commit in each of the files a question names, from as
//! few `git diff`s as their names fit on: a word can match in hundreds of
//! files, and git costs more to start than to diff them.

// compass: variance-authority.reach

use std::collections::HashMap;

use crate::line_map::LineMap;

/// How a file differs from the commit: `changed` is whether it does at all,
/// which a new mode or new bytes of a binary do without moving a line.
#[derive(Clone, Default)]
pub(crate) struct Edit {
    pub changed: bool,
    pub lines: LineMap,
}

/// Each of `files`' edit since `commit`, in their order; or why git could not
/// say. A file git cannot diff is refused on its own, though git refuses every
/// file named beside it.
///
/// Each path is literal, so a file named `[id].ts` is not read as a pattern
/// matching `i.ts`. A rename is a removal and an addition, as it is to a diff
/// that names one side alone.
pub(crate) fn edits_since(root: &str, commit: &str, files: &[&str]) -> Vec<Result<Edit, String>> {
    let mut asked: Vec<&str> = files.iter().copied().filter(|file| spelled_as_git_does(file)).collect();
    asked.sort_unstable();
    asked.dedup();
    let mut edits = HashMap::new();
    let mut from = 0;
    while from < asked.len() {
        let mut bytes = 0;
        let fit = asked[from..].iter().take_while(|file| { bytes += file.len() + 1; bytes <= crate::git::NAMED_BYTES }).count();
        let to = from + fit.max(1);
        diffed(root, commit, &asked[from..to], &mut edits);
        from = to;
    }
    let refused = || format!("git could not diff it against commit {}", crate::journeys_graph::short(commit));
    files.iter().map(|file| edits.get(file).cloned().unwrap_or_else(|| Err(refused()))).collect()
}

/// Adds the edits of `files` to `edits`, all from one diff when git answers.
/// When it does not, each half is asked alone, down to the file it refused,
/// which is left out. A commit git does not hold refuses them all at once.
fn diffed<'a>(root: &str, commit: &str, files: &[&'a str], edits: &mut HashMap<&'a str, Result<Edit, String>>) {
    let mut unread = vec![files];
    let mut held = false;
    while let Some(files) = unread.pop() {
        let mut args = vec![
            "--literal-pathspecs", "diff", "-U0", "--inter-hunk-context=0", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames",
            "--submodule=short", "--src-prefix=a/", "--dst-prefix=b/", "--relative", commit, "--",
        ];
        args.extend(files);
        if let Ok(printed) = crate::git::plainly(root, &args, None) {
            edits.extend(edits_of(&String::from_utf8_lossy(&printed), files));
        } else if files.len() > 1 {
            held = held || crate::git::plainly(root, &["cat-file", "-e", &format!("{commit}^{{commit}}")], None).is_ok();
            if !held { return }
            let (first, second) = files.split_at(files.len() / 2);
            unread.extend([first, second]);
        }
    }
}

/// Whether `file` is a path inside the root as git prints it. Git also takes
/// `./a.ts`, and answers under a name nobody asked for.
fn spelled_as_git_does(file: &str) -> bool {
    let parts: Option<Vec<&str>> = std::path::Path::new(file).components().map(|part| match part {
        std::path::Component::Normal(name) => name.to_str(),
        _ => None,
    }).collect();
    parts.is_some_and(|parts| !parts.is_empty() && parts.join("/") == file)
}

/// Each of `files`' edit in what one diff printed, unchanged where it printed
/// none. macOS git respells a decomposed name, so such a file is refused when
/// the diff holds a section it may be, rather than read as unchanged.
fn edits_of<'a>(printed: &str, files: &[&'a str]) -> HashMap<&'a str, Result<Edit, String>> {
    let mut hunks: HashMap<String, Option<String>> = files.iter().map(|file| (header_of(file), None)).collect();
    let mut respelled = false;
    for (header, section) in sections(printed) {
        match hunks.get_mut(header) {
            // A file that became a link prints a removal and an addition.
            Some(held) => held.get_or_insert_default().push_str(section),
            None => respelled |= !header.is_ascii(),
        }
    }
    files.iter().map(|file| (*file, match hunks.get(&header_of(file)).and_then(Option::as_deref) {
        Some(hunks) => Ok(Edit { changed: true, lines: LineMap::from(hunks) }),
        None if respelled && !file.is_ascii() => Err("git's diff names a changed file in other Unicode, which may be this one".to_owned()),
        None => Ok(Edit::default()),
    })).collect()
}

/// The line git opens `file`'s section with, quoted as C quotes a string where
/// the name holds a character that would end or split it.
fn header_of(file: &str) -> String {
    if !file.bytes().any(|byte| byte.is_ascii_control() || matches!(byte, b'"' | b'\\')) {
        return format!("diff --git a/{file} b/{file}");
    }
    let mut quoted = String::new();
    for at in file.chars() {
        match at {
            '\x07' => quoted.push_str("\\a"),
            '\x08' => quoted.push_str("\\b"),
            '\t' => quoted.push_str("\\t"),
            '\n' => quoted.push_str("\\n"),
            '\x0b' => quoted.push_str("\\v"),
            '\x0c' => quoted.push_str("\\f"),
            '\r' => quoted.push_str("\\r"),
            '"' | '\\' => quoted.extend(['\\', at]),
            _ if at.is_ascii_control() => quoted.push_str(&format!("\\{:03o}", u32::from(at))),
            _ => quoted.push(at),
        }
    }
    format!("diff --git \"a/{quoted}\" \"b/{quoted}\"")
}

/// Each section of what `git diff` printed: the line it opens with, and its
/// hunks from the first `@@` on, empty where it has none.
pub(crate) fn sections(printed: &str) -> Vec<(&str, &str)> {
    let mut found: Vec<(&str, usize, usize)> = Vec::new();
    let mut at = 0;
    for line in printed.split_inclusive('\n') {
        let end = at + line.len();
        if line.starts_with("diff --git ") {
            found.push((line.trim_end_matches('\n'), end, end));
        } else if let Some((_, from, to)) = found.last_mut() {
            // Nothing before the first hunk is one: the section starts where it does.
            if from == to && !line.starts_with("@@ ") { *from = end; }
            *to = end;
        }
        at = end;
    }
    found.into_iter().map(|(header, from, to)| (header, &printed[from..to])).collect()
}

#[cfg(test)]
#[path = "edits_since_tests.rs"]
mod tests;
