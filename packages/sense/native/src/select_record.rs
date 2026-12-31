//! Selection from the coverage snapshot written by a suite.

use std::collections::{HashMap, HashSet};
use declared::listed;
use std::path::Path;

use crate::checkout_layers::config_read;
use crate::cli::follow_ups;
use crate::journey_columns::FileFrame;
use crate::probe_note::ProbeGap;
use crate::read_any::{language_of, Language};
use crate::record_coverage;
use crate::recorded_text::cut_from;
use crate::source_query::RuntimeTree;

use super::{patch, source};
use unmeasured::{unmeasured, unparsed, Answered, Missing};

#[path = "mainline_fork.rs"]
mod mainline_fork;
#[path = "select_record_imports.rs"]
mod imports;
#[path = "select_record_built.rs"]
mod built;
#[path = "select_record_charge.rs"]
mod charge;
#[path = "select_record_suite.rs"]
mod suite;
use suite::{snapshot, Snapshot};
pub(super) use suite::needs_node;

#[path = "select_record_declared.rs"]
mod declared;
#[path = "select_record_distance.rs"]
mod distance;
#[path = "select_record_erased.rs"]
mod erased;
#[path = "select_record_install.rs"]
mod install;
#[path = "select_record_journey.rs"]
mod journey;
#[path = "select_record_leg.rs"]
mod leg;
#[path = "select_record_local.rs"]
mod local;
#[path = "select_record_lines.rs"]
mod lines;
#[path = "select_record_mainline.rs"]
mod mainline;
#[path = "select_record_standing.rs"]
mod standing;
#[path = "select_record_stands.rs"]
mod stands;
#[path = "select_record_recut.rs"]
mod recut;
#[path = "select_record_notes.rs"]
mod notes;
#[path = "select_record_regions.rs"]
mod regions;
#[path = "select_record_render.rs"]
mod render;
#[path = "select_record_rowless.rs"]
mod rowless;
#[path = "select_record_settled.rs"]
mod settled;
#[path = "select_record_unmeasured.rs"]
mod unmeasured;

pub(super) use leg::{DistanceRange, Leg};
pub(super) use journey::{legacy_journey, validate_journey};
pub(super) use recut::{entered_lines, recut};
pub(super) use render::NODE;

pub(super) struct Request<'a> {
    pub(super) suite: Option<&'a str>,
    /// The patch handed in, as its text.
    pub(super) patch: Option<&'a str>,
    pub(super) execution: Option<&'a Path>,
    /// The CLI may name a suite beside a journey, but a coverage snapshot already names the record.
    pub(super) one_record: bool,
    /// An older journey encoding normalized by the file reader.
    pub(super) journey: Option<&'a [u8]>,
    /// Where the caller found the suite's record, when it looks for shared ones itself.
    pub(super) located: Option<&'a Path>,
    pub(super) since: Option<&'a str>,
    pub(super) format: Option<&'a str>,
    pub(super) no_git: bool,
    pub(super) ci: bool,
    pub(super) ignore_expressions: Option<&'a [Option<String>]>,
    pub(super) leg: Option<Leg>,
    /// What the caller says of where `located` came from.
    pub(super) source: Option<&'a str>,
}

pub(super) fn answer(root: &Path, request: Request<'_>, waiting: &mut impl FnMut(&str), probe_gap: Option<&mut bool>) -> Option<Answered> {
    let config = match config_read(root) {
        Ok(config) => config,
        Err(why) => return Some(Err(why)),
    };
    let held = match snapshot(root, config.as_ref(), request.suite, request.ignore_expressions) {
        Some(held) => held,
        None => return suite::unknown_suite(root, config.as_ref(), request.suite).map(Err),
    };
    let file = match request.execution.or(request.located) {
        Some(path) => crate::conditions::normalize(&root.join(path)),
        None => held.file.clone(),
    };
    let root_text = root.to_str()?;
    let at = file.to_str()?;
    let torn = |why: String| Some(Err(format!("the recorded execution journal at {at} could not be read: {why}. A run that ignored it would look exactly like a run that never had one.")));
    if let Some(bytes) = request.journey {
        return journey::answer(root, &request, &held, at, waiting, || Ok(bytes.to_vec()));
    }
    let opened = match FileFrame::open(&file) {
        Ok(Some(mut opened)) if journey::is(&opened) => return journey::answer(root, &request, &held, at, waiting, || opened.whole()),
        other => other,
    };
    let index = held.layers.top.join("source-index.bin");
    if follow_ups::source_readied(&index, waiting).is_none() {
        return Some(unmeasured::unindexed(&index));
    }
    let mut opened = match (opened, &held.unnamed) {
        (Ok(Some(opened)), _) => opened,
        (_, Some(why)) => return Some(Err(why.clone())),
        (Ok(None), _) => return unmeasured(root, &request, &held, at, Missing::journal(at)),
        (Err(why), _) => return torn(why.to_string()),
    };
    if let Some(why) = held.unnamed {
        return Some(Err(why));
    }
    let coverage = match record_coverage::from_file(&mut opened) {
        Ok(Some(coverage)) => coverage,
        Ok(None) => {
            let cases = crate::record_layout::LAYOUT.coverage.part("index");
            let committed = opened.columns.iter().any(|column| column.name == cases);
            return unmeasured(root, &request, &held, at, Missing::coverage(at, committed));
        }
        Err(why) => return torn(why),
    };
    if request.one_record && request.suite.is_some() && request.execution.is_some() {
        return Some(Err("--suite and --execution both name the record; pass one".to_owned()));
    }
    let dictionary = match coverage.text() {
        Ok(dictionary) => dictionary,
        Err(why) => return torn(why),
    };
    let probes = ProbeGap::of(at, dictionary.at(coverage.instrumentation)).map(|gap| notes::Positioned { gap, source_note: request.source.is_some() });
    if let Some(probe_gap) = probe_gap {
        *probe_gap = probes.is_some();
    }
    let hash = |commit: &&str| matches!(commit.len(), 40 | 64) && commit.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase());
    let tests: Vec<_> = coverage.test_path.iter().map(|&id| dictionary.at(id)).collect();
    let recorded_commit = coverage.commit.map(|id| dictionary.at(id)).filter(hash);
    let supplied_commit;
    let commit = match (recorded_commit, request.since, request.patch) {
        (Some(commit), _, _) => Some(commit),
        (None, _, Some(_)) => None,
        (None, None, None) => return Some(Err(format!(
            "the execution journal at {at} names no commit, so there is no coordinate to measure a diff from. Pass `--since <ref>` to name one; a selection measured from a guess would skip test files for lines nobody changed."
        ))),
        (None, Some(since), None) => {
            let Some(answer) = mainline_fork::shared(root_text, since, "HEAD") else {
                return Some(unmeasured::unsince(since));
            };
            supplied_commit = answer;
            Some(supplied_commit.as_str())
        }
    };
    let unread = |why: String| unmeasured(root, &request, &held, at, Missing { tests: tests.clone(), ..Missing::diff(why, commit) });
    if let Some(commit) = commit.filter(|_| request.patch.is_none() && !root.join(".git").exists()) {
        return unread(format!("git could not read the text {} holds", &commit[..12]));
    }
    let handed = request.patch.is_some();
    let standing = recorded_commit.map_or_else(|| Ok(standing::Standing::default()), |commit| standing::standing(root, at, &opened, commit, &coverage, &dictionary, handed));
    let standing::Standing { stands, mut notes } = match standing {
        Ok(standing) => standing,
        Err(why) => {
            let whose = if file == held.layers.top.join(&held.inside) { "" }
                else { " It is another checkout's record, read here because this checkout holds none of its own." };
            return Some(Err(format!("{why}. It says where each test in the journal last ran, and a selection that guessed would skip tests that should run.{whose}")));
        }
    };
    notes.splice(0..0, request.source.map(str::to_owned));
    let now = if handed { None } else { source::Worktree::take(root, request.no_git) };
    let patch = match (request.patch, &now) {
        (None, None) => return unread(format!("git could not write the working state as a tree to read what changed since {}", &commit?[..12])),
        (None, Some(now)) => {
            let commit = commit?;
            match now.diff(commit, None) {
                Some(patch) => patch,
                None => return unread(format!("cannot read what changed since {commit}")),
            }
        },
        (patch, _) => patch?.to_owned(),
    };
    let Some(mut files) = patch::changes(&patch) else { return Some(unparsed()) };
    let mut since = match &now {
        Some(now) => stands::since(root, stands, commit?, now, &files, &mut notes, request.ci)?,
        None => Vec::new(),
    };
    let past = match &now {
        Some(now) => {
            let groups: Vec<_> = std::iter::once(commit).chain(since.iter().map(|one| one.lost.is_none().then_some(one.stand.commit.as_str()))).collect();
            mainline::past(root_text, config.as_ref(), &groups, now, &mut notes)
        }
        None => None,
    };
    let cut = |files: &mut Vec<patch::File<'_>>| -> Vec<String> {
        files.extract_if(.., |file| held.ignores(&file.change.file)).map(|file| file.change.file).collect()
    };
    let names: Vec<String> = since.iter().flat_map(|one| &one.files).chain(&files).map(|file| file.change.file.clone()).collect();
    let Some(source::Indexed { tree, stale: stale_index }) = &source::read(root, request.no_git, held.tsconfig.clone(), &names) else { return Some(unmeasured::unindexed(&index)) };
    // What only the mainline's install reaches is not the checkout's change.
    let changed: Vec<Vec<_>> = past.iter().flat_map(|_| std::iter::once(&files).chain(since.iter().map(|one| &one.files)))
        .map(|files| files.iter().map(patch::File::again).collect()).collect();
    let installed = if handed {
        install::since(root, None, tree, stale_index.as_deref(), &mut files)?
    } else {
        install::installed(root, commit?, None, tree, stale_index.as_deref(), &mut files, &mut since)
    };
    for one in &mut since {
        one.ignored = cut(&mut one.files);
    }
    let here = cut(&mut files);
    let mut ignored: Vec<_> = since.iter().flat_map(|one| &one.ignored).chain(&here).cloned().collect();
    ignored.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    ignored.dedup();
    let doubts = |stand| held.job && installed.doubts(stand);
    // Git's checkout diff is already in code-unit order for ASCII paths. Do
    // not reorder a handed patch, whose order is part of its reading.
    let paths: HashSet<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    let mut moved = paths.clone();
    for one in &since {
        moved.extend(one.names());
    }
    let rests = |what: &str, paths: &HashSet<&str>, notes: &mut Vec<String>| resting(root, tree, &held.before, held.suite.as_deref(), (what, paths), notes);
    let own = match (past.filter(|_| stale_index.is_none()), &now) {
        (Some(past), Some(now)) => mainline::own(root, past, commit?, now, &changed, tree, &held.tsconfig, held.job)?,
        _ => None,
    };
    let own = own.and_then(|mut own| {
        for part in &mut own.parts {
            part.ignored = cut(&mut part.files);
            install::whole(&mut part.files, &own.installed);
        }
        // A branch that moves what its suite rests on runs all of it.
        own.parts.retain(|part| rests("this diff", &part.files.iter().map(|file| file.change.file.as_str()).collect(), &mut Vec::new()).is_none());
        (!own.parts.is_empty()).then_some(own)
    });
    let parted = |stand: Option<usize>| own.as_ref().is_some_and(|own| own.parts(stand));
    if own.is_none() && doubts(None) && (0..since.len()).all(|stand| doubts(Some(stand))) {
        let on = render::Rests { at, commit: recorded_commit, format: request.format, job: true, leg: request.leg, changed: &moved, probes };
        return render::no_install(&on, &installed.unknown[0].why, &notes).map(Ok);
    }
    notes.extend(now.iter().flat_map(source::Worktree::notes));
    let mut declared = Vec::new();
    let since_record = if since.is_empty() { "this diff".to_owned() } else { format!("the diff from the journal's commit {}", &commit?[..12]) };
    let rested = rests(&since_record, &paths, &mut declared).filter(|_| !doubts(None));
    let stood: Vec<_> = since.iter().enumerate().map(|(stand, one)| rests(&format!("the diff from {}", &one.stand.commit[..12]), &one.names(), &mut Vec::new()).filter(|_| !doubts(Some(stand)))).collect();
    if own.is_none() {
        if let Some((reason, rests)) = stands::whole(&rested, &stood) {
            let on = render::Rests { at, commit: recorded_commit, format: request.format, job: held.job, leg: request.leg, changed: &moved, probes };
            return render::before(&on, &reason, &rests, &[notes, declared, installed.says].concat(), installed.install.as_ref()).map(Ok);
        }
    }
    if let Some(commit) = commit {
        notes.extend(stands::hits(&rested, since.iter().zip(&stood), commit, held.job, &parted, |stand| installed.note(stand, held.job && !parted(stand))));
    } else {
        notes.extend(installed.note(None, false));
    }
    notes.extend(declared);
    notes.extend(installed.says.iter().cloned());
    let mut rows = HashMap::<&str, Vec<usize>>::new();
    let mut unmeasured = HashSet::new();
    for (row, &id) in coverage.module_path.iter().enumerate() {
        let name = dictionary.at(id);
        if coverage.module_instrumented[row] != 1 {
            unmeasured.insert(name);
            continue;
        }
        rows.entry(name).or_default().push(row);
    }
    let built = built::Built::of(root, coverage.module_path.iter().map(|&id| dictionary.at(id)), &moved);
    let texts = if let Some(commit) = commit {
        let asked = files.iter().filter(|file| !file.created)
            .map(|file| &file.change.file)
            .filter(|file| rows.contains_key(file.as_str()) || language_of(file) == Some(Language::Module))
            .cloned().collect();
        let recorded = match crate::commit_text::read(root_text, &[commit.to_owned()], &[asked]) {
            Ok(recorded) => recorded,
            Err(why) => return unread(why),
        };
        if let Some(why) = recorded.refused.into_iter().next() {
            return unread(why);
        }
        recorded.file.into_iter().zip(recorded.text).collect()
    } else {
        HashMap::new()
    };
    let source = |row: usize| dictionary.at(coverage.module_source[row]);
    let proven = |rows: &[usize], text: &str| {
        recorded_commit.is_some() && cut_from(rows.iter().map(|&row| source(row)), &crate::digest::of_string(text))
    };
    let tests = coverage.test_path.iter().enumerate().map(|(test, id)| (dictionary.at(*id), test as u32)).collect();
    let known = rowless::Held {
        root: root_text,
        commit,
        handed,
        tree,
        rows,
        built,
        sources: &source,
        unmeasured,
        tests,
        texts,
        files: &files,
        tsconfig: &held.tsconfig,
        older: stale_index.is_some(),
        declines: held.declines,
    };

    let damaged = || torn("it names tests or regions it does not hold".to_owned());
    let Some(mut all) = charge::charged(&held, &coverage, &dictionary, &known, &proven, &files, &here) else { return damaged() };
    // Before a later run or a pass over uncommitted edits answers for a test the change entered.
    let unentered = all.unentered(&known);
    for one in &since {
        if one.charge(&mut all, &held, (&coverage, &dictionary), &known, &proven).is_none() {
            return damaged();
        }
    }
    let lost = || since.iter().zip(&stood).filter(|(one, hit)| one.lost.is_some() && hit.is_none());
    lost().for_each(|(one, _)| one.imported(&mut all.state, (&coverage, &dictionary), tree, held.job));
    let local = held.local(request.execution.map(|_| file.as_path()));
    let entries = match &now {
        Some(now) if !held.job => {
            let commits: Vec<_> = std::iter::once(commit?).chain(since.iter().filter(|one| one.lost.is_none()).map(|one| one.stand.commit.as_str())).collect();
            let mut asked: HashSet<_> = tree.reach(moved.iter().copied()).files().into_iter().collect();
            asked.extend(all.state.tests());
            local::entries(&local, &local::Checkout { root, now, tree, since: &commits }, &asked)
        }
        _ => local::failed(&local).map(|failed| local::LocalEntries { held: Vec::new(), failed }),
    };
    let entries = entries.unwrap_or_default();
    all.state.answered(&entries.held.iter().map(String::as_str).collect());
    stands::pick(&mut all.state, coverage.test_path.len() as u32, &rested, &since, &stood);
    stands::doubted(&mut all.state, coverage.test_path.len() as u32, &since, doubts);
    let own = match &own {
        Some(own) => {
            let Some(mine) = own.charge(&coverage, &dictionary, &since, &paths, |files, ignored| charge::charged(&held, &coverage, &dictionary, &known, &proven, files, ignored)) else { return damaged() };
            Some(mine)
        },
        None => None,
    };
    let charge::Charged { state, readings, stale, mut unread, declined } = all;
    unread.retain(|file| !installed.read.contains(file));
    let leg = request.leg.map(|leg| leg::Asked {
        leg,
        coverage: &coverage,
        text: &dictionary,
        unrun: commit.map(|commit| stands::unrun(&since, commit, &coverage, &dictionary, || mainline_fork::head(root_text))).unwrap_or_default(),
    });
    let told = render::Told {
        leg,
        at,
        commit: recorded_commit,
        has_coverage: true,
        format: request.format,
        job: held.job,
        tree,
        changed: &moved,
        journal_paths: &paths,
        notes,
        probes,
        readings,
        by_lines: false,
        unentered,
        stale,
        unread,
        install: installed.install,
        declined: held.declines.then_some(declined),
        ignored: held.ignore.is_some().then_some(ignored),
        own,
        local: &entries,
        stands: !since.is_empty(),
        stale_index: stale_index.as_deref(),
    };
    render::answer(told, state.finish()).map(Ok)
}

/// Whether a changed file says which packages are installed, which is compared outside this path.
fn installs(file: &str) -> bool {
    matches!(
        file.rsplit('/').next(),
        Some("package.json" | "pnpm-lock.yaml" | "yarn.lock" | "package-lock.json" | "npm-shrinkwrap.json")
    )
}

fn resting(
    root: &Path,
    tree: &RuntimeTree,
    before: &[String],
    suite: Option<&str>,
    (what, paths): (&str, &HashSet<&str>),
    notes: &mut Vec<String>,
) -> Option<(String, Vec<String>)> {
    if before.is_empty() {
        let whose = suite.map_or_else(|| "this repository".to_owned(), |suite| format!("the suite {suite}"));
        notes.push(format!(concat!(
            "{} declares nothing before reach, so a change to its runner config or the setup it loads ",
            "is read like any other file; name them in `before` in variance.config.json to run the whole suite when they change"
        ), whose));
        return None;
    }
    let mut moved = HashSet::new();
    let mut entries = Vec::new();
    let mut missing = Vec::new();
    for entry in before {
        let (known, reached) = tree.before_reaches(entry, paths);
        if !known && !root.join(entry).exists() {
            missing.push(entry.as_str());
        }
        if !reached.is_empty() {
            entries.push(format!("`{entry}`"));
            moved.extend(reached.into_iter().map(str::to_owned));
        }
    }
    if !missing.is_empty() {
        let (noun, each) = if missing.len() == 1 { ("path", "it covers") } else { ("paths", "each covers") };
        notes.push(format!(
            "`before` names {} {noun} not in this checkout ({}), so {each} only a change that adds it back",
            missing.len(),
            prose_list(&missing)
        ));
    }
    if moved.is_empty() {
        return None;
    }
    let mut moved: Vec<_> = moved.into_iter().collect();
    moved.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    let rests: Vec<_> = moved.iter().map(String::as_str).collect();
    let entries: Vec<_> = entries.iter().map(String::as_str).collect();
    let whose = suite.map_or_else(|| "every suite here".to_owned(), |suite| format!("the suite {suite}"));
    let owner = if suite.is_none() { "the" } else { "its" };
    let noun = if entries.len() == 1 { "entry" } else { "entries" };
    let it = if moved.len() == 1 { "it" } else { "them" };
    let why = format!("{whose} rests on {} before any test imports {it}, through {owner} `before` {noun} {}, and {what} moves {it}", prose_list(&rests), prose_list(&entries));
    Some((why, moved))
}

fn prose_list(held: &[&str]) -> String {
    match held {
        [] => String::new(),
        [one] => (*one).to_owned(),
        [first, rest @ .., last] if held.len() <= 3 => {
            let before = std::iter::once(*first).chain(rest.iter().copied()).collect::<Vec<_>>().join(", ");
            format!("{before} and {last}")
        }
        _ => format!("{} and {} more", held[..3].join(", "), held.len() - 3),
    }
}
