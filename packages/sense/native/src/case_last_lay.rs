//! What a run's lay says of the run itself: its last-run section and the
//! before layer that section dates, worked out from the sections the record
//! held, beside the index in the one job that lays it.

use std::collections::{BTreeMap, HashMap};

use rustc_hash::FxHashSet;

use crate::journey::case_layer::{layer_before, Layers};
use crate::case_shard;
use crate::journey_columns;
use crate::record_attempts::case_count;
use crate::record_layout::LAYOUT;
use crate::record_parts::{self, Cases, Last, Reference};

/// The run, and what the record held of the runs before it.
pub(crate) struct Given {
    /// The last-run section the record held.
    pub prior: Option<Vec<u8>>,
    /// The before layer the record held.
    pub before: Option<Vec<u8>>,
    pub commit: Option<String>,
    /// The commit the record's snapshot stands at, which dates its cases when no run is named.
    pub stands: Option<String>,
    /// When the run is laid.
    pub at: String,
    /// The text the snapshot names each module of the record's index at.
    pub texts: Option<HashMap<String, String>>,
}

/// The sections a lay writes beside the index: the last run, and the before layer when there is one.
pub(crate) struct Laid {
    pub last: Vec<u8>,
    pub before: Option<Vec<u8>>,
}

/// The run the record names last. A section this build cannot read, or one
/// that names a row its index does not hold, names no run.
fn prior_of(section: Option<&[u8]>, index: Option<&[u8]>) -> Option<Last> {
    let last = record_parts::read_last(section?).ok()?;
    let named = last.cases.last_row();
    let held = named.is_none_or(|row| index.and_then(|index| case_count(journey_columns::recorded_cases_in(index)).ok()).is_some_and(|rows| (row as usize) < rows));
    held.then_some(last)
}

/// The file of every module `index` holds; `None` when it is not spelled as sets.
fn modules_of(index: &[u8]) -> Result<Option<Vec<String>>, String> {
    let (version, columns) = journey_columns::decode_wanted(index, &["strings.blob", "strings.off", "modules.file"])?;
    if version != LAYOUT.cases.format && version != LAYOUT.cases.loaded_sets {
        return Ok(None);
    }
    let strings = case_shard::strings(&columns)?;
    columns.words("modules.file")?.into_iter().map(|file| case_shard::string(&strings, file).map(str::to_owned)).collect::<Result<_, _>>().map(Some)
}

/// The text each module of `before` was cut from: the snapshot's for a module
/// this run retired, since `before` takes its regions from there, and what the
/// earlier runs at this commit named, `kept`, for the rest. `None` when neither
/// names a text. A module the lay left `unlined` names none, whichever run
/// retired it: its regions stand at another text than either names.
fn texts_of(before: Vec<String>, layers: &Layers, cut: Option<&HashMap<String, String>>, kept: Option<&BTreeMap<String, String>>) -> Option<BTreeMap<String, String>> {
    if cut.is_none() && kept.is_none() {
        return None;
    }
    let retired: FxHashSet<&str> = layers.before_modules.iter().map(String::as_str).collect();
    let unlined: FxHashSet<&str> = layers.unlined.iter().map(String::as_str).collect();
    Some(before.into_iter().filter(|file| !unlined.contains(file.as_str())).filter_map(|file| {
        let text = if retired.contains(file.as_str()) { cut?.get(&file) } else { kept?.get(&file) }?.clone();
        Some((file, text))
    }).collect())
}

/// The cases the run ran, as rows of the index laid: `ran`'s where the caller
/// names them, since the run's index may hold ones it only carried, and every
/// case of the run otherwise. A case the index retired keeps its id.
fn cases_of(layers: &Layers, ran: Option<&FxHashSet<String>>) -> Cases {
    let rows: HashMap<&str, u32> = layers.cases.iter().enumerate().map(|(row, id)| (id.as_str(), row as u32)).collect();
    let reference = |id: &String| rows.get(id.as_str()).map_or_else(|| Reference::Id(id.clone()), |row| Reference::Row(*row));
    let references = match ran {
        Some(ran) => layers.cases.iter().filter(|id| ran.contains(*id)).map(reference).collect(),
        None => layers.last.iter().map(reference).collect(),
    };
    Cases::Rows { references }
}

/// The sections `layers`, a run of the files `ran` laid over the index
/// `previous`, leaves beside the index. A run at the commit the last one was
/// made at is one more invocation of the same suite, so what the runs before
/// it retired stays under what this one retired.
pub(crate) fn lay(given: Given, previous: Option<&[u8]>, layers: &mut Layers, ran: &FxHashSet<String>, cases: Option<&FxHashSet<String>>) -> Result<Laid, String> {
    let retired = layers.before.take();
    let unbegun = retired.is_none();
    let prior = prior_of(given.prior.as_deref(), previous);
    let dated = match &prior {
        None => given.stands,
        Some(prior) => prior.commit.clone(),
    };
    let again = prior.filter(|prior| prior.commit.is_some() && prior.commit == given.commit);
    // FIXME: a run at the same commit — a second local invocation, or a second
    // landing — has only the index the earlier run laid, whose modules that run
    // recorded are cut to this commit's text, so its before of them is not the
    // base's. `before_texts` names that text, and a reader leaves those modules
    // unmeasured rather than compare them; keeping the base's cut of every
    // module would keep a second index.
    let before = if again.is_some() { layer_before(given.before.as_deref(), retired.as_deref(), ran.clone())? } else { retired };
    let modules = match &before {
        None => None,
        Some(before) if again.is_some() => modules_of(before)?,
        Some(_) => Some(layers.before_modules.clone()),
    };
    let before_texts = modules.and_then(|modules| texts_of(modules, layers, given.texts.as_ref(), again.as_ref().and_then(|prior| prior.before_texts.as_ref())));
    let held: FxHashSet<&str> = again.iter().flat_map(|prior| &prior.files).map(String::as_str).collect();
    let dated = match &again {
        None => dated,
        // A file run again at this commit has this commit's own cases as its before.
        Some(prior) => if ran.iter().any(|file| held.contains(file.as_str())) { None } else { prior.before.clone() },
    };
    // A file laid over no index has no base; running it again at this commit
    // retires this commit's own cases of it, which are then its base. When the
    // index began at this commit, a file none of its runs ran before — the next
    // shard's — has none either, however many of the others have run again.
    let began = again.as_ref().is_some_and(|prior| prior.began == Some(true));
    let still = again.iter().flat_map(|prior| prior.unbased.iter().flatten()).filter(|file| !ran.contains(*file));
    let unbased = record_parts::sorted(still.chain(ran.iter().filter(|file| unbegun || (began && !held.contains(file.as_str())))).cloned());
    let last = Last {
        commit: given.commit,
        before: before.as_ref().and(dated),
        at: given.at,
        files: record_parts::sorted(again.iter().flat_map(|prior| &prior.files).chain(ran).cloned()),
        unbased: (!unbased.is_empty()).then_some(unbased),
        before_texts,
        began: (unbegun || began).then_some(true),
        cases: cases_of(layers, cases),
    };
    Ok(Laid { last: record_parts::written(&last)?, before })
}

#[cfg(test)]
#[path = "case_last_lay_tests.rs"]
mod tests;
