//! The use lines of one name in one consumer's current source: those of each indexed import
//! binding of a declaration, and those of the file that declares it.

// compass: variance-authority.report.agent-surface

use std::collections::BTreeSet;

use crate::chain_lookup;
use crate::help_symbol_rows::Site;
use super::Asking;

/// Show only sites credited to a declaration in the requested file, and the
/// lines of the file that declares it where it uses it. Each group has its
/// declaration's location, so imports of namesakes stay separate; `nothing` is
/// said when the requested file holds none of them.
pub(super) fn answer<'s>(
    asking: &Asking<'_>,
    consumer: &str,
    declarations: impl Iterator<Item = (String, Vec<Site<'s>>, Vec<u32>)>,
    nothing: &str,
) -> String {
    let mut listed = asking.listed.borrow_mut();
    listed.sites.clear();
    if chain_lookup::record(asking.layers, consumer).is_none() {
        return format!("The source index has no file `{consumer}`. Supply its path from the workspace root.");
    }
    listed.rests.get_or_insert_with(Vec::new).push(consumer.to_owned());
    let text = match checked_source(asking, consumer) {
        Ok(text) => text,
        Err(why) => {
            listed.unread.push(why.clone());
            return why
        }
    };
    let mut sections = Vec::new();
    for (declaration, sites, own) in declarations {
        let mut uses: BTreeSet<u32> = own.into_iter().collect();
        // A type is gone before a case runs, so a line that uses the name as one is not looked up.
        let mut run = uses.clone();
        let mut notes = Vec::new();
        for site in sites.iter().filter(|site| site.at == consumer) {
            if site.whole || site.off {
                notes.push(format!("  Line {} may read the name through the module.", site.line));
            } else if let Some(lines) = site.lines {
                uses.extend(lines.iter().copied());
                if !site.type_only { run.extend(lines.iter().copied()); }
                if lines.is_empty() {
                    notes.push(format!("  Import on line {} has no indexed local use.", site.line));
                }
            } else if site.through.is_some() {
                uses.insert(site.line);
                if !site.type_only { run.insert(site.line); }
            } else {
                notes.push(format!("  Import on line {} has no local use lines in the index.", site.line));
            }
            listed.sites.push((consumer.to_owned(), site.line));
        }
        if uses.is_empty() && notes.is_empty() { continue }
        listed.sites.extend(uses.iter().map(|line| (consumer.to_owned(), *line)));
        let mut lines = vec![format!("`{}` from {declaration} in {consumer}:", asking.name)];
        let shown = asking.shown();
        let mut wanted = uses.iter().take(shown).copied().peekable();
        for (at, text) in text.lines().enumerate() {
            if wanted.peek().is_none() { break }
            let line = (at + 1) as u32;
            if wanted.next_if_eq(&line).is_some() {
                lines.push(format!("  {line}: {}", text.trim()));
            }
        }
        let count = uses.len() + notes.len();
        lines.extend(notes.into_iter().take(shown.saturating_sub(uses.len())));
        if count > shown { lines.push(super::more_line(asking, count - shown)); }
        lines.extend(super::unrun::sentences(asking, consumer, &uses.iter().take(shown).filter(|line| run.contains(line)).copied().collect::<Vec<_>>()));
        sections.push(lines.join("\n"));
    }
    if sections.is_empty() {
        sections.push(nothing.to_owned());
    }
    sections.join("\n\n")
}

/// What a consumer that holds no import of an exported `name` is told.
pub(super) fn no_import(name: &str, consumer: &str) -> String {
    format!("No indexed import of `{name}` in {consumer} resolves to the requested declaration.")
}

/// `file`'s text, checked to be the one the index read: see [`crate::parse_origin::checked_source`].
pub(super) fn checked_source(asking: &Asking<'_>, file: &str) -> Result<String, String> {
    let digest = chain_lookup::digest(asking.layers, file);
    crate::parse_origin::checked_source(asking.root, file, digest)
}
