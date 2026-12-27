//! The tests a change's files are charged to, read against the record.

// compass: variance-authority.reach

use std::collections::HashSet;

use super::super::{patch, Read, Reading, Unread};
use super::{regions, rowless, Snapshot};
use crate::order::code_unit;
use crate::record_coverage::{Coverage, Text};

pub(super) struct Charged<'a, 'r> {
    pub(super) state: regions::Selection<'a, 'r>,
    pub(super) readings: Vec<Reading>,
    pub(super) stale: Vec<String>,
    pub(super) unread: Vec<String>,
    /// Those a suite that declines relations leaves to nothing.
    pub(super) declined: Vec<String>,
}

/// Charge `files`: all of the change since the record, or one side's part of
/// it. `proven` says whether a text is the one those rows were recorded from.
pub(super) fn charged<'a, 'r>(
    held: &Snapshot,
    coverage: &'r Coverage,
    dictionary: &'a Text<'r>,
    known: &rowless::Held<'r>,
    proven: &dyn Fn(&[usize], &str) -> bool,
    files: &'r [patch::File<'_>],
) -> Option<Charged<'a, 'r>> {
    let tree = known.tree;
    let mut state = regions::Selection::new(coverage, dictionary);
    let (mut readings, mut stale) = (Vec::new(), Vec::new());
    let (mut rowed, mut wholes) = (HashSet::new(), rowless::Wholes::new());
    for file in files {
        let name = file.change.file.as_str();
        let rows = known.rows(name);
        if rows.is_empty() {
            // No one text holds a part, so its importers answer for it.
            if file.part.is_some() {
                continue;
            }
            if held.declines {
                continue;
            }
            // Edited again since a run held it: the diff from the commit is not what that
            // run lacks, so it is not read, and its importers answer for it.
            if known.moved.contains(name) {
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
            continue;
        }
        if let Some(layer) = known.layers.get(name) {
            // A side's lines are the commit's, not the kept text's.
            if part.is_some() {
                return None;
            }
            let reading = match &layer.moved {
                Some(moved) => known.measured(moved, layer.text, &mut state, &mut wholes)?,
                None => Read::ran_over(),
            };
            readings.push(Reading { file: name.to_owned(), reading });
            continue;
        }
        let proof = known.committed(name).filter(|before| proven(rows, before));
        if let (Some(_), Some(_)) = (&proof, part) {
            state.charge(tree, file, rows, &Read::Unread { unread: Unread::Hunk })?;
        } else if let Some(before) = &proof {
            readings.push(Reading { file: name.to_owned(), reading: known.measured(file, before, &mut state, &mut wholes)? });
        } else {
            state.charge_whole(tree, name, rows)?;
            stale.push(name.to_owned());
        }
    }
    stale.sort_unstable_by(|left, right| code_unit(left, right));
    let mut changed: Vec<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    changed.sort_unstable_by(|left, right| code_unit(left, right));
    let unread = known.importers(&changed, &rowed, &mut state, &wholes, &mut readings)?;
    let (unread, declined) = if held.declines { (Vec::new(), unread) } else { (unread, Vec::new()) };
    if held.by_file {
        let reach = tree.reach(changed.iter().copied());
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
