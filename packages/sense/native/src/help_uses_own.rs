//! The lines a file uses a name it declares or binds on, and, for an exported
//! name no source file imports, which of them hand it on as a value: what calls
//! it through that value imports nothing, so the count alone reads as unused.
//!
//! Which lines hand it on is read from the one declaring file when the question
//! is asked, as the index keeps where a name is used and not how.

// compass: variance-authority.report.agent-surface

use crate::help_handed::handed_on;
use crate::help_in_file::{local_names, InFile};
use crate::help_symbol_rows::Site;
use crate::order::code_unit;
use crate::read_any::{language_of, Language};

use super::consumer::checked_source;
use super::{list, unrun, Asking};

/// The exported declaration whose own lines are listed: the names its file exports it by, and whether a source file imports it by name.
pub(super) struct Exported<'a> {
    spellings: &'a [String],
    sourced: bool,
}

impl<'a> Exported<'a> {
    /// A place that only may read the name shows no use of it.
    pub(super) fn of(spellings: &'a [String], sites: &[Site<'_>]) -> Self {
        Self { spellings, sourced: sites.iter().any(|site| site.kind == "source" && site.certain()) }
    }
}

/// The lines of `at` that use the name, under a heading saying the file `does` declare or bind it.
pub(super) fn list_own(lines: &mut Vec<String>, asking: &Asking<'_>, at: &str, does: &str, uses: &[InFile]) {
    let group = lines_in(uses, at);
    if group.is_empty() { return }
    asking.listed.borrow_mut().sites.extend(group.iter().map(|site| (site.at.clone(), site.line)));
    let by = &group[0].by;
    let who = if by.is_empty() { String::new() } else { format!(" — {by}") };
    list(lines, asking, &format!("Used in {at}{who}, which {does} it:"), group.iter().map(|site| format!("  {}", site.line)));
    let shown: Vec<_> = group.iter().take(asking.shown()).map(|site| site.line).collect();
    lines.extend(unrun::sentences(asking, at, &shown));
}

/// The lines of `at`, a file that exports the name, then those that hand it on where no source file imports it.
pub(super) fn list_exported(lines: &mut Vec<String>, asking: &Asking<'_>, at: &str, exported: &Exported<'_>, uses: &[InFile]) {
    list_own(lines, asking, at, "declares", uses);
    let own = lines_in(uses, at);
    if exported.sourced || own.is_empty() || language_of(at) != Some(Language::Module) { return }
    let source = match checked_source(asking, at) {
        Ok(source) => source,
        Err(why) => {
            lines.extend([String::new(), why.clone()]);
            asking.listed.borrow_mut().unread.push(why);
            return;
        }
    };
    // The scan read `own` from these same bytes, so they parse.
    let Some(handed) = handed_on(at, &source, &local_names(asking.layers, at, exported.spellings)) else { return };
    let handed: Vec<_> = own.iter().map(|site| site.line).filter(|line| handed.contains(line)).collect();
    if handed.is_empty() { return }
    let (noun, hand) = if handed.len() == 1 { ("Line", "hands") } else { ("Lines", "hand") };
    let shown = asking.shown();
    let more = if handed.len() > shown { format!(" and {} more", handed.len() - shown) } else { String::new() };
    let named = handed.iter().take(shown).map(u32::to_string).collect::<Vec<_>>().join(", ");
    lines.push(format!("\n{noun} {named}{more} {hand} `{}` on as a value; calls made through that value are not counted.", asking.name));
}

/// The rows of `uses` in `at`, which the index lists together.
fn lines_in<'u>(uses: &'u [InFile], at: &str) -> &'u [InFile] {
    let group = &uses[uses.partition_point(|site| code_unit(&site.at, at).is_lt())..];
    &group[..group.partition_point(|site| site.at == at)]
}
