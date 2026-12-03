//! Keep the map while what it was folded from stands, checked before any
//! segment is read; fold it again otherwise, noting what the fold read.
// compass: variance-authority.reach.relations

use std::path::{Path, PathBuf};

use rayon::prelude::*;

use super::*;
use crate::publication_inputs::{self, Look, Seen};

/// Fold the index at `index` into the code map and write it beside the index.
/// When there is no package to fold, what is written beside the index is why,
/// so a question is answered with the reason rather than with a map left from
/// before. A kept map whose source facts, manifests and every other input its
/// fold read still stand is kept as it is, so an index with nothing changed
/// costs no fold and reads no segment.
pub(super) fn prepare(root: &str, index: &str, snapshot: Option<Listed>, relisted: bool, workspaces: bool, tsconfig: Tsconfig) -> napi::Result<Option<OrientMapPrepared>> {
    // The reason alone: the caller says what was not prepared.
    let fail = napi::Error::from_reason;
    let path = map_path(index);
    let walked = snapshot.is_none();
    let listed = snapshot.as_ref().and_then(listing);
    let checkout = crate::resolve::checkout_root(Path::new(root));
    let configured = format!("{tsconfig:?}");
    let env = publication_inputs::env();
    if let (Some(snapshot), Some(_)) = (snapshot.as_ref(), listed.as_ref()) {
        let manifest = match std::fs::read(index) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(fail(format!("{index} did not read: {error}"))),
        };
        let kept = Keep { index, path: &path, checkout: &checkout, snapshot, listed: &listed, workspaces, configured: &configured, env: &env };
        if let Some(made) = kept.made(&manifest).map_err(fail)? {
            return Ok(Some(OrientMapPrepared { map: made.made.map(Into::into), unmade: made.unmade, walked, unmarked: made.unmarked, relisted, kept: true }));
        }
    }
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let digest = crate::help_store::graph_digest(chain.published());
    let content = crate::index_chain::content_identity(chain.published());
    let layers_read: Vec<Layer> = chain.segments.iter().enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<_, _>>().map_err(fail)?;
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
    let stored = match folded {
        Ok((made, pages, placed)) => Stored { format: FORMAT, index: digest, content, inputs, listed, workspaces, unmarked, made: Some(made), unmade: None, pages, placed },
        Err(unmade) => {
            Stored { format: FORMAT, index: digest, content, inputs, listed, workspaces, unmarked, made: None, unmade: Some(unmade.to_owned()), pages: Vec::new(), placed: Vec::new() }
        }
    };
    let text = serde_json::to_vec(&stored).map_err(|error| fail(error.to_string()))?;
    let written = format!("{path}.{}", std::process::id());
    std::fs::write(&written, text)
        .and_then(|()| std::fs::rename(&written, &path))
        .map_err(|error| fail(format!("{path} was not written: {error}")))?;
    crate::orient_map_shipped::write(index, &stored.index, &read.shipped, &read.catalogued).map_err(fail)?;
    Ok(Some(OrientMapPrepared { map: stored.made.map(Into::into), unmade: stored.unmade, walked, unmarked, relisted, kept: false }))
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
    /// The kept map, when the manifest whose bytes are `manifest` holds the
    /// source facts it was folded from and every other input its fold read
    /// stands. Provenance is bound to these bytes, so a reader sees a current map.
    fn made(&self, manifest: &[u8]) -> Result<Option<Kept>, String> {
        let Some(bytes) = kept_bytes(self.path)? else { return Ok(None) };
        let Ok(kept) = serde_json::from_slice::<Kept>(&bytes) else { return Ok(None) };
        let Some(inputs) = &kept.inputs else { return Ok(None) };
        let content = crate::index_chain::content_identity(manifest);
        let same = content.is_some() && kept.content == content && kept.listed == *self.listed && kept.workspaces == self.workspaces
            && inputs.tsconfig == self.configured && inputs.env == self.env;
        if !same || !crate::orient_map_shipped::kept(self.index, &kept.index) || !self.stands(inputs) {
            return Ok(None);
        }
        let digest = crate::help_store::graph_digest(manifest);
        if kept.index != digest {
            // An index that moved since it was read is folded again, as the questions are.
            let Some(_source) = crate::log::Locked::at(self.index, crate::log::Over::Digest(&digest)).map_err(|error| error.to_string())? else {
                return Ok(None);
            };
            let mut stored: Stored = serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
            let shipped = crate::orient_map_shipped::orient_shipped(self.index.to_owned()).map_err(|error| error.to_string())?.ok_or("the map's file list disappeared")?;
            stored.index = digest.clone();
            let text = serde_json::to_vec(&stored).map_err(|error| error.to_string())?;
            crate::orient_map_shipped::write(self.index, &digest, &shipped.files, shipped.catalogued.as_deref().unwrap_or(&[]))?;
            crate::journey_output::replace(self.path, &text)?;
        }
        Ok(Some(kept))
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
