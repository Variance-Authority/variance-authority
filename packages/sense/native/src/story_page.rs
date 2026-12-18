//! `variance story --page <pattern>`: when something appeared on the page, or went from it. A story writes each change
//! to the page as one line, so this searches them as `rg -w` would and places each match at its step, test line and
//! React commit, rather than printing a page of markup to read.

// compass: variance-authority.reach.story

use serde_json::{Map, Value};

use crate::story_json::number;
use crate::story_route::Route;
use crate::story_js::pad_end;
use crate::story_view::numbered;

/// Rows `--page` prints at most; the rest are counted, so a pattern that matches a whole list is narrowed rather than read.
const PAGE_ROWS: usize = 50;

/// One change to the page a story wrote, as a search finds it.
pub(crate) struct PageChange {
    /// `appeared` for a node added, `disappeared` for one taken off, `changed` for an attribute or a text.
    kind: &'static str,
    step: Option<u64>,
    line: Option<u64>,
    hook: bool,
    commit: Option<u64>,
    change: String,
}

fn word(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

/// Whether `text` holds `pattern` as whole words, as `rg -w` reads it: an end of the pattern that is a word character
/// is not continued by one in the text.
fn holds(text: &str, pattern: &str) -> bool {
    let (Some(first), Some(last)) = (pattern.bytes().next(), pattern.bytes().last()) else { return false };
    let (open, close) = (word(first), word(last));
    let bytes = text.as_bytes();
    let mut from = 0;
    while let Some(found) = text[from..].find(pattern) {
        let at = from + found;
        let end = at + pattern.len();
        if (!open || at == 0 || !word(bytes[at - 1])) && (!close || end == bytes.len() || !word(bytes[end])) {
            return true;
        }
        from = at + text[at..].chars().next().map_or(1, char::len_utf8);
    }
    false
}

/// The line a note spelled as a test or hook line names, and whether it is a hook's.
fn cut_of(text: &str) -> Option<(u64, bool)> {
    let (hook, rest) = if let Some(rest) = text.strip_prefix("test line ") { (false, rest) } else { (true, text.strip_prefix("hook line ")?) };
    (!rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit())).then(|| (rest.parse::<f64>().unwrap_or(0.0) as u64, hook))
}

/// ` at commit N` at the end of a change, where React wrote it.
fn commit_of(written: &str) -> Option<(usize, u64)> {
    let at = written.rfind(" at commit ")?;
    let digits = &written[at + " at commit ".len()..];
    (!digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit())).then(|| (at, digits.parse::<f64>().unwrap_or(0.0) as u64))
}

/// The changes to the page a route says, each whose line holds `pattern` as whole words, in the order the case made
/// them, and how many changes there were.
pub(crate) fn page_changes(route: &Route, pattern: &str) -> (u64, Vec<PageChange>) {
    let mut found = Vec::new();
    let mut searched = 0;
    let mut line: Option<u64> = None;
    let mut hook = false;
    let mut read = |said: &[std::rc::Rc<str>], step: Option<u64>| {
        for text in said {
            if let Some((at, by_hook)) = cut_of(text) {
                line = Some(at);
                hook = by_hook;
                continue;
            }
            let Some(written) = text.strip_prefix("dom ") else { continue };
            searched += 1;
            if !holds(written, pattern) {
                continue;
            }
            let commit = commit_of(written);
            let change = commit.map_or(written, |(at, _)| &written[..at]);
            let kind = if change.starts_with("+ ") { "appeared" } else if change.starts_with("− ") { "disappeared" } else { "changed" };
            found.push(PageChange { kind, step, line, hook, commit: commit.map(|(_, commit)| commit), change: change.to_owned() });
        }
    };
    read(&route.opening_before, None);
    let mut opened = false;
    for each in numbered(route) {
        if !each.before && !opened {
            opened = true;
            read(&route.opening_route, None);
        }
        if let Some(stop) = each.stop {
            read(stop.said().unwrap_or_default(), each.step);
        }
    }
    if !opened {
        read(&route.opening_route, None);
    }
    (searched, found)
}

fn changes(count: u64) -> String {
    if count == 1 { "1 change".to_owned() } else { format!("{count} changes") }
}

/// The changes to the page `pattern` matches, as text under the story's header.
pub(crate) fn page_text(route: &Route, pattern: &str) -> Vec<String> {
    let (searched, found) = page_changes(route, pattern);
    if found.is_empty() {
        // A tape that filled up kept only its first lines, so nothing found among them is not nothing at all.
        if route.unnoted > 0 {
            return vec![format!(
                "  no node holding `{pattern}` was added, removed or changed among the {} the story kept; {} later lines are not on this route, so it may be among them",
                changes(searched),
                route.unnoted
            )];
        }
        return vec![format!("  no node holding `{pattern}` was added, removed or changed: the story says {} to the page", changes(searched))];
    }
    let shown = &found[..found.len().min(PAGE_ROWS)];
    let cells: Vec<[String; 4]> = shown
        .iter()
        .map(|row| {
            let line = row.line.map_or_else(String::new, |line| if row.hook { format!("hook line {line}") } else { format!("line {line}") });
            [row.kind.to_owned(), row.step.map_or_else(String::new, |step| format!("step {step}")), line, row.commit.map_or_else(String::new, |commit| format!("commit {commit}"))]
        })
        .collect();
    let widths: Vec<usize> = (0..4).map(|column| cells.iter().map(|cell| cell[column].encode_utf16().count()).max().unwrap_or(0)).collect();
    let mut text = vec![format!(
        "  {} of {} to the page {} `{pattern}`; open a step with --around <step>",
        found.len(),
        changes(searched),
        if found.len() == 1 { "holds" } else { "hold" }
    )];
    for (row, cell) in shown.iter().zip(&cells) {
        let mut columns: Vec<String> = (0..4).filter(|column| widths[*column] > 0).map(|column| pad_end(&cell[column], widths[column])).collect();
        columns.push(row.change.clone());
        text.push(format!("  {}", columns.join("  ")));
    }
    let rest = found.len() - shown.len();
    if rest > 0 {
        text.push(format!("  and {rest} more; narrow the pattern"));
    }
    text
}

/// The changes `pattern` matches, for json: the first rows, and how many more there are.
pub(crate) fn page_json(route: &Route, pattern: &str) -> Value {
    let (searched, found) = page_changes(route, pattern);
    let mut out = Map::new();
    out.insert("pattern".into(), pattern.into());
    out.insert("searched".into(), searched.into());
    let rows: Vec<Value> = found
        .iter()
        .take(PAGE_ROWS)
        .map(|row| {
            let mut one = Map::new();
            one.insert("kind".into(), row.kind.into());
            if let Some(step) = row.step {
                one.insert("step".into(), step.into());
            }
            if let Some(line) = row.line {
                one.insert("line".into(), line.into());
            }
            if row.hook {
                one.insert("hook".into(), true.into());
            }
            if let Some(commit) = row.commit {
                one.insert("commit".into(), number(commit as f64));
            }
            one.insert("change".into(), row.change.clone().into());
            Value::Object(one)
        })
        .collect();
    out.insert("found".into(), rows.into());
    if found.len() > PAGE_ROWS {
        out.insert("more".into(), (found.len() - PAGE_ROWS).into());
    }
    Value::Object(out)
}

#[cfg(test)]
#[path = "story_page_tests.rs"]
mod tests;
