//! The tests a change's files are charged to, read against the record.

// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};

use super::super::{patch, Read, Reading, Unread};
use super::{regions, rowless, Snapshot};
use crate::order::code_unit;
use crate::read_any::{language_of, Language};
use crate::record_coverage::{Coverage, Text};
use crate::side_effects::lands_nowhere;

pub(super) struct Charged<'a, 'r> {
    pub(super) state: regions::Selection<'a, 'r>,
    pub(super) readings: Vec<Reading>,
    pub(super) stale: Vec<String>,
    pub(super) unread: Vec<String>,
    /// Those a suite that declines relations leaves to nothing.
    pub(super) declined: Vec<String>,
}

impl Charged<'_, '_> {
    /// The files `known` holds a row of whose functions the change edited, where it charged no test.
    pub(super) fn unentered(&self, known: &rowless::Held<'_>) -> Vec<String> {
        if self.state.tests().next().is_some() {
            return Vec::new();
        }
        let edited = |one: &&Reading| matches!(&one.reading, Read::Compared { verdict, .. } if verdict == "bodies");
        self.readings.iter().filter(edited).map(|one| one.file.clone()).filter(|file| !known.rows(file).is_empty()).collect()
    }
}

/// Charge `files`: all of the change since the record, or one side's part of
/// it, with those the suite ignores in `ignored`. `proven` says whether a text is the one those rows were recorded from.
pub(super) fn charged<'a, 'r>(
    held: &Snapshot,
    coverage: &'r Coverage,
    dictionary: &'a Text<'r>,
    known: &rowless::Held<'r>,
    proven: &dyn Fn(&[usize], &str) -> bool,
    files: &'r [patch::File<'_>],
    ignored: &'r [String],
) -> Option<Charged<'a, 'r>> {
    let tree = known.tree;
    let mut state = regions::Selection::new(coverage, dictionary, held.function_use);
    let (mut readings, mut stale) = (Vec::new(), Vec::new());
    let (mut rowed, mut wholes) = (HashSet::new(), rowless::Wholes::new());
    for file in files {
        let name = file.change.file.as_str();
        let rows = known.rows(name);
        let built = known.built(name);
        let charge_built = |state: &mut regions::Selection<'a, 'r>| {
            known.built.names(name).iter().try_for_each(|name| state.charge_whole(tree, name, known.rows(name)))
        };
        if rows.is_empty() && !built.is_empty() {
            charge_built(&mut state)?;
            readings.push(Reading { file: name.to_owned(), reading: Read::Unread { unread: Unread::Source } });
            rowed.insert(name);
            continue;
        }
        if rows.is_empty() {
            // No one text holds a part, so its importers answer for it.
            if file.part.is_some() || held.declines {
                continue;
            }
            if let Some((reading, answered)) = known.read(file, &mut state, &mut wholes)? {
                readings.push(Reading { file: name.to_owned(), reading });
                if answered {
                    rowed.insert(name);
                }
            }
            continue;
        }
        rowed.insert(name);
        let part = file.part.as_ref();
        if held.file_use || held.by_file || part.is_some_and(Vec::is_empty) {
            state.charge_whole(tree, name, rows)?;
            charge_built(&mut state)?;
            continue;
        }
        let proof = known.committed(name).filter(|before| proven(rows, before));
        if let (Some(_), Some(_)) = (&proof, part) {
            state.charge(tree, file, rows, &Read::Unread { unread: Unread::Hunk })?;
            charge_built(&mut state)?;
        } else if let Some(before) = &proof {
            let reading = known.measured(file, before, &mut state, &mut wholes)?;
            if !matches!(&reading, Read::Compared { verdict, .. } if verdict == "none") {
                charge_built(&mut state)?;
            }
            readings.push(Reading { file: name.to_owned(), reading });
        } else {
            state.charge_whole(tree, name, rows)?;
            charge_built(&mut state)?;
            stale.push(name.to_owned());
        }
    }
    stale.sort_unstable_by(|left, right| code_unit(left, right));
    let mut changed: Vec<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    changed.sort_unstable_by(|left, right| code_unit(left, right));
    let unread = known.importers(&changed, ignored, &rowed, &mut state, &wholes, &mut readings)?;
    let (unread, declined) = if held.declines { (Vec::new(), unread) } else { (unread, Vec::new()) };
    if held.by_file {
        let reach = if held.by_name { tree.reach_by_name(&changed, &moved(known, files)) } else { tree.reach(changed.iter().copied()) };
        for (test, id) in coverage.test_path.iter().enumerate() {
            let path = dictionary.at(*id);
            if reach.holds(path) {
                let trail = reach.trail(path).into_iter().map(str::to_owned).collect();
                state.pick(test as u32, regions::Reason::Importer { trail });
            }
        }
    }
    Some(Charged { state, readings, stale, unread, declined })
}

/// The exports each file's change moved. A file whose two texts are not both
/// at hand, that is no module, or whose loading may have changed for every
/// importer, is left out and carried whole: its package declares that it, or what
/// a source it starts or stops naming loads, does something on load, or such a
/// source lands nowhere, as one the change deleted does.
fn moved<'f>(known: &rowless::Held<'_>, files: &'f [patch::File<'_>]) -> HashMap<&'f str, Vec<String>> {
    let modules = files.iter().filter(|file| {
        file.part.is_none() && !file.ranges().is_empty() && language_of(&file.change.file) == Some(Language::Module)
    });
    modules.filter_map(|file| {
        let name = file.change.file.as_str();
        let before = known.committed(name)?;
        let after = file.applied(&before)?;
        let verdict = crate::module_verdict::classified(name, &before, &after)?;
        let moved = verdict.moved?;
        let loads = verdict.kind != "none"
            && (lands_nowhere(known.root, name, &verdict.imported, known.tsconfig.clone())
                || !rowless::effects(known.root, known.tree, known.tsconfig.clone(), name, verdict.imported).is_empty());
        (!loads).then_some((name, moved))
    }).collect()
}
