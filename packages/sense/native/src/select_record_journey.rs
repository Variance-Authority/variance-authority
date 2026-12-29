//! Selection from a journey file, which says what each test entered and names no commit.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::path::Path;

use super::super::{patch, source, Read, Reading, Unread};
use super::{install, local::LocalEntries, regions::Selected, render, resting, rowless, Request, Snapshot};
use super::unmeasured::{unparsed, unsince, Answered};
use crate::journey_columns::FileFrame;
use crate::journey_query::JourneyChange;
use crate::journey_select;
use crate::module_verdict::classified;
use crate::order::code_unit;
use crate::read_any::{language_of, Language};
use crate::source_query::RuntimeTree;

pub(super) fn is(record: &FileFrame) -> bool {
    record.version == crate::record_layout::LAYOUT.cases.format && record.columns.iter().any(|column| column.name == "tests.id")
}

pub(super) fn answer(root: &Path, request: &Request<'_>, held: &Snapshot, at: &str, mut record: FileFrame) -> Option<Answered> {
    // It records no imports to count hops by.
    if request.leg.is_some() {
        return None;
    }
    let mut unwritten = None;
    let text = match (request.patch, request.since) {
        (Some(patch), None) => patch.to_owned(),
        (None, Some(since)) => {
            let Some(base) = super::mainline_fork::said(root.to_str()?, &["merge-base", "--end-of-options", since, "HEAD"]) else {
                return Some(unsince(since));
            };
            let now = source::Worktree::take(root, request.no_git)?;
            unwritten = now.beside();
            now.diff(&base, None)?
        }
        _ => return None,
    };
    let Some(mut files) = patch::changes(&text) else { return Some(unparsed()) };
    let mut ignored: Vec<String> = files.extract_if(.., |file| held.ignores(&file.change.file)).map(|file| file.change.file).collect();
    sort(&mut ignored);
    let names: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let tree = source::refresh(root, request.no_git, held.tsconfig.clone(), &names)?;
    let installed = install::since(root, request.since, &tree, &mut files)?;
    let mut notes: Vec<String> = request.source.map(str::to_owned).into_iter().chain(unwritten).collect();
    let named: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let changed: HashSet<&str> = named.iter().map(String::as_str).collect();
    let rests = render::Rests { at, commit: None, format: request.format, job: held.job, leg: None, changed: &changed };
    if held.job && installed.doubts(None) {
        return render::no_install(&rests, &installed.unknown[0].why, &notes).map(Ok);
    }
    let mut declared = Vec::new();
    if let Some((reason, paths)) = resting(root, &tree, &held.before, held.suite.as_deref(), ("this diff", &changed), &mut declared) {
        return render::before(&rests, &reason, &paths, &[notes, declared, installed.says].concat(), None).map(Ok);
    }
    notes.extend(installed.notes(false));
    notes.extend(declared);
    notes.extend(installed.says.iter().cloned());

    let (changes, mut readings) = read(root.to_str()?, &tree, held, files)?;
    let readers = tree.declared_readers(changes.iter().map(|change| change.file.as_str()).chain(ignored.iter().map(String::as_str)));
    let mut picked = journey_select::select_lines(at, record.whole().ok()?, &changes, &tree, held.declines, &readers).ok()?;
    picked.unread.retain(|file| !installed.read.contains(file));
    picked.unread.extend(installed.unplaced);
    for files in [&mut picked.whole, &mut picked.entered, &mut picked.unread, &mut picked.declined] {
        sort(files);
    }
    readings.retain(|reading| !picked.declined.contains(&reading.file));
    let told = render::Told {
        at,
        commit: None,
        format: request.format,
        job: held.job,
        tree: &tree,
        changed: &changed,
        notes,
        readings,
        stale: Vec::new(),
        unread: picked.unread,
        install: None,
        declined: held.declines.then_some(picked.declined),
        ignored: held.ignore.is_some().then_some(ignored),
        own: None,
        local: &LocalEntries::default(),
        leg: None,
        stands: false,
    };
    let entered = picked.entered.iter().map(|test| Selected { test, via: Vec::new() }).collect();
    render::answer(told, (picked.whole.iter().map(String::as_str).collect(), Vec::new(), entered)).map(Ok)
}

fn sort(files: &mut Vec<String>) {
    files.sort_unstable_by(|a, b| code_unit(a, b));
    files.dedup();
}

/// What moved in each changed module, read from the text its patch names as the one before.
fn read(root: &str, tree: &RuntimeTree, held: &Snapshot, files: Vec<patch::File<'_>>) -> Option<(Vec<JourneyChange>, Vec<Reading>)> {
    let ids: Vec<_> = files.iter().filter_map(|file| file.preimage).collect();
    let blobs = if ids.is_empty() { Vec::new() } else { crate::commit_text::objects(root, &ids).ok()? };
    let mut blobs = blobs.into_iter();
    let mut changes = Vec::with_capacity(files.len());
    let mut readings = Vec::with_capacity(files.len());
    for mut file in files {
        let preimage = file.preimage.and_then(|_| blobs.next()?.ok());
        if file.change.ranges.is_empty() || language_of(&file.change.file) != Some(Language::Module) {
            changes.push(file.change);
            continue;
        }
        let name = &file.change.file;
        let reading = match preimage {
            None => Read::Unread { unread: Unread::Source },
            Some(bytes) => {
                let before = String::from_utf8_lossy(&bytes);
                match file.applied(&before).map(|after| classified(name, &before, &after)) {
                    None => Read::Unread { unread: Unread::Hunk },
                    Some(None) => Read::Unread { unread: Unread::Parse },
                    Some(Some(moved)) => {
                        let effects = if moved.kind == "bodies" {
                            rowless::effects(root, tree, rowless::spelled(&held.tsconfig), name, moved.imported)
                        } else {
                            Vec::new()
                        };
                        // A module that starts to run another's side effects is read as loaded anew.
                        let (verdict, names) = if effects.is_empty() { (moved.kind, moved.names) } else { ("load".to_owned(), Vec::new()) };
                        file.change.read = matches!(verdict.as_str(), "none" | "bodies").then(|| verdict.clone());
                        Read::Compared { verdict, names, effects, unseen: None }
                    }
                }
            }
        };
        readings.push(Reading { file: file.change.file.clone(), reading });
        changes.push(file.change);
    }
    Some((changes, readings))
}
