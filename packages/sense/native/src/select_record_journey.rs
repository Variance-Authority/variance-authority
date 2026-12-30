//! Selection from a journey file, which says what each test entered and names no commit.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::io::{BufRead, BufReader};
use std::path::Path;

use super::super::{patch, source, Read, Reading, Unread};
use super::{install, local::LocalEntries, regions::Selected, render, resting, rowless, Request, Snapshot};
use super::unmeasured::{unindexed, unparsed, unsince, Answered};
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

/// Old row journals and foreign JSON use the existing converter before selection.
pub(in crate::cli) fn legacy_journey(path: &Path) -> bool {
    if let Ok(Some(record)) = FileFrame::open(path) {
        return !is(&record) && record.columns.iter().any(|column| column.name == "tests.id");
    }
    let Ok(file) = std::fs::File::open(path) else { return false };
    let mut reader = BufReader::new(file);
    while let Ok(bytes) = reader.fill_buf() {
        if bytes.is_empty() {
            break;
        }
        let text = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
        if let Some(first) = text.iter().find(|byte| !byte.is_ascii_whitespace()) {
            return *first == b'{';
        }
        let consumed = bytes.len();
        reader.consume(consumed);
    }
    false
}

/// What a journey can be asked, including before conversion of an older encoding.
pub(in crate::cli) fn validate_journey(patch: Option<&str>, since: bool, at_distance: bool) -> Result<(), String> {
    if at_distance {
        return Err("`--at-distance` cuts the selection by import hops, and a journey file records no imports to count them by. Run without `--at-distance`, or select from the recorded suite.".to_owned());
    }
    if patch.is_none() && !since {
        return Err("a journey file names no commit, so the change has to be given: pass `--diff <patch>` (`-` reads stdin) or `--since <ref>`".to_owned());
    }
    patch.map_or(Ok(()), validate_journey_patch)
}

fn validate_journey_patch(patch: &str) -> Result<(), String> {
    let mut lines = patch.split(['\n', '\r', '\u{2028}', '\u{2029}']);
    if lines.clone().any(|line| line.starts_with("diff --git ")) {
        return Ok(());
    }
    let first = patch.trim_start_matches(crate::text_cut::blank).split('\n').next().unwrap_or_default();
    if lines.any(|line| line.starts_with("@@ ")) {
        return Err(format!("`--execution` reads the lines a change moved from the blobs `git diff` names on its `index` line, and the patch handed in is a plain unified diff, starting `{first}`, which names none. Hand in `git diff` of the change, committed or in the working tree."));
    }
    Err(format!("`--execution` selects by changed lines, and the change handed in is a list of paths, starting `{first}`. Hand in the patch — `git diff`, not `git diff --name-only`. A list of paths can only be answered by the import graph, and that is `variance reach`."))
}

pub(super) fn answer(root: &Path, request: &Request<'_>, held: &Snapshot, at: &str, waiting: &mut impl FnMut(&str), bytes: impl FnOnce() -> Result<Vec<u8>, String>) -> Option<Answered> {
    if let Err(why) = validate_journey(request.patch, request.since.is_some(), request.leg.is_some()) {
        return Some(Err(why));
    }
    let mut unwritten = None;
    let text = match request.patch {
        Some(patch) => patch.to_owned(),
        None => {
            let since = request.since?;
            let Some(base) = super::mainline_fork::said(root.to_str()?, &["merge-base", "--end-of-options", since, "HEAD"]) else {
                return Some(unsince(since));
            };
            let now = source::Worktree::take(root, request.no_git)?;
            unwritten = now.beside();
            let diff = now.diff(&base, None)?;
            if let Err(why) = validate_journey_patch(&diff) {
                return Some(Err(why));
            }
            diff
        }
    };
    let Some(mut files) = patch::changes(&text) else { return Some(unparsed()) };
    let index = held.layers.top.join("source-index.bin");
    if crate::cli::follow_ups::source_readied(&index, waiting).is_none() {
        return Some(unindexed(&index));
    }
    let names: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let source::Indexed { tree, stale } = source::read(root, request.no_git, held.tsconfig.clone(), &names)?;
    let base = request.since.filter(|_| request.patch.is_none());
    let installed = install::since(root, base, &tree, stale.as_deref(), &mut files)?;
    let mut ignored: Vec<String> = files.extract_if(.., |file| held.ignores(&file.change.file)).map(|file| file.change.file).collect();
    sort(&mut ignored);
    let mut notes: Vec<String> = request.source.map(str::to_owned).into_iter().chain(unwritten).collect();
    let named: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let changed: HashSet<&str> = named.iter().map(String::as_str).collect();
    let rests = render::Rests { at, commit: None, format: request.format, job: held.job, leg: None, changed: &changed, probes: None };
    if held.job && installed.doubts(None) {
        return render::no_install(&rests, &installed.unknown[0].why, &notes).map(Ok);
    }
    let mut declared = Vec::new();
    if let Some((reason, paths)) = resting(root, &tree, &held.before, held.suite.as_deref(), ("this diff", &changed), &mut declared) {
        return render::before(&rests, &reason, &paths, &[notes, declared].concat(), None).map(Ok);
    }
    notes.extend(installed.notes(false));
    notes.extend(declared);

    let (changes, readings) = read(root.to_str()?, &tree, held, files)?;
    let readers = tree.declared_readers(changes.iter().map(|change| change.file.as_str()).chain(ignored.iter().map(String::as_str)));
    let mut picked = match bytes().and_then(|bytes| journey_select::select_lines(at, bytes, &changes, &tree, held.declines, &readers)) {
        Ok(picked) => picked,
        Err(why) => return Some(Err(why)),
    };
    picked.unread.retain(|file| !installed.read.contains(file));
    picked.unread.extend(installed.unplaced);
    for files in [&mut picked.whole, &mut picked.entered, &mut picked.unread, &mut picked.declined] {
        sort(files);
    }
    let told = render::Told {
        at,
        commit: None,
        has_coverage: false,
        format: request.format,
        job: held.job,
        tree: &tree,
        changed: &changed,
        journal_paths: &changed,
        notes,
        probes: None,
        readings,
        unentered: Vec::new(),
        stale: Vec::new(),
        unread: picked.unread,
        install: None,
        declined: held.declines.then_some(picked.declined),
        ignored: held.ignore.is_some().then_some(ignored),
        own: None,
        local: &LocalEntries::default(),
        leg: None,
        stands: false,
        stale_index: stale.as_deref(),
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
