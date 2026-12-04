//! Package surfaces read from Help's published columns.

// compass: variance-authority.report.agent-surface

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use crate::help_name_scope::owner_of;
use crate::help_page::Page;
use crate::help_search_answer::plural;
use crate::help_surface::{shell, Surface as Asked, CLI};
use crate::help_symbol_rows::Rows;
use crate::order::code_unit;

#[path = "help_entrypoint_answer.rs"]
mod entrypoint;

const UNFOLLOWED: &str =
    "this reading could not follow to a source file, such as a build output the checkout does not hold";
const REACHING: &str =
    "Either the manifest has stopped describing what the package is used for, or something is reaching into its internals";
const NOTHING: &str = "this workspace publishes no package: no manifest it declares is both named and public";

/// Rows of each list shown when `--limit` is not said: the first page answers where to start, and the rest are counted.
pub(crate) const SHOWN: usize = 20;

/// The heading of the first list, so its paging lines say what they count.
const ENTRIES: &str = "Published entries, one row per import specifier:";

/// Every list is a page: one offset skips the first rows of each list alike, and `page.limit` rows follow in each.
pub(crate) fn packages(file: &mut crate::help_store_files::Rows, page: &Page) -> Option<String> {
    let rows = Rows::columns(
        file,
        [
            ("strings.blob", 1),
            ("strings.off", 4),
            ("pkg.name", 4),
            ("pkg.entry", 1),
            ("pkg.openOff", 4),
            ("open.subpath", 4),
            ("open.entryOff", 4),
            ("pub.sitesOff", 4),
            ("use.by", 4),
            ("pub.doc", 4),
            ("deep.specifier", 4),
            ("deep.by", 4),
            ("deep.to", 4),
            ("deep.groups", 4),
            ("deep.namesOff", 4),
            ("use.name", 4),
            ("unreadable", 4),
        ],
    )?;
    let surface = Surface(&rows);
    let opened = surface.openings()?;
    let mut answer = Vec::new();
    if surface.packages().is_empty() {
        answer.push(format!("T{}.", &NOTHING[1..]));
    }
    let entries = listed(page, opened.iter().map(Opening::line).collect());
    if !entries.is_empty() {
        answer.push(ENTRIES.to_owned());
        answer.extend(entries);
    }
    let mut paths = HashMap::<&str, (HashSet<(&str, &str)>, HashSet<&str>)>::new();
    for row in surface.group(1)? {
        let spec = rows.string("deep.specifier", row)?;
        let owner = owner_of(spec);
        if rows.string("deep.by", row)? == owner {
            continue;
        }
        let file = rows.optional("deep.to", row)?.unwrap_or(spec);
        let (names, files) = paths.entry(owner).or_default();
        files.insert(file);
        surface.each_name(row, |name| {
            names.insert((file, name));
        })?;
    }
    let unentered =
        ordered(paths.into_iter().map(|(owner, (names, files))| (owner, (names.len(), files.len()))), |row| row.0);
    let deep = surface.import_counts(0)?;
    let unfollowed = surface.import_counts(2)?;
    if !unentered.is_empty() {
        block(
            &mut answer,
            format!(
                "{} imported by path, most names first:",
                plural(unentered.len(), "package that declares no entry is", "packages that declare no entry are")
            ),
            listed(page, unentered.iter().map(|(owner, (names, files))| format!("  {owner} — {}", counted(*names, *files))).collect()),
        );
    }
    if !deep.is_empty() {
        let total = deep.iter().map(|(_, imports)| imports).sum();
        block(
            &mut answer,
            format!("{} past a published entrypoint. {REACHING}:", plural(total, "import reaches", "imports reach")),
            listed(page, deep.iter().map(|(owner, imports)| format!("  {owner} — {}", count(*imports, "import"))).collect()),
        );
    }
    let mut unfollowed_packages = Vec::new();
    for pkg in surface.packages() {
        if surface.declares(pkg)? && rows.range("pkg.openOff", pkg)?.is_empty() {
            unfollowed_packages.push(rows.string("pkg.name", pkg)?);
        }
    }
    let naming: usize = unfollowed.iter().map(|(_, imports)| imports).sum();
    let missing = unfollowed_packages.len();
    if missing > 0 || naming > 0 {
        let mut heading = Vec::new();
        if missing > 0 {
            heading.push(format!(
                "{} an entry {UNFOLLOWED}, so none of {} names are listed.",
                plural(missing, "package declares", "packages declare"),
                if missing == 1 { "its" } else { "their" }
            ));
        }
        if naming > 0 {
            let entry = if missing == 0 { format!("an entry {UNFOLLOWED}") } else { "an entry like that".into() };
            heading.push(format!("{} {entry}, most first:", plural(naming, "import names", "imports name")));
        }
        block(
            &mut answer,
            heading.join(" "),
            listed(page, unfollowed.iter().map(|(owner, imports)| format!("  {owner} — {}", count(*imports, "import"))).collect()),
        );
    }
    let unread = rows.count("unreadable")?;
    if unread > 0 {
        let paths = (0..unread)
            .map(|row| Some(format!("  {}", rows.string("unreadable", row)?)))
            .collect::<Option<Vec<_>>>()?;
        block(
            &mut answer,
            format!("{} could not be read, so the usage counts above are floors:", count(unread, "file")),
            listed(page, paths),
        );
    }
    let asks = [
        most_used(&opened).map(|opening| opening.spec.as_str()),
        unentered.first().map(|(name, _)| *name),
        deep.first().map(|(name, _)| *name),
        deep.iter().find(|(name, _)| unfollowed_packages.contains(name)).map(|(name, _)| *name),
    ];
    let mut seen = HashSet::new();
    narrower(&mut answer, asks.into_iter().flatten().filter(|name| seen.insert(*name)).map(ask_entry));
    Some(answer.join("\n"))
}

pub(crate) fn names(file: &mut crate::help_store_files::Rows, package: &str, subpath: Option<&str>) -> Option<Result<String, String>> {
    entrypoint::answer(file, package, subpath)
}

/// `ask gaps`: the published names other packages import and that carry no documentation, most imported first,
/// as the `docs_gaps` tool of `@variance-authority/help` says them.
pub(crate) fn gaps(file: &mut crate::help_store_files::Rows) -> Option<String> {
    let rows = Rows::columns(
        file,
        [
            ("strings.blob", 1), ("strings.off", 4), ("names.name", 4), ("pkg.name", 4), ("pkg.openOff", 4), ("open.entryOff", 4),
            ("pub.name", 4), ("pub.kind", 4), ("pub.at", 4), ("pub.line", 4), ("pub.doc", 4), ("pub.sitesOff", 4), ("use.by", 4),
        ],
    )?;
    let mut found = Vec::new();
    for pkg in Surface(&rows).packages() {
        for opening in rows.range("pkg.openOff", pkg)? {
            // The opening's undocumented entries in the order `entries_of` ranks the whole opening: leaving the
            // documented ones out first moves none of the rest, and each entry's importers are joined once.
            let mut ranked = Vec::new();
            for entry in rows.range("open.entryOff", opening)? {
                if rows.number("pub.doc", entry)? != crate::help_store::NONE { continue }
                let (used, uses) = rows.used_by(entry)?;
                ranked.push((used, uses, rows.number("pub.name", entry)?, entry));
            }
            ranked.sort_by(|a, b| b.0.len().cmp(&a.0.len()).then(b.1.cmp(&a.1)).then(a.2.cmp(&b.2)));
            for (used, _, name, entry) in ranked {
                if !used.is_empty() { found.push((rows.string("names.name", name as usize)?, entry, used)) }
            }
        }
    }
    if found.is_empty() { return Some("Every name imported across a package boundary carries documentation.".into()) }
    found.sort_by(|a, b| b.2.len().cmp(&a.2.len()).then_with(|| code_unit(a.0, b.0)));
    let crossing = plural(found.len(), "name crosses", "names cross");
    let mut answer = vec![format!("{crossing} a package boundary with nothing written above the declaration:"), String::new()];
    for (name, entry, used) in found {
        let shown = used[..used.len().min(5)].join(", ");
        let rest = if used.len() > 5 { format!(", and {} more", used.len() - 5) } else { String::new() };
        let (kind, at, line) = (rows.string("pub.kind", entry)?, rows.string("pub.at", entry)?, rows.number("pub.line", entry)?);
        answer.push(format!("{name} [{kind}] {at}:{line} — used by {}: {shown}{rest}", plural(used.len(), "package", "packages")));
    }
    Some(answer.join("\n"))
}

struct Surface<'a>(&'a Rows);

struct Opening {
    row: usize,
    spec: String,
    names: usize,
    used: usize,
    documented: usize,
}

impl Opening {
    fn line(&self) -> String {
        format!(
            "{} — {}, {} imported elsewhere, {} documented",
            self.spec,
            count(self.names, "name"),
            self.used,
            self.documented
        )
    }
}

impl<'a> Surface<'a> {
    fn packages(&self) -> Range<usize> {
        0..self.0.count("pkg.name").unwrap_or(0)
    }

    fn declares(&self, package: usize) -> Option<bool> {
        Some(self.0.byte("pkg.entry", package)? != 0)
    }

    fn openings(&self) -> Option<Vec<Opening>> {
        let mut opened = Vec::new();
        for pkg in self.packages() {
            let owner = self.0.string("pkg.name", pkg)?;
            for row in self.0.range("pkg.openOff", pkg)? {
                let subpath = self.0.string("open.subpath", row)?;
                opened.push(self.opening(row, owner, subpath)?);
            }
        }
        Some(opened)
    }

    fn opening(&self, row: usize, owner: &str, subpath: &str) -> Option<Opening> {
        let entries = self.0.range("open.entryOff", row)?;
        let mut used = 0;
        let mut documented = 0;
        for entry in entries.clone() {
            used += usize::from(!self.0.used_by(entry)?.0.is_empty());
            documented += usize::from(self.0.number("pub.doc", entry)? != crate::help_store::NONE);
        }
        Some(Opening {
            row,
            spec: format!("{owner}{}", subpath.strip_prefix('.').unwrap_or(subpath)),
            names: entries.len(),
            used,
            documented,
        })
    }

    fn group(&self, group: usize) -> Option<Range<usize>> {
        let start = if group == 0 { 0 } else { self.0.number("deep.groups", group - 1)? as usize };
        Some(start..self.0.number("deep.groups", group)? as usize)
    }

    fn each_name(&self, row: usize, mut visit: impl FnMut(&'a str)) -> Option<bool> {
        let mut named = false;
        for name in self.0.uses_of("deep.namesOff", row)? {
            if let Some(name) = self.0.optional("use.name", name)? {
                if !name.is_empty() && name != "*" {
                    named = true;
                    visit(name);
                }
            }
        }
        Some(named)
    }

    fn import_counts(&self, group: usize) -> Option<Vec<(&'a str, usize)>> {
        let mut counts = HashMap::new();
        for row in self.group(group)? {
            let owner = owner_of(self.0.string("deep.specifier", row)?);
            if self.0.string("deep.by", row)? != owner {
                *counts.entry(owner).or_insert(0) += 1;
            }
        }
        Some(ordered(counts, |count| *count))
    }
}

fn ordered<'a, T>(rows: impl IntoIterator<Item = (&'a str, T)>, measure: impl Fn(&T) -> usize) -> Vec<(&'a str, T)> {
    let mut rows: Vec<_> = rows.into_iter().collect();
    rows.sort_unstable_by(|(a, left), (b, right)| measure(right).cmp(&measure(left)).then_with(|| code_unit(a, b)));
    rows
}

fn most_used(opened: &[Opening]) -> Option<&Opening> {
    opened
        .iter()
        .filter(|opening| opening.used > 0)
        .min_by(|a, b| b.used.cmp(&a.used).then_with(|| code_unit(&a.spec, &b.spec)))
}

fn count(n: usize, noun: &str) -> String {
    plural(n, noun, &format!("{noun}s"))
}

fn counted(names: usize, files: usize) -> String {
    format!("{} from {files} of its files", count(names, "name"))
}

/// One list's page: which of its rows it shows when it does not start at the first, those rows, and the offset of the next page; nothing for a list with no rows.
fn listed(page: &Page, rows: Vec<String>) -> Vec<String> {
    if rows.is_empty() {
        return rows;
    }
    let offset = Asked(Some(CLI)).input("offset");
    let mut lines: Vec<String> = page.above(rows.len(), &offset).into_iter().collect();
    let below = page.below(rows.len(), &offset);
    let shown = page.rows(rows.len());
    lines.extend(rows.into_iter().skip(shown.start).take(shown.len()));
    lines.extend(below);
    lines
}

fn block(answer: &mut Vec<String>, heading: String, rows: impl IntoIterator<Item = String>) {
    if !answer.is_empty() {
        answer.push(String::new());
    }
    answer.push(heading);
    answer.extend(rows);
}

fn narrower(answer: &mut Vec<String>, asks: impl IntoIterator<Item = String>) {
    let mut asks = asks.into_iter().peekable();
    if asks.peek().is_some() {
        answer.extend([String::new(), "Narrower questions:".into()]);
        answer.extend(asks.map(|ask| format!("  {ask}")));
    }
}

fn ask_entry(spec: &str) -> String {
    format!("variance ask entrypoint --package {}", shell(spec))
}
