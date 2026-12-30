//! Publish the source index and its derived artifacts in the standalone CLI.

// compass: variance-authority.reach.source-index

use std::fs::{self, File};
use std::io::{ErrorKind, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::Duration;

use crate::change_tree::{change_tree_with, disk_tree};
use crate::help_publish::{self, HelpPublish};
use crate::source_query::SourceTree;
use crate::help_store::{graph_digest, read_head};
use crate::index_turn::{take_index_turn, IndexTurn};
use crate::journey_output::replace;
use crate::orient_map;
use crate::resolve::Tsconfig;
use crate::source_tree::Mocking;
use crate::source_update::Updated;

use super::cache::Layers;
use super::follow_ups::Reservation;
use super::manifests::{self, Manifests};
use super::source;

#[path = "cli_index_journeys.rs"]
pub(crate) mod journeys;
#[path = "cli_index_fast.rs"]
mod fast;
#[path = "cli_index_handed.rs"]
mod handed;

/// How this process was asked to run, before a launcher has read the manifests.
enum Asked {
    /// The index and none of its follow-ups.
    Fast,
    Wait,
    Detach,
    /// A follow-ups process, holding the listing and the manifests its launcher read.
    Worker(handed::Handed),
}

enum Mode {
    /// A launcher, holding what it listed and read before it waited.
    Launch { detach: bool, listing: Listing },
    Worker(handed::Handed),
}

/// What a launcher read before it waited: the index as it stood, when listing
/// began, the tree, whether git listed it, and the manifests read through it.
struct Listing { before: Option<crate::file_stamp::Stamp>, started: String, tree: crate::GitTree, listed: bool, manifests: Manifests, stores: Option<Vec<String>> }

impl Listing {
    /// The checkout listed and its manifests read through that listing; `None`
    /// where the manifests refuse, and the command is handed back. Listing takes
    /// no lock and writes nothing. The parse stores at `stores` open as git lists,
    /// for the update to read.
    fn of(root: &Path, index: &str, stores: Option<Vec<String>>) -> Option<Self> {
        let root_text = root.to_str()?;
        let before = crate::file_stamp::stamp(Path::new(index));
        let started = timestamp();
        let ordinary = change_tree_with(root_text.to_owned(), index.to_owned(), vec![".".to_owned()], stores.clone());
        let listed = ordinary.is_some();
        let tree = ordinary.unwrap_or_else(|| disk_tree(root_text.to_owned(), vec![".".to_owned()]));
        let manifests = manifests::read(root, &tree)?;
        Some(Self { before, started, tree, listed, manifests, stores })
    }

    /// This listing, or, where another writer published the index since it began,
    /// the checkout listed again: an update never runs over a tree older than the
    /// index it replaces.
    fn current(self, root: &Path, index: &str) -> Option<Self> {
        if crate::file_stamp::stamp(Path::new(index)) == self.before { Some(self) } else { Self::of(root, index, self.stores) }
    }
}

pub(crate) fn ci() -> bool {
    std::env::var_os("CI").is_none_or(|value| value != "false")
        && [
            "CI",
            "BUILD_ID",
            "BUILD_NUMBER",
            "CI_APP_ID",
            "CI_BUILD_ID",
            "CI_BUILD_NUMBER",
            "CI_NAME",
            "CONTINUOUS_INTEGRATION",
            "RUN_ID",
            "GITHUB_ACTIONS",
            "TF_BUILD",
            "BITBUCKET_BUILD_NUMBER",
            "BUILDKITE",
        ]
        .into_iter()
        .any(|key| std::env::var_os(key).is_some_and(|value| !value.is_empty()))
}

pub(super) fn answer(
    args: &[&str],
    root: &Path,
    mut waiting: impl FnMut(&str),
    out: impl FnOnce(&str),
) -> Option<(i32, String)> {
    let is_worker = args.first() == Some(&"--native-follow-ups");
    let input = || -> Option<(bool, bool, bool)> {
        let (mut wait, mut no_git, mut fast) = (false, false, false);
        for &arg in &args[usize::from(is_worker)..] {
            match arg {
                "--wait" if !is_worker && !wait => wait = true,
                "--no-git" if !no_git => no_git = true,
                "--fast-index" if !is_worker && !fast => fast = true,
                _ => return None,
            }
        }
        // Node says why the two are refused together.
        (!(fast && wait)).then_some((wait, no_git, fast))
    };
    let (wait, no_git, fast) = input()?;
    let asked = if is_worker {
        // A launcher opens this pipe before spawning and closes it if it
        // cannot transfer ownership. The worker does nothing before the hand-off,
        // and then reads the listing its launcher indexed.
        let mut stdin = std::io::stdin().lock();
        let mut accepted = [0];
        if stdin.read_exact(&mut accepted).is_err() || accepted != [1] {
            return Some((2, "the follow-ups were not handed to this process\n".to_owned()));
        }
        match crate::stages::timed("index/handed", || handed::read(&mut stdin)) {
            Ok(handed) => Asked::Worker(handed),
            Err(error) => return Some((2, format!("the follow-ups were handed to this process without the listing they are made over: {error}\n"))),
        }
    } else if fast {
        Asked::Fast
    } else if wait || ci() {
        Asked::Wait
    } else {
        Asked::Detach
    };
    let result = entry(root, asked, no_git, &mut waiting);
    match result {
        Some(Ok((report, failed))) => {
            out(&report);
            Some((if failed { 2 } else { 0 }, String::new()))
        }
        Some(Err(why)) => Some((2, format!("{why}\n"))),
        None if is_worker => Some((2, "the checkout changed before its follow-ups could be prepared\n".to_owned())),
        None => None,
    }
}

fn entry(
    root: &Path,
    asked: Asked,
    no_git: bool,
    waiting: &mut impl FnMut(&str),
) -> Option<Result<(String, bool), String>> {
    if crate::git_inputs::partial(root) {
        return None;
    }
    let layers = Layers::at(root)?;
    let index = layers.top.join("source-index.bin");
    let config = super::root_config(root)?;
    let tsconfig = crate::checkout_layers::tsconfig(root, config.as_ref())?;
    let entrypoints = source::entrypoints(config.as_ref())?;
    if config.as_ref().and_then(|config| config.pointer("/share/sourceIndex")).and_then(serde_json::Value::as_bool)
        == Some(true)
    {
        return None;
    }
    let turn_path = layers.base.join(".work/index-turn");
    let root_text = root.to_str()?;
    let index = index.to_str()?;
    let turn_path = turn_path.to_str()?;
    if matches!(asked, Asked::Fast) {
        let listing = Listing::of(root, index, layers.parse_store_paths())?;
        return fast::run(root_text, index, turn_path, &tsconfig, no_git, listing, waiting, &layers).transpose();
    }
    let recordings = journeys::recordings(&layers, config.as_ref())?;
    // A worker takes the manifests its launcher read; only a launcher reads them.
    let mode = match asked {
        Asked::Worker(handed) => Mode::Worker(handed),
        // The manifests are read through the listing the walk resolves over, so the
        // checkout is listed first; one they refuse is handed back before anything is reserved.
        launcher => Mode::Launch { detach: matches!(launcher, Asked::Detach), listing: Listing::of(root, index, layers.parse_store_paths())? },
    };
    run(root_text, index, turn_path, recordings, (tsconfig, &entrypoints), no_git, mode, waiting, layers).transpose()
}

#[allow(clippy::too_many_arguments)]
fn run(
    root: &str,
    index: &str,
    turn_path: &str,
    recordings: Vec<journeys::Record>,
    (tsconfig, entrypoints): (Tsconfig, &[crate::entrypoints::Entrypoint]),
    no_git: bool,
    mode: Mode,
    waiting: &mut impl FnMut(&str),
    layers: Layers,
) -> Result<Option<(String, bool)>, String> {
    let mut alone = Vec::new();
    // The worker's follow-ups are made over the tree and the index its launcher wrote,
    // so it neither lists the checkout nor refreshes the index again.
    let (reservation, launching, (tree, started, describe), manifests) = match mode {
        Mode::Worker(handed::Handed { started, describe, tree, manifests }) => {
            // The walk links the members beneath `node_modules`; the launcher read them.
            if let Some(tree) = &tree { tree.listing().hold_links(&manifests.members); }
            (Reservation::received(index)?, None, (tree, started, describe), manifests)
        }
        Mode::Launch { detach, listing } => {
            let reservation = Reservation::take(index, waiting)?;
            let _turn = turn(turn_path, root, &mut alone, waiting);
            let Some(Listing { started, tree, listed, manifests, stores, .. }) = listing.current(Path::new(root), index) else {
                reservation.handed_back()?;
                return Ok(None);
            };
            let describe = fast::updated(&tree, root, index, &tsconfig, no_git, &layers, stores)?;
            (reservation, Some(detach), (listed.then_some(tree), started, describe), manifests)
        }
    };
    if let Some(detached) = launching {
        if let Some(child) = launch(root, &reservation, no_git, detached, (&started, &describe, tree.as_ref(), &manifests))? {
            let pid = child.id();
            let log = reservation.log();
            if detached {
                let line = format!("follow-ups: nothing has failed; process {pid} is still making the code map, the journeys, the dependency lexicon and the questions. The next variance command that reads them waits for it, and exits 2 with the reason if one of them could not be made. Its lines are written to {log}");
                return Ok(Some((report(describe, alone, [line]), false)));
            }
            drop(tree);
            drop(manifests);
            drop(recordings);
            let ended = child
                .wait_with_output()
                .map_err(|error| format!("could not wait for process {pid}, making the follow-ups: {error}"))?;
            if crate::stages::on() { waiting(&String::from_utf8_lossy(&ended.stderr)); }
            let output = std::str::from_utf8(&ended.stdout).ok();
            let follow_ups = output.and_then(|out| out.split_once('\n')).map(|(_, lines)| lines.trim_end_matches('\n'));
            let failed = match (ended.status.code(), follow_ups) {
                (Some(0), Some(_)) => false,
                (Some(2), Some(_)) => true,
                _ => return Err(format!("process {pid}, making the follow-ups `variance index` waited on, ended with {} before it finished; what it wrote is in {log}", ended.status)),
            };
            let lines = follow_ups.expect("a completed worker sends its report").lines().map(str::to_owned);
            // A refused index turn may be the same on both sides of the hand-off.
            let duplicate = |line: &str| line.starts_with("no index turn at ") && alone.iter().any(|one| one == line);
            let lines: Vec<_> = lines.filter(|line| !duplicate(line)).collect();
            return Ok(Some((report(describe, alone, lines), failed)));
        }
    }
    let _turn = turn(turn_path, root, &mut alone, waiting);
    crate::stages::timed("index/ready", || crate::ready_index::readied(index)).map_err(|why| format!("the source index at {index} was not readied: {why}"))?;
    reservation.readied()?;
    // The code map is the largest of the follow-ups, so the map and its journeys finish first and
    // the other two then run side by side: their peaks no longer add to the map's, and the map's
    // time adds to the wall time instead.
    let result = crate::stages::timed("index/map", || if let Some(tree) = &tree {
        orient_map::prepare_listed(tree, root, index, manifests.workspaces, tsconfig.clone(), entrypoints)
    } else {
        orient_map::uncarried(root, index, Some(true), manifests.workspaces, tsconfig.clone(), entrypoints)
    });
    // Every line of one that could not be made, for this run's exit and for the next command that reads them.
    let mut failed = Vec::new();
    let map = match result {
        Ok(prepared) => orient_map::said(prepared.as_ref()),
        Err(error) => unmade(&mut failed, format!("code map: not prepared: {}", error.reason)),
    };
    let walks = crate::stages::timed("index/journeys", || journeys::prepare(root, index, tree.as_ref(), recordings, &tsconfig, &mut failed));
    let (names, questions) = rayon::join(
        || crate::stages::timed("index/lexicon", || lexicon(root, index, tsconfig.clone())),
        || crate::stages::timed("index/questions", || publish(root, index, started, &manifests, tsconfig.clone())),
    );
    let names = names.unwrap_or_else(|why| unmade(&mut failed, format!("dependency lexicon: not prepared: {why}")));
    let questions = questions.unwrap_or_else(|why| unmade(&mut failed, format!("questions: not published: {why}")));
    let complete = report(describe, alone, [map].into_iter().chain(walks).chain([names, questions]));
    reservation.finish(&complete, &failed)?;
    Ok(Some((complete, !failed.is_empty())))
}

fn unmade(failed: &mut Vec<String>, line: String) -> String {
    failed.push(line.clone());
    line
}

fn report(describe: String, alone: Vec<String>, follow_ups: impl IntoIterator<Item = String>) -> String {
    [describe].into_iter().chain(alone).chain(follow_ups).collect::<Vec<_>>().join("\n") + "\n"
}

fn launch(
    root: &str,
    reservation: &Reservation,
    no_git: bool,
    detached: bool,
    (started, describe, tree, manifests): (&str, &str, Option<&crate::GitTree>, &Manifests),
) -> Result<Option<std::process::Child>, String> {
    let Ok(executable) = std::env::current_exe() else { return Ok(None) };
    let Ok(log) = File::create(reservation.log()) else { return Ok(None) };
    let Ok(errors) = log.try_clone() else { return Ok(None) };
    let mut command = Command::new(executable);
    command
        .current_dir(root)
        .args(["index", "--native-follow-ups"])
        .env_remove("npm_config_user_agent")
        .stdin(Stdio::piped())
        .stderr(errors);
    if detached {
        command.stdout(log);
        detach(&mut command);
    } else {
        command.stdout(Stdio::piped());
        if crate::stages::on() { command.stderr(Stdio::piped()); }
    }
    if no_git {
        command.arg("--no-git");
    }
    let Ok(mut child) = command.spawn() else { return Ok(None) };
    let pid = child.id();
    let mut pipe = child.stdin.take().expect("the worker's stdin is piped");
    if let Err(error) = reservation.hand_to(pid).and_then(|()| {
        pipe.write_all(&[1])
            .and_then(|()| crate::stages::timed("index/hand-off", || handed::write(&mut pipe, started, describe, tree, manifests)))
            .map_err(|error| error.to_string())
    }) {
        drop(pipe);
        let _ = child.wait();
        return Err(error);
    }
    Ok(Some(child))
}

fn detach(command: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // setsid only changes the child's process group and controlling terminal.
        unsafe {
            command.pre_exec(|| if libc::setsid() == -1 { Err(std::io::Error::last_os_error()) } else { Ok(()) });
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x00000008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
}

fn timestamp() -> String {
    format!("{:.3}", jiff::Timestamp::now())
}

fn turn(path: &str, root: &str, alone: &mut Vec<String>, waiting: &mut impl FnMut(&str)) -> Option<IndexTurn> {
    let asked = serde_json::json!({ "pid": std::process::id(), "root": root }).to_string();
    let mut told = false;
    loop {
        match take_index_turn(path.to_owned(), asked.clone()) {
            Ok(Some(turn)) => return Some(turn),
            Err(error) => {
                let why =
                    error.reason.strip_prefix(path).and_then(|rest| rest.strip_prefix(": ")).unwrap_or(&error.reason);
                let note =
                    format!("no index turn at {path}: {why}, so this index may run beside another of this repository");
                if !alone.contains(&note) {
                    alone.push(note);
                }
                return None;
            }
            Ok(None) => {}
        }
        if !told {
            let holder = fs::read(format!("{path}.holder"))
                .ok()
                .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
            if let Some((pid, checkout)) =
                holder.as_ref().and_then(|held| Some((held.get("pid")?.as_u64()?, held.get("root")?.as_str()?)))
            {
                waiting(&format!("waiting for process {pid}, which is indexing {checkout}: an index uses every core, so checkouts of one repository take turns\n"));
                told = true;
            }
        }
        std::thread::sleep(Duration::from_millis(25));
    }
}

fn source_line(update: &Updated, existed: bool, index: &str) -> String {
    let Updated { files, reread, rebuilt, written, .. } = update;
    let count = format!("{files} {}", if *files == 1 { "file" } else { "files" });
    let from = update.from.as_ref().map_or_else(String::new, |path| format!(" from the one at {path}"));
    match rebuilt.as_deref() {
        Some("damaged") => format!("source index repaired{from}: {count}, {reread} read again, at {index}"),
        Some("other-version") => format!(
            "source index rebuilt{from} over one written in format version {}: {count}, {reread} read again, at {index}",
            written.map_or_else(|| "undefined".to_owned(), |version| version.to_string())
        ),
        _ if existed => format!("source index updated: {count}, {reread} read again, at {index}"),
        _ if update.from.is_some() => format!("source index built{from}: {count}, {reread} read again, at {index}"),
        _ => format!("source index built: {count}, at {index}"),
    }
}

fn lexicon(root: &str, index: &str, tsconfig: Tsconfig) -> Result<String, String> {
    let layer = Path::new(index).parent().expect("source index has a layer");
    let (catalogue, sites) = crate::dependency_lexicon::query::files(layer);
    let (catalogue, sites) = (catalogue.to_string_lossy().into_owned(), sites.to_string_lossy().into_owned());
    crate::dependency_lexicon::refresh(root.to_owned(), index.to_owned(), catalogue, sites, tsconfig).map(|one| one.line).map_err(|error| error.reason.to_string())
}

fn publish(
    root: &str,
    index: &str,
    started: String,
    manifests: &Manifests,
    tsconfig: Tsconfig,
) -> Result<String, String> {
    let at = format!("{index}.help.bin");
    let missing = || format!("the value read back from {at} is not the one this run wrote");
    let (manifest, source) = match fs::read(index) {
        Ok(bytes) => (graph_digest(&bytes), crate::index_chain::content_identity(&bytes)),
        Err(error) if error.kind() == ErrorKind::NotFound => return Err(missing()),
        Err(error) => return Err(format!("{index}: {error}")),
    };
    if let Some((generation, tree)) = source.as_deref().and_then(|source| crate::help_publication_reuse::kept(root, root, index, index, &manifest, source, &manifests.digest)) {
        let grep = grep_prepared(root, index, &tree);
        return Ok(format!("questions: kept at {generation}, because the index and the manifests are the ones it was published from{}", grep.map_or_else(String::new, |line| format!("\n{line}"))));
    }
    let generation = timestamp();
    let options = HelpPublish {
        root: root.to_owned(),
        graph_root: root.to_owned(),
        generated_at: generation.clone(),
        read_started_at: started,
        index_digest: Some(manifest),
        source_identity: source,
        packages_digest: manifests.digest.clone(),
        readme_root: root.to_owned(),
        unreadable: manifests.unreadable.clone(),
        packages: manifests.packages.clone(),
        graph_digest: None,
        observed: None,
    };
    let mocking = Mocking::at(root, tsconfig, source::code_extensions());
    let encoded = help_publish::publish_index(
        index,
        &at,
        options,
        &manifests.entries,
        manifests.targets.each_ref().map(Vec::as_slice),
        &mocking,
    )
    .map_err(|error| error.reason)?
    .ok_or_else(missing)?;
    let tree = encoded.tree.ok_or("the reading drew no tree, and none was handed to it")?;
    let path = format!("{index}.help-tree.{}.bin", encoded.graph_digest);
    // Written under the index's writer lock, as every publication beside it is: a reader holding it sees one store.
    let writing = crate::log::Locked::at(index, crate::log::Over::Anything).map_err(|error| format!("{index}.lock: {error}"))?;
    replace(&path, &tree)?;
    match &encoded.base {
        Some(base) => if !crate::help_store_files::layered(&at, base, &encoded.store, &encoded.head).map_err(|error| format!("{at}: {error}"))? {
            return Err(format!("{at}: another writer published other rows while this run read them"));
        },
        None => { crate::help_store_files::published(&at, &encoded.store, &encoded.head).map_err(|error| format!("{at}: {error}"))?; }
    }
    drop(writing);
    let files = crate::help_store_files::StoreFiles::read(&at).map_err(|error| format!("{at}: {error}"))?;
    let head = read_head(&mut File::open(files.head()).map_err(|error| format!("{at}: {error}"))?)?;
    if head[3].as_deref() != Some(&generation) {
        return Err(missing());
    }
    let grep = SourceTree::read(&tree, "").ok().and_then(|tree| grep_prepared(root, index, &tree));
    let whole = encoded.whole.map_or_else(String::new, |why| format!(" (read whole: {why})"));
    Ok(format!("questions: published at {at}{whole}{}", grep.map_or_else(String::new, |line| format!("\n{line}"))))
}

fn grep_prepared(root: &str, index: &str, tree: &SourceTree) -> Option<String> {
    #[cfg(unix)] {
        let prepared = crate::grep_file_index::prepare(Path::new(root), Path::new(index), tree)?;
        let state = if prepared.kept { "kept" } else { "prepared" };
        Some(format!("grep index: {state}, {} of {} files signed; live changes are read directly", prepared.ready, prepared.files))
    }
    #[cfg(not(unix))] { let _ = (root, index, tree); None }
}


#[cfg(test)]
#[path = "cli_publication_tests.rs"]
mod publication_tests;

#[cfg(test)]
#[path = "cli_package_directories_tests.rs"]
mod package_directories_tests;
