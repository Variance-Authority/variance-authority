//! `gaps`: the published names other packages import and that carry no
//! documentation. One answer, read off the published rows and any layer over
//! them, for `variance ask gaps` and for the `docs_gaps` tool alike.

// compass: variance-authority.report.agent-surface

use napi::bindgen_prelude::Uint8Array;
use napi_derive::napi;

use crate::help_symbol_rows::{Lent, Rows, Source};
use crate::help_unread::STORE;
use crate::order::code_unit;

/// The published names other packages import and that carry no documentation, most imported first, each with
/// the file and line to open.
pub(crate) fn gaps(file: &mut impl Source) -> Option<String> {
    let rows = Rows::columns(
        file,
        [
            ("strings.blob", 1), ("strings.off", 4), ("names.name", 4), ("pkg.name", 4), ("pkg.openOff", 4), ("open.entryOff", 4),
            ("pub.name", 4), ("pub.kind", 4), ("pub.at", 4), ("pub.line", 4), ("pub.doc", 4), ("pub.sitesOff", 4), ("use.by", 4),
        ],
    )?;
    let mut found = Vec::new();
    for pkg in 0..rows.count("pkg.name")? {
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

fn plural(count: usize, one: &str, many: &str) -> String {
    format!("{count} {}", if count == 1 { one } else { many })
}

/// [`gaps`] over the help store `store` JavaScript holds, with the layer `layer` over it when one stands, each row
/// looked up in the layer first; refused, saying why, when a row does not read.
///
/// bound: the help store and its layer JavaScript already holds, lent without a copy, and one answer of one line per undocumented imported name
#[napi(catch_unwind)]
pub fn answer_gaps(store: Uint8Array, layer: Option<Uint8Array>) -> napi::Result<String> {
    gaps(&mut Lent::new(&store, layer.as_deref())).ok_or_else(|| napi::Error::from_reason(STORE))
}
