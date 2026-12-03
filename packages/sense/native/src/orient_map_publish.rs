//! Validate independent inputs before reusing map answers, then bind provenance.
// compass: variance-authority.reach.relations

use super::*;

/// Fold the index at `index` into the code map and write it beside the index.
/// When there is no package to fold, what is written beside the index is why,
/// so a question is answered with the reason rather than with a map left from
/// before. A kept map folded from this index and these manifests is kept as
/// it is, so an index with nothing changed costs no fold.
pub(super) fn prepare(root: &str, index: &str, snapshot: Option<Listed>, relisted: bool, workspaces: bool, tsconfig: Tsconfig) -> napi::Result<Option<OrientMapPrepared>> {
    // The reason alone: the caller says what was not prepared.
    let fail = napi::Error::from_reason;
    let path = map_path(index);
    let walked = snapshot.is_none();
    let listed = snapshot.as_ref().and_then(listing);
    let Some(chain) = read_chain(index).map_err(fail)? else { return Ok(None) };
    let digest = crate::help_store::graph_digest(chain.published());
    let content = crate::index_chain::content_identity(chain.published());
    let layers_read: Vec<Layer> = chain.segments.iter().enumerate()
        .map(|(at, bytes)| Layer::open(bytes).map_err(|error| format!("segment {at}: {error}")))
        .collect::<Result<_, _>>().map_err(fail)?;
    let emitted = Emitted::listed(&crate::resolve::checkout_root(std::path::Path::new(root)), snapshot.as_ref().map(|snapshot| Arc::clone(&snapshot.files)));
    let resolvers = Resolvers::over(tsconfig, None, emitted);
    // Ask Git for effective marks, including info/attributes and attributesFile.
    // Re-resolve the actual entries rather than guessing which config files matter.
    let beside;
    let paths = match snapshot.as_ref() {
        Some(snapshot) => snapshot.paths,
        None => { beside = crate::orient_map_read::beside(root, crate::chain_lookup::fold(&layers_read).keys().copied()); &beside }
    };
    let (start, marks) = std::thread::scope(|scope| {
        let marks = scope.spawn(|| snapshot.as_ref().and_then(|_| crate::git::git(root,
            &["ls-files", "-z", ":(attr:linguist-generated)", ":(attr:linguist-vendored)"], None)));
        let start = crate::orient_map_inputs::start(root, &layers_read, paths, &resolvers);
        (start, marks.join().ok().flatten())
    });
    let inputs = marks.as_deref().map(|marks| start.identity(marks));
    // Equivalent source facts avoid a fold; provenance still names the current
    // physical manifest, so readers can detect an unfinished publication.
    if listed.is_some() {
        let bytes = kept_bytes(&path).map_err(fail)?;
        let kept = bytes.as_deref().and_then(|bytes| serde_json::from_slice::<Kept>(bytes).ok());

        let kept = kept.filter(|kept| content.as_deref().is_some_and(|source| kept.content.as_deref() == Some(source))
            && inputs.as_deref().is_some_and(|inputs| kept.inputs.as_deref() == Some(inputs))
            && kept.listed == listed && kept.workspaces == workspaces && crate::orient_map_shipped::kept(index, &kept.index));
        if let Some(kept) = kept {
            if kept.index != digest {
                let lock = std::fs::File::options().create(true).truncate(false).write(true).open(format!("{index}.lock")).map_err(|error| fail(error.to_string()))?;
                lock.lock().map_err(|error| fail(error.to_string()))?;
                if manifest_digest(index).as_deref() != Some(&digest) { return Err(fail("the source index moved while rebinding the map".to_owned())); }
                let mut stored: Stored = serde_json::from_slice(bytes.as_deref().unwrap()).map_err(|error| fail(error.to_string()))?;
                let shipped = crate::orient_map_shipped::orient_shipped(index.to_owned())?.ok_or_else(|| fail("the map's file list disappeared".to_owned()))?;
                stored.index = digest.clone();
                let text = serde_json::to_vec(&stored).map_err(|error| fail(error.to_string()))?;
                crate::orient_map_shipped::write(index, &digest, &shipped.files, shipped.catalogued.as_deref().unwrap_or(&[])).map_err(fail)?;
                crate::journey_output::replace(&path, &text).map_err(fail)?;
            }
            return Ok(Some(OrientMapPrepared { map: kept.made.map(Into::into), unmade: kept.unmade, walked, unmarked: kept.unmarked, relisted, kept: true }));
        }
    }
    let unmarked = !walked && marks.is_none();
    let read = crate::orient_map_read::finish(&layers_read, start, || marks.unwrap_or_default()
        .split(|&byte| byte == 0).filter(|path| !path.is_empty())
        .map(|path| String::from_utf8_lossy(path).into_owned()).collect());
    let (folded, ()) = rayon::join(|| fold(&read, workspaces), || drop(resolvers));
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

