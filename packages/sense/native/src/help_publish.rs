//! The Help value every publish writes, read from the chain the index just
//! saved without its export list, its imports by path or a parse row ever
//! reaching JavaScript.
//!
//! An index run publishes through [`publish_index`], from the binary and from
//! `publishWorkspaceFromIndex` in `packages/help/src/refresh-native.ts` alike:
//! it reads what moved since the last whole publish (`help_update.rs`), or
//! everything. `publishHelp` there reads everything, and the walk with no index
//! (`packages/help/src/walk.ts`) joins through `joinWalkedHelp`. A reading holds what the chain says — the uses, the names each published entry hands
//! out, the export list, the imports by path and the path graph — and
//! publishing joins the first two with the manifests JavaScript read and the
//! READMEs (`help_join.rs`), then encodes it all into the two files written
//! beside the index: the graph, and the store (`help_store.rs`). No name, use or
//! declaration crosses into JavaScript.

// compass: variance-authority.report.agent-surface

use std::path::Path;

use napi::bindgen_prelude::{AsyncTask, Buffer};
use napi_derive::napi;

use crate::compact::Layer;
use crate::help_aliases::{aliases, Alias};
use crate::help_declared::{declared, declared_terms, Declared, Matching};
use crate::off_thread::{off_thread, OffThread};
use crate::help_join::{mentions, mentions_with_inputs, Joined, OpeningSkeleton, Skeleton};
use crate::help_store::{encode, graph_digest, DeepRef, StoreDeep, StoreMeta, StoreRef};
use crate::help_members::{indexed_extensions, member_declarations, members_on, ContainerMember, MemberDeclarations};
use crate::help_basis;
use crate::help_names::{names_of, Consulted, HelpEntry, PublishedName};
use crate::help_names_filter::{names_filter, ImportAsked, NamesFound};
use crate::help_origin::{declaration_exported, export_line, ExportedDeclaration};
use crate::help_usage::{importers, usage, Asked, Fault, Importers, IndexedUsage, NameUse, NamedExport};
use crate::index_chain::OpenedChain;
use crate::package_owners::Ownership;
use crate::publication_inputs::{vouched, Input};
use crate::source_tree::{tree, Mocking};

/// What the chain says for a Help value, held on this side until it is published.
#[napi]
pub struct HelpReading {
    /// What publishing reads; `None` once it was published.
    held: Option<Held>,
}

/// What publishing reads, moved to the thread that joins and encodes it.
struct Held {
    /// What the chain's files import and export.
    usage: IndexedUsage,
    /// `None` when the caller draws the tree it publishes.
    tree: Option<Vec<u8>>,
    /// The names each entry hands out, or the first export the reading cannot say.
    names: Result<(Vec<Vec<PublishedName>>, Consulted), String>,
}

/// One opening a package publishes, as its manifest names it.
#[napi(object)]
#[derive(Clone)]
pub struct PublishOpening {
    pub subpath: String,
    /// The file it opens, relative to the root of the value.
    pub source: String,
    /// The specifier a search line prints for it.
    pub spec: String,
}

/// One package the manifests publish, and its openings in the order the
/// entries were given to the reading.
#[napi(object)]
#[derive(Clone)]
pub struct PublishPackage {
    pub name: String,
    pub entry: bool,
    pub openings: Vec<PublishOpening>,
}

/// What the manifests say of the value, and what the store is stamped with;
/// the reading joins the rest.
#[napi(object)]
pub struct HelpPublish {
    pub root: String,
    pub graph_root: String,
    pub generated_at: String,
    /// When the read behind the value began, before any of it was read.
    pub read_started_at: String,
    /// Full-byte digest of the source manifest this value describes.
    pub index_digest: Option<String>,
    /// Writer-proven identity used only to reuse answers, never as freshness provenance.
    pub source_identity: Option<String>,
    /// What `packagesDigest` states of the manifests the value was joined against.
    pub packages_digest: String,
    /// The directory every recorded path is relative to, under which READMEs are read.
    pub readme_root: String,
    /// The manifests that did not read, before the files the reading could not.
    pub unreadable: Vec<String>,
    pub packages: Vec<PublishPackage>,
    /// The digest of the tree the caller publishes, when the reading drew none.
    pub graph_digest: Option<String>,
    /// What reading the manifests saw on disk, kept beside the READMEs for a keep that reads no manifest.
    pub observed: Option<Vec<crate::publication_inputs::Observed>>,
}

/// The store's rows and its head, and the tree's bytes when the reading drew it, under its digest.
#[napi(object)]
pub struct HelpEncoded {
    pub store: Buffer,
    pub head: Buffer,
    pub tree: Option<Buffer>,
    pub graph_digest: String,
    /// When `store` is a layer rather than rows of its own: the digest of the rows it lies over, which
    /// `help_store_files::layered` publishes it on.
    pub base: Option<String>,
    /// What an index prints once this is published, with why the whole index was read when rows stood there and
    /// allowed no layer; none for a value no index published.
    pub line: Option<String>,
}

/// The reading of the chain at `index` for the openings in `entries`, by their
/// `<package> .<subpath>` key and the repo-relative file each is read from, the
/// imports into the packages in `published` that no entry opens, the packages
/// in `unentered`, which declare no entry, and the specifiers in `declared`,
/// which a manifest names whether or not the reading could follow them;
/// `None` when there is no index. With `drawn`, the reading draws the source
/// tree too: a test's loads beside its mocks join the graph resolved with
/// `tsconfig`, as the scan resolves imports, and are code when they end in one
/// of `code`.
#[napi(ts_return_type = "Promise<HelpReading | null>")]
#[allow(clippy::too_many_arguments)]
pub fn read_help(
    root: String,
    index: String,
    entries: Vec<HelpEntry>,
    published: Vec<String>,
    unentered: Vec<String>,
    declared: Vec<String>,
    drawn: bool,
    tsconfig: Option<napi::Either<String, bool>>,
    code: Vec<String>,
) -> AsyncTask<OffThread<Option<HelpReading>>> {
    let tsconfig = crate::resolve::Tsconfig::from_js(tsconfig);
    off_thread(move || {
        let mocking = drawn.then(|| Mocking::at(&root, tsconfig, code));
        opened_chain(&open_index(index)?, |layers| {
            HelpReading { held: Some(read_held(layers, &Ownership::read(&root, layers), &entries, [&published, &unentered, &declared], mocking.as_ref()).0) }
        })
    })
}

/// What the whole chain says, and each file's fault.
fn read_held(layers: &[Layer], owners: &Ownership, entries: &[HelpEntry], targets: [&[String]; 3], mocking: Option<&Mocking>) -> (Held, Vec<Fault>) {
    let mut seen = std::collections::HashSet::new();
    let opened: Vec<_> = entries.iter().filter(|entry| seen.insert(entry.key.as_str())).map(|entry| entry.key.clone()).collect();
    let ((usage, faults), (tree, names)) = rayon::join(
        || usage(layers, owners, &opened, targets),
        || rayon::join(|| mocking.map(|mocking| tree(layers, mocking)), || names_of(layers, entries, &entries.iter().collect::<Vec<_>>())),
    );
    (Held { usage, tree, names }, faults)
}

/// The store of the index at `index`, to be published at `over`: a layer that reads what moved where the rows
/// standing there allow one, and otherwise cold rows, with why the ones there did not.
pub(crate) fn publish_index(index: &str, over: &str, mut options: HelpPublish, entries: &[HelpEntry], targets: [&[String]; 3], mocking: &Mocking) -> napi::Result<Option<HelpEncoded>> {
    let Some(chain) = OpenedChain::read(index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let observed = observed(&mut options);
    let layers = chain.layers();
    let owners = Ownership::indexed(&options.graph_root, index, layers);
    let mut line = format!("questions: published at {over}");
    if let Some((digest, base)) = crate::help_store_files::base_of(over) {
        match crate::help_update::update(&chain, &owners, &options, entries, targets, mocking, &observed, digest, &base) {
            Ok(encoded) => return Ok(Some(HelpEncoded { line: Some(line), ..encoded })),
            Err(reason) => line += &format!(" (read whole: {reason})"),
        }
    }
    #[cfg(test)]
    crate::help_update::counted::set(&options.graph_root, crate::chain_lookup::fold(layers).len(), entries.len());
    let (held, faults) = read_held(layers, &owners, entries, targets, Some(mocking));
    let basis = match (&held.names, chain.chain().base()) {
        (Ok((names, consulted)), Some((source, below))) => {
            let said = help_basis::Said {
                source,
                above: crate::chain_lookup::working_files(layers, below),
                question: help_basis::question(&options, entries, targets, &owners),
                cyclic: consulted.cyclic.clone(),
                unlanded: help_basis::unlanded(entries, names, &held.usage.names),
                faults,
            };
            help_basis::columns(&said, consulted).map_err(napi::Error::from_reason)?
        }
        _ => Vec::new(),
    };
    held.publish(options, observed, basis).map(|encoded| Some(HelpEncoded { line: Some(line), ..encoded }))
}

/// [`publish_index`] for JavaScript: the store and the tree of the index at `index`, over the rows standing at
/// `over` where they allow it. The rest is as [`read_help`] takes it.
/// bound: what the workspace's manifests declare, an entry per opening, package or manifest and none per file
#[napi(ts_return_type = "Promise<HelpEncoded | null>")]
#[allow(clippy::too_many_arguments)]
pub fn publish_index_help(
    index: String,
    entries: Vec<HelpEntry>,
    published: Vec<String>,
    unentered: Vec<String>,
    declared: Vec<String>,
    tsconfig: Option<napi::Either<String, bool>>,
    code: Vec<String>,
    over: String,
    options: HelpPublish,
) -> AsyncTask<OffThread<Option<HelpEncoded>>> {
    let tsconfig = crate::resolve::Tsconfig::from_js(tsconfig);
    off_thread(move || {
        let mocking = Mocking::at(&options.graph_root, tsconfig, code);
        publish_index(&index, &over, options, &entries, [&published, &unentered, &declared], &mocking)
    })
}

/// Every import of each asked name out of the file asked with it, which is
/// repo-relative, by any file of the chain at `index`, relative imports
/// included, and through each file that passes it on with `export … from`,
/// which is named in `through` and is no use; `None` when there is no index. A
/// use's `key` is the specifier as the importing file wrote it, and its `name`
/// the name it takes. Each group is one question, answered in `groups` as it
/// would be alone.
#[napi(catch_unwind)]
pub fn importers_of(root: String, index: &OpenedIndex, asked: Vec<Vec<Asked>>) -> napi::Result<Option<Importers>> {
    opened_chain(index, |layers| importers(&Ownership::indexed(&root, index.path(), layers), layers, &asked))
}

/// Every import on the chain at `index` that binds `local` to an export of
/// another name, ordered by the importing file in code units, then by line;
/// `None` when there is no index.
#[napi(catch_unwind)]
pub fn aliases_of(root: String, index: &OpenedIndex, local: String) -> napi::Result<Option<Vec<Alias>>> {
    opened_chain(index, |layers| aliases(&Ownership::indexed(&root, index.path(), layers), layers, &local))
}

/// Every declaration of a member named `name` the chain at `index` records,
/// ordered by file in code units, then by line, beside the extensions of the
/// files the chain holds; `None` when there is no index.
#[napi(catch_unwind)]
pub fn member_declarations_of(root: String, index: &OpenedIndex, name: String) -> napi::Result<Option<MemberDeclarations>> {
    opened_chain(index, |layers| MemberDeclarations { sites: member_declarations(&Ownership::indexed(&root, index.path(), layers), layers, &name).into_iter().map(|member| member.site).collect(), extensions: indexed_extensions(layers) })
}

/// Every member the interface, type alias or class named `on` declares in
/// `file`, repo-relative, by line; `None` when there is no index.
#[napi(catch_unwind)]
pub fn members_on_of(index: &OpenedIndex, file: String, on: String) -> napi::Result<Option<Vec<ContainerMember>>> {
    opened_chain(index, |layers| members_on(layers, &file, &on))
}

/// What the index reads of the declaration an export binds.
#[napi(object)]
pub struct ExportedReading {
    /// `None` when the walk ends short of a declaration.
    pub declaration: Option<ExportedDeclaration>,
}

/// The declaration the export `name` of `file`, repo-relative, binds, as
/// [`declaration_exported`] walks to it; `None` when there is no index.
#[napi(catch_unwind)]
pub fn declaration_exported_of(index: &OpenedIndex, file: String, name: String) -> napi::Result<Option<ExportedReading>> {
    opened_chain(index, |layers| ExportedReading { declaration: declaration_exported(layers, &file, &name) })
}

/// The text of the line an export of `file`, repo-relative, is written on,
/// as [`export_line`] keeps it; `None` when there is none or no index.
#[napi]
pub fn export_line_of(index: &OpenedIndex, file: String, line: u32) -> napi::Result<Option<String>> {
    Ok(opened_chain(index, |layers| export_line(layers, &file, line))?.flatten())
}

/// Every top-level declaration on the chain at `index` that no export of its
/// file binds, named `query` or, with `containing`, whose lowercased name or doc
/// comment holds `query`, which the caller lowercased; only in `files` when they
/// are named.
/// `None` when there is no index.
#[napi(catch_unwind)]
pub fn declared_of(root: String, index: &OpenedIndex, query: String, containing: bool, files: Option<Vec<String>>) -> napi::Result<Option<Declared>> {
    let matching = if containing { Matching::Containing } else { Matching::Exact };
    opened_chain(index, |layers| declared(&Ownership::indexed(&root, index.path(), layers), layers, &query, matching, files.as_deref()))
}

/// The declarations no export binds whose name and doc hold any of `stems` —
/// `describedWords`' stems of `query` — in `files` when they are named, each
/// with the positions of the stems it holds and how near its doc writes
/// `query`; and the files whose name and module doc hold any, the same way.
/// `None` when there is no index.
#[napi(catch_unwind)]
pub fn declared_described_of(root: String, index: &OpenedIndex, query: String, stems: Vec<String>, files: Option<Vec<String>>) -> napi::Result<Option<Declared>> {
    let matching = Matching::Described { stems, query };
    opened_chain(index, |layers| declared(&Ownership::indexed(&root, index.path(), layers), layers, "", matching, files.as_deref()))
}

/// The lines of every file the chain at `index` holds that answer each of
/// `discover`'s name sets — `imports`, then `declares`, each a case-insensitive
/// pattern — and the files with an extension in `readable` whose names it does
/// not hold. `None` when there is no index.
#[napi(catch_unwind)]
pub fn names_filter_of(index: &OpenedIndex, imports: Vec<ImportAsked>, declares: Vec<String>, readable: Vec<String>) -> napi::Result<Option<NamesFound>> {
    opened_chain(index, |layers| names_filter(layers, &imports, &declares, &readable))
}

/// The distinct search terms of the top-level names the chain at `index`
/// harvested, in `files` when they are named, sorted by their UTF-8 bytes: the
/// dictionary the loose pass reads for names no export list holds.
/// `None` when there is no index.
#[napi(catch_unwind)]
pub fn declared_terms_of(index: &OpenedIndex, files: Option<Vec<String>>) -> napi::Result<Option<Vec<String>>> {
    opened_chain(index, |layers| declared_terms(layers, files.as_deref()))
}

/// The declarations no export binds whose name's terms hold one of every
/// group of `groups`, in `files` when they are named: the names the loose pass
/// reaches among them. `None` when there is no index.
#[napi(catch_unwind)]
pub fn declared_loose_of(root: String, index: &OpenedIndex, groups: Vec<Vec<String>>, files: Option<Vec<String>>) -> napi::Result<Option<Declared>> {
    opened_chain(index, |layers| declared(&Ownership::indexed(&root, index.path(), layers), layers, "", Matching::Terms { groups }, files.as_deref()))
}

/// The source index at a path, opened once for one question: every segment the
/// manifest names, cut at the first that is missing or of another length, as
/// [`OpenedChain::read`] reads them, and each opened in place. A damaged segment of the
/// right length is refused with an error by every reading here, never a crash.
/// A question opens it at its start and closes it at its end, and each reading
/// in between is handed the opened layers, so a name declared in ten files no
/// longer reads and opens the chain ten times. The bytes are copies, so
/// a segment truncated or removed after the open changes nothing the question
/// reads.
#[napi]
pub struct OpenedIndex {
    index: String,
    /// The opened chain; `None` when nothing was ever published.
    opened: Option<OpenedChain>,
    closed: bool,
}

#[napi]
impl OpenedIndex {
    /// Let the bytes go: a question that ended holds nothing until the
    /// collector reaches the handle, and a reading through it is refused.
    #[napi]
    pub fn close(&mut self) {
        self.opened = None;
        self.closed = true;
    }
}

/// The chain at `index`, read and opened for one question.
#[napi(catch_unwind)]
pub fn open_index(index: String) -> napi::Result<OpenedIndex> {
    let opened = OpenedChain::read(&index).map_err(napi::Error::from_reason)?;
    Ok(OpenedIndex { index, opened, closed: false })
}

impl OpenedIndex {
    /// Where the chain was opened from.
    pub(crate) fn path(&self) -> &str {
        &self.index
    }
}

/// The layers `opened` holds, handed to `read`; `None` when there is no index.
pub(crate) fn opened_chain<T>(opened: &OpenedIndex, read: impl FnOnce(&[Layer]) -> T) -> napi::Result<Option<T>> {
    if opened.closed {
        return Err(napi::Error::from_reason(format!("the source index at {} was opened for a question that has ended", opened.index)));
    }
    Ok(opened.opened.as_ref().map(|held| read(held.layers())))
}

#[napi]
impl HelpReading {
    /// The store's bytes and the tree's, once: the openings of `o.packages`
    /// joined with their names, their uses and what a README says of them, and
    /// encoded with the export list and the imports by path. Refused with the
    /// first export whose declaration the reading cannot say.
    #[napi(ts_return_type = "Promise<HelpEncoded>")]
    pub fn publish(&mut self, mut o: HelpPublish) -> napi::Result<AsyncTask<OffThread<HelpEncoded>>> {
        let held = self.held.take().ok_or_else(|| napi::Error::from_reason("this reading was published already"))?;
        Ok(off_thread(move || {
            let observed = observed(&mut o);
            held.publish(o, observed, Vec::new())
        }))
    }
}

/// What the walk with no index read: the manifests' packages, each opening's
/// names flat in their order, every use through an opened key, the imports
/// past an entry, by path and unfollowed, the export list, and what did not
/// read.
#[napi(object)]
pub struct WalkedHelp {
    /// Where the READMEs the mentions come from are read.
    pub readme_root: String,
    pub packages: Vec<PublishPackage>,
    pub names: Vec<Vec<PublishedName>>,
    pub uses: Vec<NameUse>,
    pub deep: Vec<StoreDeep>,
    pub by_path: Vec<StoreDeep>,
    pub unfollowed: Vec<StoreDeep>,
    pub exported: Vec<NamedExport>,
    pub unreadable: Vec<String>,
}

/// The walk's store rows: its packages joined as the publish joins them,
/// mentions read, beside its imports and export list, with no generation.
#[napi(catch_unwind)]
pub fn join_walked_help(walked: WalkedHelp) -> napi::Result<Buffer> {
    let skeleton = skeleton_of(&walked.packages);
    let mentions = mentions(Path::new(&walked.readme_root), &walked.names).map_err(napi::Error::from_reason)?;
    let packages = Joined::new(skeleton, &walked.names, &walked.uses, &mentions).map_err(napi::Error::from_reason)?;
    let deep = [&walked.deep, &walked.by_path, &walked.unfollowed].map(|held| held.iter().map(DeepRef::from).collect());
    let input = StoreRef { packages: &packages, deep, unreadable: &walked.unreadable };
    let (rows, _, _) = encode(&input, &walked.exported, None, None, None, None, Vec::new());
    Ok(rows.into())
}

/// What the store of `options` is stamped with, drawn beside the graph `graph_digest` names.
pub(crate) fn meta_of(options: &HelpPublish, graph_digest: &str) -> StoreMeta {
    StoreMeta {
        root: options.root.clone(),
        graph_root: options.graph_root.clone(),
        graph_digest: graph_digest.to_owned(),
        generated_at: options.generated_at.clone(),
        read_started_at: options.read_started_at.clone(),
        index_digest: options.index_digest.clone(),
        packages_digest: Some(options.packages_digest.clone()),
    }
}

pub(crate) fn skeleton_of(packages: &[PublishPackage]) -> Vec<Skeleton<'_>> {
    packages
        .iter()
        .map(|owner| Skeleton {
            name: &owner.name,
            entry: owner.entry,
            openings: owner.openings.iter().map(|opening| OpeningSkeleton { subpath: &opening.subpath, source: &opening.source, spec: &opening.spec }).collect(),
        })
        .collect()
}

/// `names`, the uses and the imports by path joined into the store's input, with the READMEs looked at on the way: the
/// one place a reading becomes rows, cold ones or a layer's.
pub(crate) fn handed<T>(readme_root: &str, packages: &[PublishPackage], names: &[Vec<PublishedName>], usage: &IndexedUsage, unreadable: &[String], write: impl FnOnce(&StoreRef, Vec<Input>) -> Result<T, String>) -> Result<T, String> {
    let (mentions, looked) = mentions_with_inputs(Path::new(readme_root), names)?;
    let joined = Joined::new(skeleton_of(packages), names, &usage.names, &mentions)?;
    let deep = [&usage.deep, &usage.by_path, &usage.unfollowed].map(|held| held.iter().map(DeepRef::from).collect());
    write(&StoreRef { packages: &joined, deep, unreadable }, looked)
}

/// What reading the manifests saw, taken out of `options` as the store keeps it.
fn observed(options: &mut HelpPublish) -> Vec<Input> {
    let seen = options.observed.take().unwrap_or_default();
    vouched(&[Path::new(&options.graph_root), Path::new(&options.readme_root)], seen)
}

impl Held {
    /// Cold rows of the whole reading.
    fn publish(self, mut o: HelpPublish, observed: Vec<Input>, mut basis: Vec<crate::segment::Column>) -> napi::Result<HelpEncoded> {
        let Held { usage, tree, names } = self;
        let graph_digest = match (&tree, o.graph_digest.take()) {
            (Some(tree), _) => graph_digest(tree),
            (None, Some(digest)) => digest,
            (None, None) => return Err(napi::Error::from_reason("a reading that drew no tree is encoded under the digest of the caller's")),
        };
        let (names, consulted) = names.map_err(napi::Error::from_reason)?;
        let meta = meta_of(&o, &graph_digest);
        let unreadable: Vec<String> = o.unreadable.iter().chain(&usage.unreadable).cloned().collect();
        let (store, head) = handed(&o.readme_root, &o.packages, &names, &usage, &unreadable, |input, mut inputs| {
            if !basis.is_empty() { basis.push(help_basis::readmes(inputs.len())); }
            inputs.extend(observed);
            let (store, head, _) = encode(input, &usage.exported, Some(&meta), None, Some(&inputs), o.source_identity.as_deref(), basis);
            Ok((store, head))
        }).map_err(napi::Error::from_reason)?;
        // Freeing the reading's rows is as long as a tenth of the encode, and nothing waits on it.
        rayon::spawn(move || drop((usage, names, consulted)));
        Ok(HelpEncoded { store: store.into(), head: head.into(), tree: tree.map(Buffer::from), graph_digest, base: None, line: None })
    }
}

#[cfg(test)]
#[path = "help_publish_tests.rs"]
mod tests;
