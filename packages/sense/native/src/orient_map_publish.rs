//! Keep the map while what it was folded from stands, checked before any
//! segment is read; keep it too when the index moved and every file the
//! working layer names reads as it did; fold it again otherwise, noting what
//! the fold read.
// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use rayon::prelude::*;

use super::*;
use crate::index_chain::Chain;
use crate::orient_map_head::Head;
use crate::publication_inputs::{self, Look, Seen};

/// Fold the index at `index` into the code map and write it beside the index.
/// When there is no package to fold, what is written beside the index is why,
/// so a question is answered with the reason rather than with a map left from
/// before. A kept map whose source facts, manifests and every other input its
/// fold read still stand is kept as it is, so an index with nothing changed
/// costs no fold and reads no segment. One whose source facts moved is kept
/// when each file the working layers name reads as it did: the fold would
/// make the same map, so only its head moves.
pub(super) fn prepare(root: &str, index: &str, snapshot: Option<Listed>, relisted: bool, workspaces: bool, tsconfig: Tsconfig) -> napi::Result<Option<OrientMapPrepared>> {
    // The reason alone: the caller says what was not prepared.
    let fail = napi::Error::from_reason;
    let path = map_path(index);
    let walked = snapshot.is_none();
    let listed = snapshot.as_ref().and_then(listing);
    let checkout = crate::resolve::checkout_root(Path::new(root));
    let configured = format!("{tsconfig:?}");
    let env = publication_inputs::env();
    let mut standing = None;
    if let (Some(snapshot), Some(_)) = (snapshot.as_ref(), listed.as_ref()) {
        let manifest = match std::fs::read(index) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(fail(format!("{index} did not read: {error}"))),
        };
        let keep = Keep { index, path: &path, checkout: &checkout, snapshot, listed: &listed, workspaces, configured: &configured, env: &env };
        if let Some(head) = keep.head().map_err(fail)? {
            let content = crate::index_chain::content_identity(&manifest);
            if content.is_some() && head.content == content {
                if let Some(kept) = rebound(index, head, &manifest, None, walked, relisted).map_err(fail)? {
                    return Ok(Some(kept));
                }
            } else {
                standing = Some(head);
            }
        }
    }
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let digest = crate::help_store::graph_digest(chain.published());
    let content = crate::index_chain::content_identity(chain.published());
    let layers_read: Vec<Layer> = chain.segments.iter().enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<_, _>>().map_err(fail)?;
    if let (Some(head), Some(snapshot)) = (standing, snapshot.as_ref()) {
        if let Some(rows) = unchanged(&head, &chain, &layers_read, snapshot) {
            let head = Head { content: content.clone(), ..head };
            if let Some(kept) = rebound(index, head, chain.published(), Some(rows), walked, relisted).map_err(fail)? {
                return Ok(Some(kept));
            }
        }
    }
    // Only a listed checkout can keep its map, so only its fold notes what it read.
    let seen = listed.is_some().then(|| Arc::new(Seen::default()));
    let mut emitted = Emitted::listed(&checkout, snapshot.as_ref().map(|snapshot| Arc::clone(&snapshot.files)));
    if let Some(seen) = &seen { emitted = emitted.seeing(Arc::clone(seen)); }
    let resolvers = Resolvers::over(tsconfig, None, emitted);
    let beside;
    let paths = match snapshot.as_ref() {
        Some(snapshot) => snapshot.paths,
        None => { beside = crate::orient_map_read::beside(root, crate::chain_lookup::fold(&layers_read).keys().copied()); &beside }
    };
    // Git's effective marks, info/attributes and attributesFile included; the files it reads them from are noted first.
    let ((start, marks), attributes) = std::thread::scope(|scope| {
        let marks = scope.spawn(|| {
            snapshot.as_ref()?;
            let attributes = seen.as_ref().and_then(|seen| {
                let inputs = crate::held_listing::attribute_inputs(root)?;
                inputs.iter().for_each(|input| seen.disk(input, Look::Whole));
                Some(())
            });
            Some((crate::git::git(root, &["ls-files", "-z", ":(attr:linguist-generated)", ":(attr:linguist-vendored)"], None), attributes))
        });
        let start = crate::orient_map_inputs::start(root, &layers_read, paths, &resolvers);
        let (marks, attributes) = marks.join().ok().flatten().unwrap_or((None, None));
        ((start, marks), attributes)
    });
    let unmarked = !walked && marks.is_none();
    let vouched = attributes.is_some() && marks.is_some();
    let read = crate::orient_map_read::finish(&layers_read, start, || marks.unwrap_or_default()
        .split(|&byte| byte == 0).filter(|path| !path.is_empty())
        .map(|path| String::from_utf8_lossy(path).into_owned()).collect());
    let (folded, ()) = rayon::join(|| fold(&read, workspaces), || drop(resolvers));
    let inputs = seen.filter(|_| vouched).map(|seen| {
        let (disk, listed) = seen.taken(&checkout);
        Inputs { env, tsconfig: configured, disk, listed }
    });
    let (made, unmade, pages, placed) = match folded {
        Ok((made, pages, placed)) => (Some(made), None, pages, placed),
        Err(unmade) => (None, Some(unmade.to_owned()), Vec::new(), Vec::new()),
    };
    let stored = Stored { format: FORMAT, index: digest.clone(), unmarked, made, unmade: unmade.clone(), pages, placed };
    let text = serde_json::to_vec(&stored).map_err(|error| fail(error.to_string()))?;
    let written = format!("{path}.{}", std::process::id());
    std::fs::write(&written, text)
        .and_then(|()| std::fs::rename(&written, &path))
        .map_err(|error| fail(format!("{path} was not written: {error}")))?;
    crate::orient_map_shipped::write(index, &digest, &read.shipped, &read.catalogued).map_err(fail)?;
    // The head goes last: until it names these pages, no keep stands on them.
    let (base, rows) = match snapshot.as_ref().zip(based(&chain)) {
        Some((snapshot, (base, at))) => match rows(&layers_read, at, snapshot) {
            Some(rows) => (Some(base), rows),
            None => (None, Vec::new()),
        },
        None => (None, Vec::new()),
    };
    let head = Head {
        format: FORMAT,
        index: digest.clone(),
        folded: digest,
        content,
        inputs,
        listed,
        paths: snapshot.as_ref().map(every_path),
        workspaces,
        unmarked,
        made,
        unmade: unmade.clone(),
        base,
        rows,
    };
    crate::orient_map_head::write(index, &head).map_err(fail)?;
    Ok(Some(OrientMapPrepared { map: made.map(Into::into), unmade, walked, unmarked, relisted, kept: false }))
}

/// The kept map, its head now naming the manifest whose bytes are `manifest`,
/// with `rows` for the working layer when they moved. The manifest is held
/// still while the head is written, so a reader sees a current map; `None`
/// when it moved again since it was read, and the map is folded.
fn rebound(index: &str, mut head: Head, manifest: &[u8], rows: Option<Vec<(String, String)>>, walked: bool, relisted: bool) -> Result<Option<OrientMapPrepared>, String> {
    let digest = crate::help_store::graph_digest(manifest);
    if head.index != digest || rows.is_some() {
        // An index that moved since it was read is folded again, as the questions are.
        let Some(_source) = crate::log::Locked::at(index, crate::log::Over::Digest(&digest)).map_err(|error| error.to_string())? else {
            return Ok(None);
        };
        head.index = digest;
        if let Some(rows) = rows {
            head.rows = rows;
        }
        crate::orient_map_head::write(index, &head)?;
    }
    Ok(Some(OrientMapPrepared { map: head.made.map(Into::into), unmade: head.unmade, walked, unmarked: head.unmarked, relisted, kept: true }))
}

/// The digests of the chain's base segments and how many there are, when
/// every segment the manifest names was read.
fn based(chain: &Chain) -> Option<(Vec<String>, usize)> {
    let at = chain.references.len().checked_sub(chain.working)?;
    (chain.dropped == 0 && chain.segments.len() == chain.references.len())
        .then(|| (chain.references[..at].iter().map(|reference| reference.digest.clone()).collect(), at))
}

/// Whether git lists `path` as a file.
fn listed_file(snapshot: &Listed, path: &str) -> bool {
    matches!(snapshot.files.spelled(path), Some(crate::emitted::Entry::File | crate::emitted::Entry::Linked))
}

/// Every file the working layers from `at` on name, with what the map reads of it.
fn rows(layers: &[Layer], at: usize, snapshot: &Listed) -> Option<Vec<(String, String)>> {
    let files = crate::orient_map_rows::working(layers, at)?;
    Some(files.into_par_iter().map(|file| {
        let row = crate::orient_map_rows::row(layers, &file, listed_file(snapshot, &file));
        (file, row)
    }).collect())
}

/// sha256 over every path git listed, so a file whose listing moved outside
/// the working layer folds the map again.
fn every_path(snapshot: &Listed) -> String {
    let mut digest = Sha256::new();
    for path in snapshot.paths {
        digest.update(path.as_bytes());
        digest.update([0]);
    }
    hex(&digest.finalize())
}

/// The rows of the chain's working layer, when the head's map was folded over
/// the same base and every file either working layer names reads as it did:
/// a file the head's rows name against its row there, and any other against
/// the base, which is what the head's fold read of it.
fn unchanged(head: &Head, chain: &Chain, layers: &[Layer], snapshot: &Listed) -> Option<Vec<(String, String)>> {
    let (base, at) = based(chain)?;
    if head.base.as_ref() != Some(&base) || head.paths.as_deref() != Some(every_path(snapshot).as_str()) {
        return None;
    }
    let now = rows(layers, at, snapshot)?;
    let before: HashMap<&str, &str> = head.rows.iter().map(|(file, row)| (file.as_str(), row.as_str())).collect();
    let named: HashSet<&str> = now.iter().map(|(file, _)| file.as_str()).collect();
    let based_row = |file: &str| crate::orient_map_rows::row(&layers[..at], file, listed_file(snapshot, file));
    let same = now.par_iter().all(|(file, row)| before.get(file.as_str()).map_or_else(|| based_row(file) == *row, |kept| kept == row))
        && head.rows.par_iter().filter(|(file, _)| !named.contains(file.as_str())).all(|(file, row)| based_row(file) == *row);
    same.then_some(now)
}

/// What a kept map is checked against.
struct Keep<'a> {
    index: &'a str,
    path: &'a str,
    checkout: &'a Path,
    snapshot: &'a Listed<'a>,
    listed: &'a Option<String>,
    workspaces: bool,
    configured: &'a str,
    env: &'a str,
}

impl Keep<'_> {
    /// The head of the kept map, when its pages are the ones it names and
    /// every input its fold read outside the source facts stands.
    fn head(&self) -> Result<Option<Head>, String> {
        let Some(head) = crate::orient_map_head::read(self.index)? else { return Ok(None) };
        let Some(inputs) = &head.inputs else { return Ok(None) };
        let same = head.listed == *self.listed && head.workspaces == self.workspaces && inputs.tsconfig == self.configured && inputs.env == self.env;
        let pages = crate::orient_map_head::opens_with(self.path, &format!("\"format\":{FORMAT},"), "index", &head.folded);
        if !same || !pages || !crate::orient_map_shipped::kept(self.index, &head.folded) || !self.stands(inputs) {
            return Ok(None);
        }
        Ok(Some(head))
    }

    /// Whether git's listing answers each question as it did, and the disk holds what was read.
    fn stands(&self, inputs: &Inputs) -> bool {
        let view = Emitted::listed(self.checkout, Some(Arc::clone(&self.snapshot.files)));
        let answered = inputs.listed.par_iter().all(|asked| {
            // A spelling is already the listing's own, from its root.
            let at = if asked.question == 's' { PathBuf::from(&asked.path) } else { self.checkout.join(&asked.path) };
            view.answer(&at, asked.question).as_deref() == Some(asked.answer.as_str())
        });
        answered && publication_inputs::all_hold(self.checkout, &inputs.disk)
    }
}
