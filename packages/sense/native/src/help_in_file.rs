//! The lines of a file that use a name the file declares, read off the parse
//! rows the scan wrote: an import never names them, so `importers` asks here
//! for the files it was asked about. An export is asked by the name it is
//! exported under, and its file uses it by the name it declares it by. The rows hold the uses of what the
//! file's imports bind too, which are no declaration's of the file.

// compass: variance-authority.reach.relations

use napi_derive::napi;

use crate::compact::Layer;
use crate::help_origin::own_export;
use crate::help_usage::kind_of;
use crate::chain_lookup::record;
use crate::package_graph::{join_parses, Crossing};
use crate::package_owners::{Ownership, NO_OWNER};

/// One line of a file that uses a name the file declares at its top level.
#[napi(object)]
pub struct InFile {
    pub at: String,
    pub line: u32,
    pub by: String,
    pub kind: String,
}

/// The lines of each of `files` that use `name`, a name the file exports a declaration of its own under or declares.
pub(crate) fn in_file(owners: &Ownership, layers: &[Layer], files: &[String], name: &str) -> Vec<InFile> {
    lines_of(owners, layers, files, name, local_name)
}

/// The lines of each of `files` that use what the file itself spells `name`, whatever it exports under it.
pub(crate) fn spelled_in_file(owners: &Ownership, layers: &[Layer], files: &[String], name: &str) -> Vec<InFile> {
    lines_of(owners, layers, files, name, |_, _, name| name)
}

fn lines_of(owners: &Ownership, layers: &[Layer], files: &[String], name: &str, local: impl for<'n> Fn(&'n Layer<'_>, usize, &'n str) -> &'n str) -> Vec<InFile> {
    let mut crossings: Vec<Crossing> = files
        .iter()
        .filter_map(|file| record(layers, file))
        .inspect(|&(file, _)| crate::help_usage::read_record(file))
        .map(|(file, at)| Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None })
        .collect();
    crossings.sort_unstable_by(|a, b| crate::order::code_unit(a.file, b.file));
    crossings.dedup_by(|a, b| a.file == b.file);
    join_parses(layers, &mut crossings);
    let mut found = Vec::new();
    for crossing in &crossings {
        let Some((layer, row)) = crossing.parse else { continue };
        let (text, parses) = (&layers[layer].stored, &layers[layer].parses);
        // A file that imports the name and declares none of it uses another
        // file's declaration, which the import answers for: an entry may
        // import a name and pass it on. A file that declares it may bind it
        // again, as Rust's `use super::name;` in an inline test module does.
        let name = local(&layers[layer], row, name);
        let declared = declares(&layers[layer], row, name);
        let bound = parses.requests.range(row).any(|request| {
            parses.request_bindings.range(request).any(|binding| text.text(parses.binding_local.at(binding)) == name)
        });
        if bound && !declared { continue; }
        for at in parses.own_uses.range(row) {
            if text.text(parses.own_use_name.at(at)) != name { continue; }
            let (by, kind) = (owners.package_of(crossing.file), kind_of(crossing.file));
            found.push(InFile { at: crossing.file.to_owned(), line: parses.own_use_line.at(at), by: by.to_owned(), kind: kind.to_owned() });
        }
    }
    found
}

/// The names `file` declares the exports `names` by.
pub(crate) fn local_names(layers: &[Layer], file: &str, names: &[String]) -> Vec<String> {
    let Some((file, at)) = record(layers, file) else { return names.to_vec() };
    let mut crossings = [Crossing { file, owner: NO_OWNER, others: Vec::new(), at, parse: None }];
    join_parses(layers, &mut crossings);
    let Some((layer, row)) = crossings[0].parse else { return names.to_vec() };
    names.iter().map(|name| local_name(&layers[layer], row, name).to_owned()).collect()
}

/// The name parse `row` declares its export `name` by: `plugin` for the `default` of `export default plugin`.
/// The export decides, so another declaration of the file spelled `name` is not asked about.
fn local_name<'n>(layer: &'n Layer<'_>, row: usize, name: &'n str) -> &'n str {
    own_export(layer, row, name).and_then(|export| layer.stored.optional(layer.parses.export_local.at(export))).unwrap_or(name)
}

fn declares(layer: &Layer<'_>, row: usize, name: &str) -> bool {
    layer.parses.symbols.range(row).any(|symbol| layer.stored.text(layer.parses.symbol_name.at(symbol)) == name)
}
