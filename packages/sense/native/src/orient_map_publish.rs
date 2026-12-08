//! Keep the map while what it was folded from stands, checked before any
//! segment is read; update it from what moved when the index or a manifest
//! moved (`orient_map_part.rs`); fold it again otherwise, noting what the fold
//! read and leaving the state an update starts from.
// compass: variance-authority.reach.relations

use std::path::{Path, PathBuf};

use rayon::prelude::*;

use super::*;
use super::written::Payloads;
use crate::orient_map_head::{Basis, Head};
use crate::orient_map_inputs::Notes;
use crate::publication_inputs;

/// Fold the index at `index` into the code map and write it beside the index.
/// When there is no package to fold, what is written beside the index is why,
/// so a question is answered with the reason rather than with a map left from
/// before. A kept map whose source facts, manifests and every other input its
/// fold read still stand is kept as it is, so an index with nothing changed
/// costs no fold and reads no segment. One whose source facts or manifests
/// moved, or whose entries read a question git's listing answers otherwise now
/// or a file off the disk that moved, is updated from what moved, which writes
/// only what that moved. One that reads is folded
/// whole only for a reason the line names.
pub(super) fn prepare(root: &str, index: &str, snapshot: Option<Listed>, relisted: bool, workspaces: bool, tsconfig: Tsconfig) -> napi::Result<Option<OrientMapPrepared>> {
    // The reason alone: the caller says what was not prepared.
    let fail = napi::Error::from_reason;
    let path = map_path(index);
    readable(&path).map_err(fail)?;
    let walked = snapshot.is_none();
    let listed = snapshot.as_ref().and_then(listing);
    let checkout = crate::resolve::checkout_root(Path::new(root));
    let configured = format!("{tsconfig:?}");
    let env = publication_inputs::env();
    let tracked = snapshot.as_ref().map(super::part::tracked);
    let mut standing = None;
    let mut refused = None;
    if let (Some(snapshot), Some(_)) = (snapshot.as_ref(), listed.as_ref()) {
        let manifest = match std::fs::read(index) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(fail(format!("{index} did not read: {error}"))),
        };
        let keep = Keep { index, root, path: &path, checkout: &checkout, snapshot, tracked: tracked.as_deref(), workspaces, configured: &configured, env: &env };
        if let Some((head, basis, stands)) = keep.head().map_err(fail)? {
            let content = crate::index_chain::content_identity(&manifest);
            match stands {
                Stands::All if content.is_some() && head.content == content && basis.manifests == listed && basis.tracked == tracked => {
                    if let Some(kept) = super::written::rebound(index, head, &manifest, None, walked, relisted).map_err(fail)? {
                        return Ok(Some(kept));
                    }
                }
                // A map that was not made holds nothing to update: it is folded, and no refusal is named.
                _ if head.made.is_none() => {}
                // What moved is something no update carries: the fold says what it was.
                Stands::Not(why) => refused = Some(why),
                // The source facts or the manifests moved: the update carries them.
                Stands::All => standing = Some((head, basis, Vec::new())),
                // What some packages' entries were resolved from moved: the update resolves theirs again.
                Stands::Entries(again) => standing = Some((head, basis, again)),
            }
        }
    }
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let digest = crate::help_store::graph_digest(chain.published());
    let content = crate::index_chain::content_identity(chain.published());
    let layers_read: Vec<Layer> = chain.segments.iter().enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<_, _>>().map_err(fail)?;
    if let (Some((head, basis, again)), Some(snapshot), Some(manifests)) = (standing, snapshot.as_ref(), listed.as_ref()) {
        match super::part::update(index, root, head, basis, &again, &chain, &layers_read, snapshot, manifests, walked, relisted, &tsconfig).map_err(fail)? {
            Ok(updated) => return Ok(Some(updated)),
            Err(why) => refused = Some(why.to_string()),
        }
    }
    // Only a listed checkout can keep its map, so only its fold notes what it read.
    let notes = Notes::new(&checkout, listed.is_some(), snapshot.as_ref().map(|snapshot| Arc::clone(&snapshot.files)), tsconfig);
    let beside;
    let paths = match snapshot.as_ref() {
        Some(snapshot) => snapshot.paths,
        None => { beside = crate::orient_map_read::beside(root, crate::chain_lookup::fold(&layers_read).keys().copied()); &beside }
    };
    // Git's effective marks, info/attributes and attributesFile included; the files it reads them from are noted first.
    let ((mut start, marks), attributes) = std::thread::scope(|scope| {
        let marks = scope.spawn(|| {
            snapshot.as_ref()?;
            let attributes = notes.attributes(root);
            Some((super::counted::marks(root, None), attributes))
        });
        let start = crate::orient_map_inputs::start(root, &layers_read, paths, &notes);
        let (marks, attributes) = marks.join().ok().flatten().unwrap_or((None, None));
        ((start, marks), attributes)
    });
    let unmarked = !walked && marks.is_none();
    let attributes = attributes.filter(|_| marks.is_some());
    let reads = std::mem::take(&mut start.reads);
    let (read, state) = crate::orient_map_read::finish(&layers_read, start, || marks.unwrap_or_default()
        .split(|&byte| byte == 0).filter(|path| !path.is_empty())
        .map(|path| String::from_utf8_lossy(path).into_owned()).collect());
    let folded = fold(&read, workspaces);
    let inputs = notes.inputs(attributes, env, configured, reads);
    let (made, unmade, pages, placed) = match folded {
        Ok((made, pages, placed)) => (Some(made), None, pages, placed),
        Err(unmade) => (None, Some(unmade.to_owned()), Vec::new(), Vec::new()),
    };
    let stored = Stored { index: String::new(), unmarked, made, unmade: unmade.clone(), pages, placed };
    // Only a listed checkout's map is updated, so only it leaves the state an update starts from.
    let (base, rows) = match snapshot.as_ref().zip(chain.base()) {
        Some((snapshot, (base, at))) => (Some(base), super::part::rows(&layers_read, at, snapshot)),
        None => (None, Vec::new()),
    };
    let stated = base.is_some() && listed.is_some();
    // Only a listed checkout is kept or updated, so only it leaves a basis to compare.
    let basis = snapshot.as_ref().filter(|_| listed.is_some()).map(|snapshot| Basis {
        index: String::new(),
        inputs,
        manifests: listed,
        tracked,
        unlisted: super::part::unlisted(&layers_read, snapshot),
        base,
        rows,
    });
    let mut head = Head {
        format: FORMAT,
        index: String::new(),
        folded: String::new(),
        shipped: String::new(),
        state: None,
        basis: None,
        content,
        workspaces,
        unmarked,
        made,
        unmade: unmade.clone(),
    };
    let payloads = Payloads {
        map: Some(&stored),
        shipped: Some((&read.shipped, &read.catalogued)),
        state: stated.then_some(&state),
        basis: basis.as_ref(),
    };
    // Written under the index's writer lock, as every publication beside it is: a reader holding it sees one map.
    let _writing = crate::log::Locked::at(index, crate::log::Over::Anything).map_err(|error| fail(format!("{index}.lock: {error}")))?;
    super::written::publish(index, &digest, &mut head, payloads).map_err(fail)?;
    Ok(Some(OrientMapPrepared { map: made.map(Into::into), unmade, walked, unmarked, relisted, kept: false, derived: None, changed: None, rewritten: None, refused, line: String::new() }))
}

/// Whether the map at `path` is absent or opens as a file, asked before
/// anything is folded: a map that cannot be read is not written over either.
fn readable(path: &str) -> Result<(), String> {
    use std::io::Read;
    match std::fs::File::open(path).and_then(|mut file| file.read(&mut [0u8; 1])) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(format!("the code map at {path} did not read: {error}")),
        _ => Ok(()),
    }
}

/// What a kept map is checked against.
struct Keep<'a> {
    index: &'a str,
    root: &'a str,
    path: &'a str,
    checkout: &'a Path,
    snapshot: &'a Listed<'a>,
    /// The digest of the paths git lists now (`part::tracked`).
    tracked: Option<&'a str>,
    workspaces: bool,
    configured: &'a str,
    env: &'a str,
}

/// How much of what a kept map's fold read stands now.
enum Stands {
    /// Every input: the map may be kept as it is.
    All,
    /// All but what the entries of the packages at these directories were
    /// resolved from: a question git's listing answers otherwise now, or a
    /// file read off the disk that moved. An update resolves those again.
    Entries(Vec<String>),
    /// Something no update carries moved, said as a clause.
    Not(String),
}

impl Keep<'_> {
    /// The head of the kept map and the basis it names, when its pages and its
    /// shipped list are the ones it names: a map an update can start from.
    /// Whether it is kept as it is also asks what of the inputs its fold read
    /// outside the source facts and the manifests stands.
    fn head(&self) -> Result<Option<(Head, Basis, Stands)>, String> {
        let Some(head) = crate::orient_map_head::read(self.index)? else { return Ok(None) };
        let Some(basis) = crate::orient_map_head::basis(self.index, &head) else { return Ok(None) };
        let pages = crate::orient_map_head::opens(self.path, Some(FORMAT), &head.folded);
        if !pages || !crate::orient_map_shipped::kept(self.index, &head.shipped) {
            return Ok(None);
        }
        let stands = self.stands(&head, &basis);
        Ok(Some((head, basis, stands)))
    }

    /// Whether the settings and the disk hold what the fold read, and git's
    /// listing answers each question as it did. Git's attributes decide which
    /// files are counted, which no update asks again: what git reads them
    /// under, and the files it reads them from, fold the map whole. Every other
    /// file the fold read off the disk a package's entries read, and moves only
    /// that package's.
    fn stands(&self, head: &Head, basis: &Basis) -> Stands {
        let Some(inputs) = basis.inputs.as_ref() else { return Stands::Not("the last fold could not say what it read".to_owned()) };
        let settings = [
            (head.workspaces == self.workspaces, "the workspaces setting"),
            (inputs.tsconfig == self.configured, "the tsconfig setting"),
            (inputs.env == self.env, "the variables that say which repository git reads"),
        ];
        if let Some((_, setting)) = settings.iter().find(|(same, _)| !same) {
            return Stands::Not(format!("{setting} is not the one the last fold read"));
        }
        // While no file git reads its configuration from moved, no setting did, and git is not asked.
        if !inputs.configs.as_ref().is_some_and(|configs| publication_inputs::all_hold(self.checkout, configs)) {
            let Some((now, _)) = crate::orient_map_inputs::Attributes::of(self.checkout, self.root) else { return Stands::Not("git did not say what it reads attributes under".to_owned()) };
            if let Some(why) = inputs.marked_otherwise(&now) {
                return Stands::Not(why);
            }
        }
        if let Some(moved) = publication_inputs::moved(self.checkout, &inputs.disk) {
            return Stands::Not(format!("{} moved, which the last fold read outside git's listing", moved.path));
        }
        let Some(packages) = inputs.packages.as_ref() else { return Stands::Not("the last fold did not note what each package's entries read".to_owned()) };
        let view = Emitted::listed(self.checkout, Some(Arc::clone(&self.snapshot.files)));
        // The paths git lists are the ones the fold asked of, so a spelling it found unlisted still is.
        let unlisted = if basis.tracked.as_deref() == self.tracked {
            Some(vec![false; packages.len()])
        } else {
            let sets: Vec<_> = packages.iter().map(|reads| (&reads.unlisted, &reads.above)).collect();
            publication_inputs::listed_since(&self.snapshot.files, &sets)
        };
        let Some(unlisted) = unlisted else { return Stands::Entries(packages.iter().map(|reads| reads.directory.clone()).collect()) };
        let answered = |reads: &crate::orient_map_inputs::Reads| {
            reads.disk.par_iter().any(|input| !publication_inputs::holds(self.checkout, input)) || reads.listed.par_iter().any(|asked| {
                // A spelling is already the listing's own, from its root.
                let at = if asked.question == 's' { PathBuf::from(&asked.path) } else { self.checkout.join(&asked.path) };
                view.answer(&at, asked.question).as_deref() != Some(asked.answer.as_str())
            })
        };
        let check = || packages.par_iter().zip(&unlisted).filter(|&(reads, &moved)| moved || answered(reads)).map(|(reads, _)| reads.directory.clone()).collect::<Vec<_>>();
        let disk = packages.iter().map(|reads| reads.disk.len()).sum();
        let again = crate::acquire::on_pool(&crate::acquire::opening_pool(None, disk), check);
        if again.is_empty() { Stands::All } else { Stands::Entries(again) }
    }
}
