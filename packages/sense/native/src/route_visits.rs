//! The page paths the recorded cases of a checkout visited, over every
//! recording its configuration declares.

// compass: variance-authority.reach.crossings

use std::collections::BTreeMap;
use std::path::Path;

use serde_json::Value;

use crate::case_shard::{label, string, strings};
use crate::checkout_layers::Layers;
use crate::journey_columns::FileFrame;
use crate::record_layout::LAYOUT;
use crate::recordings::{recordings, UNFOLLOWED};

/// What the recordings hold of the paths cases visited.
#[derive(Default)]
pub(crate) struct Visited {
    /// Each case that kept its paths, as `file > name` and its id where that says more, in code-unit order.
    pub(crate) cases: Vec<String>,
    /// Each path visited, and the rows of `cases` that were on it.
    pub(crate) paths: BTreeMap<String, Vec<usize>>,
    /// The cases recorded, and how many of them kept their paths, none visited included.
    pub(crate) total: usize,
    pub(crate) kept: usize,
    /// Why a recording gives nothing, a sentence each.
    pub(crate) unread: Vec<String>,
}

/// The cases of one recording, and each one's paths where it kept them.
struct Cases {
    total: usize,
    kept: Vec<(String, Vec<String>)>,
}

/// The cases the record at `file` holds, or `None` when it keeps none. The
/// names are decoded only where a case kept its paths.
fn cases(record: FileFrame) -> Result<Option<Cases>, String> {
    let held = &LAYOUT.cases;
    let Some(mut index) = record.frame(LAYOUT.coverage.part("index"))? else { return Ok(None) };
    if index.version != held.format && index.version != held.loaded_sets {
        return Err(format!("its cases are written in form {}, which this version does not read", index.version));
    }
    let ids = index.selected(&["tests.id"])?.take_words("tests.id")?;
    let total = ids.len();
    if !index.columns.iter().any(|column| column.name == held.visits) {
        return Ok(Some(Cases { total, kept: Vec::new() }));
    }
    let mut read = index.selected(&["strings.blob", "strings.off", "tests.file", "tests.name", held.visits.as_str(), held.visits_offsets.as_str()])?;
    let strings = strings(&read)?;
    let (files, names) = (read.take_words("tests.file")?, read.take_words("tests.name")?);
    let (bytes, offsets) = (read.take_bytes(&held.visits)?, read.take_words(&held.visits_offsets)?);
    if files.len() != total || names.len() != total || offsets.len() != total + 1 {
        return Err("its cases and their page paths do not line up".to_owned());
    }
    let mut kept = Vec::new();
    for (at, bounds) in offsets.windows(2).enumerate() {
        let row = bytes.get(bounds[0] as usize..bounds[1] as usize).ok_or("a case's page paths are out of bounds")?;
        if let Some(visits) = crate::case_visits::read(row)? {
            let (id, file, name) = (string(&strings, ids[at])?, string(&strings, files[at])?, string(&strings, names[at])?);
            kept.push((format!("{file} > {}", label(id, file, name)), visits.paths));
        }
    }
    Ok(Some(Cases { total, kept }))
}

/// The paths visited in every recording of the checkout at `root`.
pub(crate) fn visits(root: &Path, layers: &Layers, config: Option<&Value>) -> Visited {
    let mut visited = Visited::default();
    let Some(records) = recordings(layers, config) else {
        visited.unread.push(format!("The recorded runs were not read: {UNFOLLOWED}."));
        return visited;
    };
    let mut kept = Vec::new();
    for record in records {
        match FileFrame::open(&record.file).and_then(|file| file.map_or(Ok(None), cases)) {
            Ok(None) => {}
            Ok(Some(cases)) => {
                visited.total += cases.total;
                kept.extend(cases.kept);
            }
            Err(why) => {
                let at = record.file.strip_prefix(root).unwrap_or(&record.file).display();
                visited.unread.push(format!("The recording at {at} was not read: {}.", why.lines().next().unwrap_or_default()));
            }
        }
    }
    kept.sort_by(|a, b| crate::order::code_unit(&a.0, &b.0));
    visited.kept = kept.len();
    for (at, (case, paths)) in kept.into_iter().enumerate() {
        for path in paths {
            let on = visited.paths.entry(path).or_default();
            if on.last() != Some(&at) {
                on.push(at);
            }
        }
        visited.cases.push(case);
    }
    visited
}
