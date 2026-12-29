//! Selection from the coverage snapshot written by a suite.

use declared::{listed, valid_suite};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::cli::{cache::Layers, follow_ups, root_config};
use crate::journey_columns::FileFrame;
use crate::read_any::{language_of, Language};
use crate::record_coverage;
use crate::recorded_text::cut_from;
use crate::source_query::RuntimeTree;
use crate::story_regions::local_file;

use super::{patch, source};
use render::Missing;

#[path = "mainline_fork.rs"]
mod mainline_fork;
#[path = "select_record_imports.rs"]
mod imports;
#[path = "select_record_built.rs"]
mod built;
#[path = "select_record_charge.rs"]
mod charge;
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
#[path = "select_record_regions.rs"]
mod regions;
#[path = "select_record_render.rs"]
mod render;
#[path = "select_record_rowless.rs"]
mod rowless;

pub(super) use leg::Leg;
pub(super) use recut::recut;
pub(super) use render::NODE;

pub(super) struct Request<'a> {
    pub(super) suite: Option<&'a str>,
    /// The patch handed in, as its text.
    pub(super) patch: Option<&'a str>,
    pub(super) execution: Option<&'a Path>,
    /// Where the caller found the suite's record, when it looks for shared ones itself.
    pub(super) located: Option<&'a Path>,
    pub(super) since: Option<&'a str>,
    pub(super) format: Option<&'a str>,
    pub(super) no_git: bool,
    pub(super) leg: Option<Leg>,
    /// What the caller says of where `located` came from.
    pub(super) source: Option<&'a str>,
}

struct Snapshot {
    layers: Layers,
    file: PathBuf,
    /// Where a layer keeps the suite's record.
    inside: PathBuf,
    suite: Option<String>,
    /// Several suites are declared and none was named, which a journey file alone can answer.
    unnamed: bool,
    tsconfig: crate::resolve::Tsconfig,
    before: Vec<String>,
    file_use: bool,
    function_use: bool,
    /// The imports add to what the record charges, a file at a time.
    by_file: bool,
    /// The walk of the import graph carries the moved exports alone, by name.
    by_name: bool,
    /// A command, which no import reaches.
    job: bool,
    /// The record alone answers: no import and no asset is followed.
    declines: bool,
    /// The globs whose files are not read, where the suite names any.
    ignore: Option<Vec<String>>,
}

fn snapshot(root: &Path, requested: Option<&str>, located: Option<&Path>) -> Option<Snapshot> {
    let layers = Layers::at(root)?;
    let config = root_config(root)?;
    let tsconfig = crate::checkout_layers::tsconfig(root, config.as_ref())?;
    let config = config.as_ref();
    let mut before = listed(config.and_then(|config| config.get("before")))?;
    let (mut file_use, mut function_use, mut by_file, mut by_name) = (false, false, false, false);
    let (mut job, mut declines) = (false, false);
    let (mut ignore, mut unnamed) = (None, false);
    let (suite, inside) = match config.and_then(|value| value.get("suites")) {
        None if requested.is_none() => (None, PathBuf::from("coverage.bin")),
        None => return None,
        Some(suites) => {
            let suites = suites.as_object()?;
            if !suites.iter().all(|(name, value)| valid_suite(name, value).is_some()) {
                return None;
            }
            let name = requested.or_else(|| suites.keys().next().map(String::as_str))?;
            unnamed = requested.is_none() && suites.len() > 1;
            if unnamed {
                located?;
                for suite in suites.values() {
                    before.extend(listed(suite.get("before"))?);
                }
            }
            let suite = if unnamed { &Value::Null } else { suites.get(name)? };
            if located.is_none() && suite.get("carry").is_some_and(|carry| carry.as_str() != Some("actions-cache")) {
                return None;
            }
            ignore = match suite.get("ignore") {
                None => None,
                globs => Some(listed(globs)?),
            };
            match suite.get("precision").and_then(Value::as_str) {
                None | Some("region-use") => {}
                Some("file-use") => file_use = true,
                Some("function-use") => function_use = true,
                Some("file") => by_file = true,
                Some("symbol") => (by_file, by_name) = (true, true),
                _ => return None,
            }
            job = suite.get("kind").and_then(Value::as_str) == Some("job");
            declines = suite.get("relations") == Some(&Value::Bool(false));
            before.extend(listed(suite.get("before"))?);
            ((!unnamed).then(|| name.to_owned()), Path::new("suites").join(name).join("coverage.bin"))
        }
    };
    let own = layers.top.join(&inside);
    let base = layers.base.join(&inside);
    let file = if own.try_exists().ok()? || own == base || !base.try_exists().ok()? { own } else { base };
    if before.iter().any(|file| Path::new(file).is_absolute()) {
        return None;
    }
    Some(Snapshot { layers, file, inside, suite, unnamed, tsconfig, before, file_use, function_use, by_file, by_name, job, declines, ignore })
}

impl Snapshot {
    /// Whether the suite says `file` is not read: a glob names it, and no `!` one keeps it.
    fn ignores(&self, file: &str) -> bool {
        let named = |kept: bool| {
            let globs = self.ignore.iter().flatten().filter(move |glob| glob.starts_with('!') == kept);
            globs.map(|glob| glob.trim_start_matches('!')).any(|glob| fast_glob::glob_match(glob, file))
        };
        named(false) && !named(true)
    }

    /// The local record: this checkout's own, whichever layer the commits' record at `file` was
    /// found in, or the one beside a record that was `named`.
    fn local(&self, named: Option<&Path>) -> PathBuf {
        match named {
            Some(record) => local_file(record),
            None => local_file(&self.layers.top.join(&self.inside)),
        }
    }
}

pub(super) fn answer(root: &Path, request: Request<'_>, waiting: &mut impl FnMut(&str)) -> Option<(String, String)> {
    if crate::git_inputs::partial(root) {
        return None;
    }
    let held = snapshot(root, request.suite, request.execution.or(request.located))?;
    let file = match request.execution.or(request.located) {
        Some(path) => crate::conditions::normalize(&root.join(path)),
        None => held.file.clone(),
    };
    let places = &held.layers;
    follow_ups::source_readied(&places.top.join("source-index.bin"), waiting)?;
    let root_text = root.to_str()?;
    let at = file.to_str()?;
    let torn = |why: String| unmeasured(root, &request, &held, at, Missing::diff(format!("the record at {at} could not be read: {why}"), None));
    let mut opened = match FileFrame::open(&file) {
        Ok(Some(opened)) => opened,
        _ if held.unnamed => return None,
        Ok(None) => return unmeasured(root, &request, &held, at, Missing::journal(at)),
        Err(why) => return torn(why.to_string()),
    };
    if journey::is(&opened) {
        return journey::answer(root, &request, &held, at, opened);
    }
    if held.unnamed {
        return None;
    }
    let coverage = match record_coverage::from_file(&mut opened) {
        Ok(Some(coverage)) => coverage,
        Ok(None) => return unmeasured(root, &request, &held, at, Missing::coverage(at)),
        Err(why) => return torn(why),
    };
    let dictionary = coverage.text().ok()?;
    let probes = standing::probes(at, dictionary.at(coverage.instrumentation));
    let hash = |commit: &&str| matches!(commit.len(), 40 | 64) && commit.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase());
    let Some(commit) = coverage.commit.map(|id| dictionary.at(id)).filter(hash) else {
        return unmeasured(root, &request, &held, at, Missing::diff(format!("the record at {at} names no commit"), None));
    };
    let unread = |why: String| unmeasured(root, &request, &held, at, Missing::diff(why, Some(commit)));
    if !root.join(".git").exists() {
        return None;
    }
    let handed = request.patch.is_some();
    let standing::Standing { stands, mut notes } = match standing::standing(root, &file, commit, &coverage, &dictionary, handed) {
        Ok(standing) => standing,
        Err(why) => return unread(why),
    };
    notes.splice(0..0, request.source.map(str::to_owned).into_iter().chain(probes));
    let now = if handed { None } else { source::Worktree::take(root, request.no_git) };
    let (patch, past) = match (request.patch, &now) {
        (None, None) => return unread(format!("git could not write the working state as a tree to read what changed since {}", &commit[..12])),
        (None, Some(now)) => match now.diff(commit, None) {
            Some(patch) => (patch, mainline::past(root_text, root_config(root)?.as_ref(), commit, now)),
            None => return unread(format!("cannot read what changed since {commit}")),
        },
        (patch, _) => (patch?.to_owned(), None),
    };
    let mut files = patch::changes(&patch)?;
    let mut since = match &now {
        Some(now) => stands::since(root, stands, commit, now, &files)?,
        None => Vec::new(),
    };
    let cut = |files: &mut Vec<patch::File<'_>>| -> Vec<String> {
        files.extract_if(.., |file| held.ignores(&file.change.file)).map(|file| file.change.file).collect()
    };
    for one in &mut since {
        one.ignored = cut(&mut one.files);
    }
    let here = cut(&mut files);
    let mut ignored: Vec<_> = since.iter().flat_map(|one| &one.ignored).chain(&here).cloned().collect();
    ignored.sort_unstable_by(|left, right| crate::order::code_unit(left, right));
    ignored.dedup();
    let names: Vec<String> = since.iter().flat_map(|one| &one.files).chain(&files).map(|file| file.change.file.clone()).collect();
    let tree = &source::read(root, request.no_git, held.tsconfig.clone(), now.as_ref(), &names)?;
    // What only the mainline's install reaches is not the checkout's change.
    let changed: Vec<_> = past.iter().flat_map(|_| files.iter().map(patch::File::again)).collect();
    let installed = install::installed(root, commit, handed.then_some(install::PATCH), tree, &mut files, &mut since);
    let doubts = |stand| held.job && installed.doubts(stand);
    // Git's checkout diff is already in code-unit order for ASCII paths. Do
    // not reorder a handed patch, whose order is part of its reading.
    let paths: HashSet<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    let mut moved = paths.clone();
    for one in &since {
        moved.extend(one.names());
    }
    let rests = |what: &str, paths: &HashSet<&str>, notes: &mut Vec<String>| resting(root, tree, &held.before, held.suite.as_deref(), (what, paths), notes);
    let own = match (past, &now) {
        (Some(past), Some(now)) => mainline::own(root, past, commit, now, &changed, tree, &held.tsconfig, held.job)?,
        _ => None,
    };
    let own = own.map(|mut own| {
        let ignored = cut(&mut own.files);
        install::whole(&mut own.files, &own.installed);
        (own, ignored)
    });
    // A branch that moves what its suite rests on runs all of it.
    let own = own.filter(|(own, _)| rests("this diff", &own.files.iter().map(|file| file.change.file.as_str()).collect(), &mut Vec::new()).is_none());
    if own.is_none() && doubts(None) && (0..since.len()).all(|stand| doubts(Some(stand))) {
        let on = render::Rests { at, commit: Some(commit), format: request.format, job: true, leg: request.leg, changed: &moved };
        return render::no_install(&on, &installed.unknown[0].why, &notes);
    }
    notes.extend(now.iter().flat_map(source::Worktree::notes));
    let mut declared = Vec::new();
    let since_record = if since.is_empty() { "this diff".to_owned() } else { format!("the diff from the journal's commit {}", &commit[..12]) };
    let rested = rests(&since_record, &paths, &mut declared).filter(|_| !doubts(None));
    let stood: Vec<_> = since.iter().enumerate().map(|(stand, one)| rests(&format!("the diff from {}", &one.stand.commit[..12]), &one.names(), &mut Vec::new()).filter(|_| !doubts(Some(stand)))).collect();
    if own.is_none() {
        if let Some((reason, rests)) = stands::whole(&rested, &stood) {
            let on = render::Rests { at, commit: Some(commit), format: request.format, job: held.job, leg: request.leg, changed: &moved };
            return render::before(&on, &reason, &rests, &[notes, declared, installed.says].concat(), installed.install.as_ref());
        }
    }
    notes.extend(stands::hits(&rested, since.iter().zip(&stood), commit, (held.job, own.is_some()), |stand| installed.note(stand, held.job && own.is_none())));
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
    let asked: Vec<_> = files
        .iter()
        .filter(|file| !file.created)
        .map(|file| &file.change.file)
        .filter(|file| rows.contains_key(file.as_str()) || language_of(file) == Some(Language::Module))
        .cloned()
        .collect();
    let recorded = crate::commit_text::read(root_text, &[commit.to_owned()], &[asked]).ok()?;
    if !recorded.refused.is_empty() {
        return None;
    }
    let source = |row: usize| dictionary.at(coverage.module_source[row]);
    let proven = |rows: &[usize], text: &str| {
        cut_from(rows.iter().map(|&row| source(row)), &crate::digest::of_string(text))
    };
    let texts: HashMap<_, _> = recorded.file.into_iter().zip(recorded.text).collect();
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
        tsconfig: rowless::spelled(&held.tsconfig),
        declines: held.declines,
    };

    let mut all = charge::charged(&held, &coverage, &dictionary, &known, &proven, &files, &here)?;
    for one in &since {
        one.charge(&mut all, &held, (&coverage, &dictionary), &known, &proven)?;
    }
    let lost = || since.iter().zip(&stood).filter(|(one, hit)| one.lost.is_some() && hit.is_none());
    lost().for_each(|(one, _)| one.imported(&mut all.state, (&coverage, &dictionary), tree, held.job));
    let local = held.local(request.execution.map(|_| file.as_path()));
    let entries = match &now {
        Some(now) if !held.job => {
            let commits: Vec<_> = std::iter::once(commit).chain(since.iter().filter(|one| one.lost.is_none()).map(|one| one.stand.commit.as_str())).collect();
            let mut asked: HashSet<_> = tree.reach(moved.iter().copied()).files().into_iter().collect();
            asked.extend(all.state.tests());
            local::entries(&local, &local::Checkout { root, now, tree, since: &commits }, &asked)
        }
        _ => local::failed(&local).map(|failed| local::LocalEntries { held: Vec::new(), failed }),
    };
    let entries = entries.unwrap_or_default();
    all.state.answered(&entries.held.iter().map(String::as_str).collect());
    stands::pick(&mut all.state, coverage.test_path.len() as u32, &rested, since.iter().zip(&stood));
    stands::doubted(&mut all.state, coverage.test_path.len() as u32, &since, doubts);
    let own = match &own {
        Some((own, ignored)) => {
            let mut mine = charge::charged(&held, &coverage, &dictionary, &known, &proven, &own.files, ignored)?;
            lost().for_each(|(one, _)| one.imported(&mut mine.state, (&coverage, &dictionary), tree, held.job));
            Some(render::Mine { own, state: mine.state })
        },
        None => None,
    };
    let charge::Charged { state, readings, stale, mut unread, declined } = all;
    unread.retain(|file| !installed.read.contains(file));
    let leg = request.leg.map(|leg| leg::Asked {
        leg,
        coverage: &coverage,
        text: &dictionary,
        unrun: stands::unrun(&since, commit, &coverage, &dictionary, || mainline::head(root_text)),
    });
    let told = render::Told {
        leg,
        at,
        commit: Some(commit),
        format: request.format,
        job: held.job,
        tree,
        changed: &moved,
        notes,
        readings,
        stale,
        unread,
        install: installed.install,
        declined: held.declines.then_some(declined),
        ignored: held.ignore.is_some().then_some(ignored),
        own,
        local: &entries,
        stands: !since.is_empty(),
    };
    render::answer(told, state.finish())
}

/// Whether a changed file says which packages are installed, which is compared outside this path.
fn installs(file: &str) -> bool {
    matches!(
        file.rsplit('/').next(),
        Some("package.json" | "pnpm-lock.yaml" | "yarn.lock" | "package-lock.json" | "npm-shrinkwrap.json")
    )
}

/// The answer without a record: the imports choose, and a job runs.
fn unmeasured(root: &Path, request: &Request<'_>, held: &Snapshot, at: &str, missing: Missing<'_>) -> Option<(String, String)> {
    let source: Vec<_> = request.source.map(str::to_owned).into_iter().collect();
    if held.job {
        return render::unmeasured(at, request.format, &missing, request.leg, &source);
    }
    let (mut files, base) = match (request.patch, request.since) {
        (Some(patch), _) => (patch::changes(patch)?, None),
        (None, since) => {
            let (names, base) = stands::own_change(root, since)?;
            (names.into_iter().map(|name| patch::File::part(name, Vec::new())).collect(), Some(base))
        }
    };
    let names: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let tree = source::refresh(root, request.no_git, held.tsconfig.clone(), &names)?;
    let install = install::since(root, base.as_deref(), &tree, &mut files)?;
    let changed: HashSet<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    let read = changed.iter().copied().filter(|file| !held.ignores(file)).collect();
    if let Some((reason, rests)) = resting(root, &tree, &held.before, request.suite, ("this diff", &read), &mut Vec::new()) {
        let on = render::Rests { at, commit: missing.commit, format: request.format, job: false, leg: request.leg, changed: &read };
        return render::before(&on, &reason, &rests, &source, None);
    }
    let fell = imports::Fell { missing, at, format: request.format, leg: request.leg, source };
    let failed = local::failed(&held.local(request.execution.map(|_| Path::new(at)))).unwrap_or_default();
    imports::fallback(&tree, &changed, &failed, &install, fell)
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
