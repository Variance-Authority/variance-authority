//! The Help value every publish writes, read from the chain the index just
//! saved without its export list, its imports by path or a parse row ever
//! reaching JavaScript.
//!
//! `publishHelp` in `packages/help/src/refresh-native.ts` drives it, and the
//! walk with no index (`packages/help/src/walk.ts`) joins through
//! `joinWalkedHelp` here too. A reading
//! holds what the chain says — the uses, the names each published entry hands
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
use crate::help_join::{mentions, Joined, OpeningSkeleton, Skeleton};
use crate::help_store::{encode, graph_digest, DeepRef, StoreDeep, StoreMeta, StoreRef};
use crate::help_members::{indexed_extensions, member_declarations, members_on, ContainerMember, MemberDeclarations};
use crate::help_names::{published_names, HelpEntry, PublishedName};
use crate::help_names_filter::{names_filter, ImportAsked, NamesFound};
use crate::help_origin::{declaration_exported, export_line, ExportedDeclaration};
use crate::help_usage::{importers, usage, Asked, DeepRequest, Importers, NameUse, NamedExport};
use crate::index_chain::OpenedChain;
use crate::package_owners::Ownership;
use crate::source_tree::{tree, Mocking};

/// What the chain says for a Help value, held on this side until it is published.
#[napi]
pub struct HelpReading {
    /// What publishing reads; `None` once it was published.
    held: Option<Held>,
}

/// What publishing reads, moved to the thread that joins and encodes it.
struct Held {
    exported: Vec<NamedExport>,
    /// The deep imports, those of packages that declare no entry, and those unfollowed.
    deep: [Vec<DeepRequest>; 3],
    /// `None` when the caller draws the tree it publishes.
    tree: Option<Vec<u8>>,
    /// Every use through an opened key.
    uses: Vec<NameUse>,
    unreadable: Vec<String>,
    /// The names each entry hands out, or the first export the reading cannot say.
    names: Result<Vec<Vec<PublishedName>>, String>,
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
    /// Where the store will be published: what changed since the rows standing there is encoded as a layer over
    /// them when it is small beside them (`help_store::encode_over`).
    pub over: Option<String>,
}

/// The store's rows and its head, and the tree's bytes when the reading drew it, under its digest.
#[napi(object)]
pub struct HelpEncoded {
    pub store: Buffer,
    pub head: Buffer,
    pub tree: Option<Buffer>,
    pub graph_digest: String,
    /// When `store` is a layer rather than rows of its own: the digest of the rows standing at `over` it lies over,
    /// which `help_store_files::layered` publishes it on.
    pub base: Option<String>,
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
            HelpReading { held: Some(read_held(&root, layers, &entries, [&published, &unentered, &declared], mocking.as_ref())) }
        })
    })
}

fn read_held(root: &str, layers: &[Layer], entries: &[HelpEntry], targets: [&[String]; 3], mocking: Option<&Mocking>) -> Held {
    let mut seen = std::collections::HashSet::new();
    let opened: Vec<_> = entries.iter().filter(|entry| seen.insert(entry.key.as_str())).map(|entry| entry.key.clone()).collect();
    let [published, unentered, declared] = targets;
    let (read, (tree, names)) = rayon::join(
        || usage(root, layers, &opened, published, unentered, declared),
        || rayon::join(|| mocking.map(|mocking| tree(layers, mocking)), || published_names(layers, entries)),
    );
    Held { exported: read.exported, deep: [read.deep, read.by_path, read.unfollowed], tree, uses: read.names, unreadable: read.unreadable, names }
}

#[cfg(feature = "standalone-cli")]
pub(crate) fn publish_index(index: &str, options: HelpPublish, entries: &[HelpEntry], targets: [&[String]; 3], mocking: &Mocking) -> napi::Result<Option<HelpEncoded>> {
    let Some(chain) = OpenedChain::read(index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    read_held(&options.graph_root, chain.layers(), entries, targets, Some(mocking)).publish(options).map(Some)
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
    pub fn publish(&mut self, o: HelpPublish) -> napi::Result<AsyncTask<OffThread<HelpEncoded>>> {
        let held = self.held.take().ok_or_else(|| napi::Error::from_reason("this reading was published already"))?;
        Ok(off_thread(move || held.publish(o)))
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
    let (rows, _, _) = encode(&input, &walked.exported, None, None, None, None);
    Ok(rows.into())
}

fn skeleton_of(packages: &[PublishPackage]) -> Vec<Skeleton<'_>> {
    packages
        .iter()
        .map(|owner| Skeleton {
            name: &owner.name,
            entry: owner.entry,
            openings: owner.openings.iter().map(|opening| OpeningSkeleton { subpath: &opening.subpath, source: &opening.source, spec: &opening.spec }).collect(),
        })
        .collect()
}

impl Held {
    fn publish(self, mut o: HelpPublish) -> napi::Result<HelpEncoded> {
        // The rows standing where the store goes, read once: a small change is written as a layer over them.
        let base = o.over.take().and_then(|at| crate::help_store_files::base_of(&at));
        let graph_digest = match (&self.tree, o.graph_digest) {
            (Some(tree), _) => graph_digest(tree),
            (None, Some(digest)) => digest,
            (None, None) => return Err(napi::Error::from_reason("a reading that drew no tree is encoded under the digest of the caller's")),
        };
        let names = self.names.as_ref().map_err(|refused| napi::Error::from_reason(refused.clone()))?;
        let observed = o.observed.map(|seen| crate::publication_inputs::vouched(&[Path::new(&o.graph_root), Path::new(&o.readme_root)], seen)).unwrap_or_default();
        let meta = StoreMeta {
            root: o.root,
            graph_root: o.graph_root,
            graph_digest: graph_digest.clone(),
            generated_at: o.generated_at,
            read_started_at: o.read_started_at,
            index_digest: o.index_digest,
            packages_digest: Some(o.packages_digest),
        };
        let skeleton = skeleton_of(&o.packages);
        let (mentions, mut inputs) = crate::help_join::mentions_with_inputs(Path::new(&o.readme_root), names).map_err(napi::Error::from_reason)?;
        inputs.extend(observed);
        let packages = Joined::new(skeleton, names, &self.uses, &mentions).map_err(napi::Error::from_reason)?;
        let unreadable: Vec<String> = o.unreadable.iter().chain(&self.unreadable).cloned().collect();
        let deep = [&self.deep[0], &self.deep[1], &self.deep[2]].map(|held| held.iter().map(DeepRef::from).collect());
        let input = StoreRef { packages: &packages, deep, unreadable: &unreadable };
        let (store, head, base) = match base {
            Some((digest, rows)) => {
                let (store, head, layered) = crate::help_store::encode_over(&input, &self.exported, &meta, &inputs, o.source_identity.as_deref(), &rows);
                (store, head, layered.then_some(digest))
            }
            None => {
                let (store, head, _) = encode(&input, &self.exported, Some(&meta), None, Some(&inputs), o.source_identity.as_deref());
                (store, head, None)
            }
        };
        drop(input);
        drop(packages);
        drop(mentions);
        let Held { exported, deep, tree, uses, names, .. } = self;
        // Freeing the reading's rows is as long as a tenth of the encode, and nothing waits on it.
        rayon::spawn(move || drop((exported, deep, uses, names)));
        Ok(HelpEncoded { store: store.into(), head: head.into(), tree: tree.map(Buffer::from), graph_digest, base })
    }
}

#[cfg(test)]
mod tests {
    use sha2::{Digest, Sha256};
    use super::*;
    use crate::generation::Delta;
    use crate::log::{written, Over};

    /// A segment of no files, told apart from another by its configuration.
    fn segment(config: &str) -> Vec<u8> {
        let document = format!(r#"{{"config": "{config}", "records": [], "parses": [], "deletedRecords": [], "deletedParses": []}}"#);
        crate::graph_index::merged(&[], &Delta::of(vec![document]).unwrap())
    }

    /// A chain of segments `a` and `b` at a fresh path, and where `b` is kept.
    fn published(name: &str) -> (std::path::PathBuf, String, String) {
        let directory = std::env::temp_dir().join(format!("va-opened-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("index.bin").to_str().unwrap().to_owned();
        let (a, b) = (segment("v1:a"), segment("v1:b"));
        assert!(written(&path, Over::Nothing, &[], &[&a, &b], &[], 0).unwrap());
        let digest = crate::digest::of_sha256(Sha256::digest(&b).as_slice());
        let second = format!("{path}.segments/{}.bin", digest.replacen(':', "-", 1));
        (directory, path, second)
    }

    /// The configuration of every layer `opened` reads.
    fn configs(opened: &OpenedIndex) -> Option<Vec<String>> {
        opened_chain(opened, |layers| layers.iter().map(|layer| layer.config.unwrap_or("").to_owned()).collect()).unwrap()
    }

    #[test]
    fn a_segment_cut_short_or_missing_at_the_open_ends_the_chain_there() {
        for (name, damage) in [("cut", (|at: &str| std::fs::write(at, b"").unwrap()) as fn(&str)), ("gone", |at| std::fs::remove_file(at).unwrap())] {
            let (directory, path, second) = published(name);
            damage(&second);
            assert_eq!(configs(&open_index(path).unwrap()), Some(vec!["v1:a".to_owned()]), "{name}");
            std::fs::remove_dir_all(directory).unwrap();
        }
    }

    // Windows refuses to remove a file that is mapped, so a compaction leaves it there (`log.rs`).
    #[cfg(unix)]
    #[test]
    fn a_segment_removed_after_the_open_is_read_as_it_was() {
        let (directory, path, second) = published("after");
        let opened = open_index(path).unwrap();
        // A published segment is never written again; a compaction removes it (`log.rs`).
        std::fs::remove_file(&second).unwrap();
        assert_eq!(configs(&opened), Some(vec!["v1:a".to_owned(), "v1:b".to_owned()]));
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn nothing_published_is_no_chain_and_a_closed_index_is_refused() {
        let directory = std::env::temp_dir().join(format!("va-opened-none-{}", std::process::id()));
        let mut opened = open_index(directory.join("index.bin").to_str().unwrap().to_owned()).unwrap();
        assert!(opened_chain(&opened, |layers| layers.len()).unwrap().is_none());
        opened.close();
        assert!(opened_chain(&opened, |layers| layers.len()).is_err());
    }
}
