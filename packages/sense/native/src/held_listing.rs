//! The tree an update was made against, carried by the generation it wrote.
//!
//! Spec 0107: the newest segment of the chain holds, in `listing.*` sections
//! the reader's decode never opens, every path with its object name and the
//! facts that say when that listing still stands — the Watchman clock taken
//! before git listed it, the watch it was taken on, and the files git reads to
//! answer `status`. The next update asks Watchman what moved since that clock;
//! nothing moved, and none of git's own inputs changed, is the listing as held,
//! with no git run. Anything else lists with git, as before, and the listing
//! is carried forward from there.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::git::{self, Oid, Snapshot};
use crate::segment::{self, Column};
use crate::stored::Stored;
use crate::watchman::{self, Watch};

const PATHS: &str = "listing.paths";
const OIDS: &str = "listing.oids";
const REGULAR: &str = "listing.regular";
const UNHASHED: &str = "listing.unhashed";
const META: &str = "listing.meta";

use crate::file_stamp::{stamp, Stamp};

/// When a held listing still stands, beside it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Meta {
    pub watch: Watch,
    /// The roots the seeds were taken from.
    pub dirs: Vec<String>,
    /// Each file git reads to answer the index and `status`, and how it looked.
    pub inputs: Vec<(String, Option<Stamp>)>,
    /// Git's own directories: what moves in them is git's, and the inputs say whether it matters.
    pub git: Vec<String>,
    /// `UpdateOptions.config` and `Updated.files` of the update that wrote it.
    pub config: Option<String>,
    pub files: u32,
}

/// How a tree was come by, for the update made against it.
pub(crate) enum Change {
    /// Read back from the chain whose manifest is `.1`: Watchman reports nothing since its clock.
    Vouched(Meta, Vec<u8>),
    /// Listed by git under a watch, to be carried by what the update writes.
    Listed(Meta),
    /// Listed as `Listed`, from the listing the chain held and what Watchman reports moved since it.
    Followed(Meta),
}

/// What git says of where it keeps its state and which files configure it.
struct Places {
    dir: PathBuf,
    common: PathBuf,
    /// The reference HEAD names, when it names one.
    head: Option<String>,
    /// Every configuration file git read, then the files `core.excludesfile` and
    /// `core.attributesFile` name, each with its lower-cased key, then the defaults beside home.
    configs: Vec<PathBuf>,
    named: Vec<(String, PathBuf)>,
    /// Each setting git reads attributes under ([`reads_attributes`]) that configuration sets, with the last value
    /// it read, `None` for a key named with no value.
    settings: Vec<(String, Option<String>)>,
    home: Option<PathBuf>,
    config: Option<PathBuf>,
}

/// `head` asks which reference HEAD names too, which git cannot say on a branch with no commit yet.
fn places(root: &str, head: bool) -> Option<Places> {
    #[cfg(test)]
    ASKED.with(|asked| asked.set(asked.get() + 1));
    // Three questions none of which waits on another: asked at once, they cost one spawn's time.
    // `--path` reads `core.excludesfile` and `core.attributesFile` as git expands them, `~/` included.
    let (dirs, config, named) = std::thread::scope(|scope| {
        let asked: &[&str] = if head { &["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--symbolic-full-name", "HEAD"] } else { &["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"] };
        let dirs = scope.spawn(|| git::git(root, asked, None));
        let config = scope.spawn(|| git::git(root, &["config", "--show-origin", "--list", "-z"], None));
        let named = git::git(root, &["config", "--path", "-z", "--get-regexp", r"^core\.(excludesfile|attributesfile)$"], None);
        (dirs.join().ok().flatten(), config.join().ok().flatten(), named)
    });
    let dirs = String::from_utf8(dirs?).ok()?;
    let mut lines = dirs.lines();
    let (dir, common) = (PathBuf::from(lines.next()?), PathBuf::from(lines.next()?));
    // The branch HEAD names; a detached HEAD prints `HEAD`, which is already stamped.
    let head = lines.next().filter(|reference| reference.starts_with("refs/")).map(str::to_owned);
    // `-z` prints the origin, then the key and value split by a newline, each ended by NUL.
    // A configuration git could not read is one nothing can vouch for.
    let config = config?;
    let mut fields = config.split(|byte| *byte == 0);
    let mut configs = Vec::new();
    let mut settings: Vec<(String, Option<String>)> = Vec::new();
    while let (Some(origin), Some(entry)) = (fields.next(), fields.next()) {
        if let Some(file) = String::from_utf8_lossy(origin).strip_prefix("file:") {
            configs.push(Path::new(root).join(file));
        }
        // `--list` spells the section and the key lower-cased; a key named with no value, which git reads as
        // true, prints no newline, where one set to nothing, which it reads as false, prints an empty value.
        let entry = String::from_utf8_lossy(entry);
        let (key, value) = entry.split_once('\n').map_or((&*entry, None), |(key, value)| (key, Some(value)));
        if reads_attributes(key) {
            settings.retain(|(set, _)| set != key);
            settings.push((key.to_owned(), value.map(str::to_owned)));
        }
    }
    settings.sort();
    // Exits 1 when neither is set.
    let named = named.unwrap_or_default().split(|byte| *byte == 0).filter_map(|entry| {
        let entry = String::from_utf8_lossy(entry);
        let (key, file) = entry.split_once('\n')?;
        Some((key.to_ascii_lowercase(), Path::new(root).join(file)))
    }).collect();
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let config = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| home.as_ref().map(|home| home.join(".config")));
    Some(Places { dir, common, head, configs, named, home, config, settings })
}

/// Whether git reads attributes under the setting `key`, as gitattributes(5) names them: the `attr` section, such as
/// the tree it reads them from, the file it reads them from beside the repository's own, and how it matches their
/// patterns. A moved one is named; [`attribute_inputs`] lists the files too.
fn reads_attributes(key: &str) -> bool {
    key.starts_with("attr.") || key == "core.attributesfile" || key == "core.ignorecase"
}

#[cfg(test)]
thread_local! {
    /// How many times this thread asked git where it keeps its state and what configures it.
    static ASKED: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

/// How many times this thread asked git where it keeps its state and what configures it, so a test can say a step
/// asked nothing.
#[cfg(test)]
pub(crate) fn asked() -> usize {
    ASKED.with(std::cell::Cell::get)
}

/// Git's directories, and the files whose change moves what git lists: HEAD
/// and what it points at, the index, the exclude and attribute files, and
/// every configuration file git read.
fn inputs(root: &str) -> Option<(Vec<String>, Vec<PathBuf>)> {
    let Places { dir, common, head, configs, named, home, config, .. } = places(root, true)?;
    let mut inputs = vec![dir.join("HEAD"), dir.join("index"), common.join("packed-refs"), common.join("info/exclude"), common.join("info/attributes")];
    inputs.extend(head.map(|reference| common.join(reference)));
    inputs.extend(configs);
    inputs.extend(named.into_iter().map(|(_, file)| file));
    inputs.extend(home.map(|home| home.join(".gitconfig")));
    inputs.extend(config.into_iter().flat_map(|config| [config.join("git/config"), config.join("git/ignore"), config.join("git/attributes")]));
    inputs.sort();
    inputs.dedup();
    let mut git = vec![dir.to_string_lossy().into_owned(), common.to_string_lossy().into_owned()];
    git.dedup();
    Some((git, inputs))
}

/// What says, outside the checkout's own `.gitattributes`, what attributes git gives a path.
pub(crate) struct AttributeInputs {
    /// The files git reads them from: `info/attributes`, and the attributes file configuration names,
    /// or the one beside home where it names none.
    pub files: Vec<PathBuf>,
    /// The settings it reads them under ([`reads_attributes`]), each with its value, in key order.
    /// The configuration files that hold them are not inputs: their other settings decide no attribute,
    /// and a branch git starts to track rewrites the file. They only say when to ask for the settings again.
    pub settings: Vec<(String, Option<String>)>,
    /// Where git reads `settings` from: every configuration file it read, the defaults beside home, which
    /// configure it once they are there, and HEAD, which a configuration may include another under.
    /// While none of them moves, neither do the settings.
    pub configs: Vec<PathBuf>,
}

/// What says what attributes git in the checkout at `root` gives a path; `None` when git did not answer.
pub(crate) fn attribute_inputs(root: &str) -> Option<AttributeInputs> {
    let Places { dir, common, configs: read, named, home, config, settings, .. } = places(root, false)?;
    let mut files = vec![common.join("info/attributes")];
    files.extend(named.into_iter().filter(|(key, _)| key == "core.attributesfile").map(|(_, file)| file));
    files.extend(config.as_ref().map(|config| config.join("git/attributes")));
    files.sort();
    files.dedup();
    let mut configs = vec![dir.join("HEAD")];
    configs.extend(read);
    configs.extend(home.map(|home| home.join(".gitconfig")));
    configs.extend(config.map(|config| config.join("git/config")));
    configs.sort();
    configs.dedup();
    Some(AttributeInputs { files, settings, configs })
}

/// `inputs`, the files of [`attribute_inputs`], as checkouts of one repository compare them: each where it resolves,
/// spelled relative to `checkout` where it lies inside it outside `.git`, absolute otherwise, in code-unit order. A
/// file named relative to the top of the worktree is then the same source in every checkout.
pub(crate) fn attribute_sources(checkout: &Path, inputs: &[PathBuf]) -> Vec<String> {
    let real = std::fs::canonicalize(checkout).unwrap_or_else(|_| checkout.to_owned());
    let mut sources: Vec<String> = inputs.iter().map(|input| {
        let at = std::fs::canonicalize(input).unwrap_or_else(|_| input.clone());
        crate::path::checkout_spelling(&at, &[&real, checkout])
    }).collect();
    sources.sort_by(|a, b| crate::order::code_unit(a, b));
    sources.dedup();
    sources
}

fn stamped(inputs: &[PathBuf]) -> Vec<(String, Option<Stamp>)> {
    inputs.iter().map(|input| (input.to_string_lossy().into_owned(), stamp(input))).collect()
}

/// The listing the newest segment of the chain at `index` holds, when it stands, and the manifest it was read under.
fn held(index: &str) -> Option<(Snapshot, Meta, Vec<u8>)> {
    let manifest = std::fs::read(index).ok()?;
    let (references, _) = crate::index_chain::manifest_references_of(&manifest)?;
    let newest = crate::index_chain::read_tail(index, &references, references.len().checked_sub(1)?)?.pop()?;
    let stored = Stored::open(&newest).ok()?;
    let meta: Meta = serde_json::from_slice(stored.maybe_u8s(META).ok()??).ok()?;
    let strings = |name| -> Option<Vec<String>> {
        let bytes = stored.u8s(name).ok()?;
        if bytes.is_empty() { return Some(Vec::new()) }
        Some(bytes.split(|byte| *byte == 0).map(|path| String::from_utf8_lossy(path).into_owned()).collect())
    };
    let paths = strings(PATHS)?;
    let oids: Vec<Oid> = stored.u8s(OIDS).ok()?.chunks_exact(20).map(|oid| oid.try_into().unwrap_or([0; 20])).collect();
    let regular: Vec<bool> = stored.u8s(REGULAR).ok()?.iter().map(|byte| *byte == 1).collect();
    let unhashed = strings(UNHASHED)?;
    (oids.len() == paths.len() && regular.len() == paths.len()).then_some((Snapshot { paths, oids, regular, unhashed }, meta, manifest))
}

/// Git ignores every one of `paths` under `root`, so none of them is in a listing.
/// A tool's cache, a build's output: most of what moves in a checkout is these.
/// A tracked file is never ignored, whatever pattern matches it.
fn ignores_all(root: &str, paths: &[String]) -> bool {
    if paths.is_empty() {
        return true;
    }
    let asked: Vec<u8> = paths.iter().flat_map(|path| path.bytes().chain([0])).collect();
    // Exits 1, and so answers `None`, when it ignores none of them.
    git::git(root, &["check-ignore", "--stdin", "-z"], Some(asked))
        .is_some_and(|ignored| ignored.iter().filter(|byte| **byte == 0).count() == paths.len())
}

/// Whether a held listing can still be vouched for, before Watchman is asked:
/// the same checkout, server and roots, a watch that hides none of its paths, and git's inputs as they were.
/// A watch that ignores directories still vouches: what it ignores is out of the source, whatever git lists there.
fn stands(meta: &Meta, paths: &[String], root: &str, socket: &str, dirs: &[String], stamp: impl Fn(&str) -> Option<Stamp>) -> bool {
    stands_but(meta, paths, root, socket, dirs, stamp, |_| false)
}

/// Whether a held listing can be followed through what moved since it: as
/// `stands`, but for where git records which commit the checkout is at and
/// what it staged, which a switch, a commit or a reset moves without a file
/// event. Every other input still stands: an ignore rule or an attribute that
/// moved changes what a file no event names lists as.
fn follows(meta: &Meta, paths: &[String], root: &str, socket: &str, dirs: &[String], stamp: impl Fn(&str) -> Option<Stamp>) -> bool {
    let moves = |input: &str| {
        meta.git.iter().any(|dir| {
            input.strip_prefix(dir.as_str()).and_then(|rest| rest.strip_prefix('/')).is_some_and(|rest| matches!(rest, "HEAD" | "index" | "packed-refs") || rest.starts_with("refs/"))
        })
    };
    stands_but(meta, paths, root, socket, dirs, stamp, moves)
}

fn stands_but(meta: &Meta, paths: &[String], root: &str, socket: &str, dirs: &[String], stamp: impl Fn(&str) -> Option<Stamp>, moves: impl Fn(&str) -> bool) -> bool {
    // An index shared across checkouts holds another's listing, watch and stamps: none of them speaks for this one.
    let made = meta.watch.relative.as_ref().map_or_else(|| PathBuf::from(&meta.watch.watched), |relative| Path::new(&meta.watch.watched).join(relative));
    made == Path::new(root) && meta.watch.socket == socket && meta.dirs == dirs && !hides(&meta.watch, paths) && meta.inputs.iter().all(|(input, was)| moves(input) || stamp(input) == *was)
}

/// Whether the watch's `ignore_vcs` directories, which Watchman never reports into,
/// hold a path of the listing. Each names a directory at the watched root.
fn hides(watch: &Watch, paths: &[String]) -> bool {
    watch.vcs.iter().any(|dir| {
        let below = match &watch.relative {
            None => Some(dir.as_str()),
            Some(relative) => dir.strip_prefix(relative.as_str()).and_then(|rest| rest.strip_prefix('/')),
        };
        // A directory above the checkout's root, or beside it, holds nothing of it; one that is the root holds all of it.
        let covers = watch.relative.as_ref().is_some_and(|relative| relative == dir || relative.starts_with(&format!("{dir}/")));
        covers || below.is_some_and(|below| paths.iter().any(|path| path.strip_prefix(below).is_some_and(|rest| rest.starts_with('/'))))
    })
}

/// The tree under `root` for an update of the index at `index`: the held one when
/// Watchman vouches for it, else git's, with what makes it carried when a watch covers `root`.
pub(crate) fn change_tree(root: &str, index: &str, dirs: &[String]) -> Option<(Snapshot, Option<Change>)> {
    let (held, socket) = crate::stages::summed(crate::stages::Sum::Held, || (held(index), watchman::socket(Path::new(&format!("{index}.watchman.json")))));
    // What the update writes, and what git writes as it answers, are left out of what Watchman is asked.
    let below = |dir: &Path| dir.strip_prefix(root).ok().map(|dir| dir.to_string_lossy().into_owned()).filter(|dir| !dir.is_empty());
    let index_dir = Path::new(index).parent().and_then(below);
    let mut followed = None;
    // A watch that could not answer now is asked nothing more this run: git lists, as with no watch.
    let mut socket = socket;
    if let (Some(asking), Some((snapshot, meta, manifest))) = (socket.clone(), held) {
        let excluded: Vec<String> = index_dir.iter().cloned().chain(meta.git.iter().filter_map(|dir| below(Path::new(dir)))).collect();
        let (vouched, unanswered) = crate::stages::summed(crate::stages::Sum::Held, || {
            if !stands(&meta, &snapshot.paths, root, &asking, dirs, |input| stamp(Path::new(input))) {
                return (false, false);
            }
            match watchman::since(&meta.watch, &excluded) {
                Some(since) => (!since.fresh && ignores_all(root, &since.files), false),
                None => (false, true),
            }
        });
        if vouched {
            return Some((snapshot, Some(Change::Vouched(meta, manifest))));
        }
        if unanswered {
            socket = None;
        } else if follows(&meta, &snapshot.paths, root, &asking, dirs, |input| stamp(Path::new(input))) {
            followed = Some((snapshot, meta.watch, excluded));
        }
    }
    // The clock and the stamps are taken before git lists, so whatever moves while it does is after them.
    let (watch, inputs) = crate::stages::summed(crate::stages::Sum::Held, || {
        std::thread::scope(|scope| {
            let inputs = scope.spawn(|| socket.as_ref().and_then(|_| inputs(root)));
            (socket.as_deref().and_then(|socket| watchman::watch(socket, root)), inputs.join().ok().flatten())
        })
    });
    let (git, inputs) = watch.as_ref().and(inputs).unzip();
    let before = inputs.as_deref().map(stamped);
    // What moved since the held listing is asked after the clock the new one is taken at, so nothing between them is missed.
    // An answer to it says the watch caught up past the new clock; none says it has not.
    let since = followed.as_ref().zip(watch.as_ref()).and_then(|((_, held, excluded), watch)| {
        let same = Watch { clock: held.clock.clone(), ..watch.clone() } == *held;
        same.then(|| crate::stages::summed(crate::stages::Sum::Held, || watchman::since(held, excluded)))
    });
    let (snapshot, followed, settled) = match (&followed, since) {
        (Some((listing, ..)), Some(Some(since))) if !since.fresh => {
            let (snapshot, followed) = git::snapshot_since(root, &git::worktree_moved::Before { listing, moved: &since.files })?;
            (snapshot, followed, true)
        }
        (_, Some(answer)) => (git::snapshot(root)?, false, answer.is_some()),
        // Whether the watch caught up is asked beside git's listing, so git never waits on it; a
        // listing faster than the answer waits for it, within `SETTLED`, to keep its clock.
        (_, None) => {
            let (snapshot, settled) = std::thread::scope(|scope| {
                let settled = scope.spawn(|| watch.as_ref().is_some_and(watchman::settled));
                (git::snapshot(root), settled.join().unwrap_or(false))
            });
            (snapshot?, false, settled)
        }
    };
    let after = inputs.as_deref().map(stamped);
    let change = match (watch.filter(|_| settled).zip(git), before) {
        // `status` refreshing the index while it listed is a listing nothing can vouch for yet.
        (Some((watch, git)), Some(before)) if Some(&before) == after.as_ref() => {
            let meta = Meta { watch, dirs: dirs.to_vec(), inputs: before, git, config: None, files: 0 };
            Some(if followed { Change::Followed(meta) } else { Change::Listed(meta) })
        }
        _ => None,
    };
    Some((snapshot, change))
}

/// The listing's sections, for the segment an update writes.
pub(crate) fn columns(paths: &[String], oids: &[Oid], regular: &[bool], unhashed: &[String], meta: &Meta) -> Vec<Column> {
    vec![
        segment::u8s(PATHS, paths.join("\0").into_bytes()),
        segment::u8s(OIDS, oids.concat()),
        segment::u8s(REGULAR, regular.iter().map(|regular| u8::from(*regular)).collect()),
        segment::u8s(UNHASHED, unhashed.join("\0").into_bytes()),
        segment::u8s(META, serde_json::to_vec(meta).unwrap_or_default()),
    ]
}

/// `segment` with the listing sections it held replaced by `listing`.
pub(crate) fn carried(segment: &[u8], listing: Vec<Column>) -> Result<Vec<u8>, String> {
    let stored = Stored::open(segment)?;
    let mut columns: Vec<Column> = stored
        .columns()
        .into_iter()
        .filter(|(name, _, _)| !name.starts_with("listing."))
        .map(|(name, width, bytes)| segment::column(name.to_owned(), width, bytes.to_vec()))
        .collect();
    columns.extend(listing);
    Ok(segment::encode(columns))
}
