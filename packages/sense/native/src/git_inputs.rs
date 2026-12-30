//! The files and settings git reads before it answers: where it keeps its
//! state, what configures it, and what says which attributes a path has.
//!
//! The code map and `variance daemon` ask on every platform, and the held
//! listing (`held_listing.rs`) on Unix, where there is one.

// compass: variance-authority.reach.source-index

use std::path::{Path, PathBuf};

use crate::file_stamp::{stamp, Stamp};
use crate::git;

/// Whether `root` is one folder of a repository rather than the whole of it.
pub(crate) fn partial(root: &Path) -> bool {
    !root.join(".git").exists() && root.ancestors().skip(1).any(|dir| dir.join(".git").exists())
}

/// What git says of where it keeps its state and which files configure it.
pub(crate) struct Places {
    pub(crate) dir: PathBuf,
    pub(crate) common: PathBuf,
    /// The reference HEAD names, when it names one.
    pub(crate) head: Option<String>,
    /// Every configuration file git read, then the files `core.excludesfile` and
    /// `core.attributesFile` name, each with its lower-cased key, then the defaults beside home.
    pub(crate) configs: Vec<PathBuf>,
    pub(crate) named: Vec<(String, PathBuf)>,
    /// Each setting git reads attributes under ([`reads_attributes`]) that configuration sets, with the last value
    /// it read, `None` for a key named with no value.
    settings: Vec<(String, Option<String>)>,
    pub(crate) home: Option<PathBuf>,
    pub(crate) config: Option<PathBuf>,
}

/// `head` asks which reference HEAD names too, which git cannot say on a branch with no commit yet.
pub(crate) fn places(root: &str, head: bool) -> Option<Places> {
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

/// Git's directories, and the files whose change moves what git lists: HEAD
/// and what it points at, the index, the exclude and attribute files, and
/// every configuration file git read.
pub(crate) fn inputs(root: &str) -> Option<(Vec<String>, Vec<PathBuf>)> {
    let places = places(root, true)?;
    let mut git = vec![places.dir.to_string_lossy().into_owned(), places.common.to_string_lossy().into_owned()];
    git.dedup();
    Some((git, files(places)))
}

/// The checkout's own git directory and the files of [`inputs`], before a branch's first commit too, where the
/// reference HEAD names has no file yet.
pub(crate) fn watched(root: &str) -> Option<(PathBuf, Vec<PathBuf>)> {
    let places = places(root, true).or_else(|| places(root, false))?;
    Some((places.dir.clone(), files(places)))
}

fn files(Places { dir, common, head, configs, named, home, config, .. }: Places) -> Vec<PathBuf> {
    let mut inputs = vec![dir.join("HEAD"), dir.join("index"), common.join("packed-refs"), common.join("info/exclude"), common.join("info/attributes")];
    inputs.extend(head.map(|reference| common.join(reference)));
    inputs.extend(configs);
    inputs.extend(named.into_iter().map(|(_, file)| file));
    inputs.extend(home.map(|home| home.join(".gitconfig")));
    inputs.extend(config.into_iter().flat_map(|config| [config.join("git/config"), config.join("git/ignore"), config.join("git/attributes")]));
    inputs.sort();
    inputs.dedup();
    inputs
}

/// Files git reads, each with how it looked at one moment; `None` is a file not there.
pub(crate) type Looks = Vec<(String, Option<Stamp>)>;

pub(crate) fn looks(inputs: &[PathBuf]) -> Looks {
    inputs.iter().map(|input| (input.to_string_lossy().into_owned(), stamp(input))).collect()
}

/// Whether every input still looks as it did, but for those `may_move` names. The held listing and
/// `variance daemon` both ask this, so an input that moved for one moved for the other.
pub(crate) fn stand(was: &Looks, may_move: impl Fn(&str) -> bool) -> bool {
    was.iter().all(|(input, was)| may_move(input) || stamp(Path::new(input)) == *was)
}

/// The system and the global attributes file git says it reads, as it spells them, empty for one it reads none of;
/// `None` where git could not say, as git before 2.42 names neither to `git var`.
pub(crate) fn attribute_files(root: &str) -> Option<[String; 2]> {
    let listed = String::from_utf8(git::git(root, &["var", "-l"], None)?).ok()?;
    let named = |key: &str| listed.lines().find_map(|line| line.strip_prefix(key)?.strip_prefix('=')).map(str::to_owned);
    Some([named("GIT_ATTR_SYSTEM")?, named("GIT_ATTR_GLOBAL")?])
}

/// Whether git reads attributes under the setting `key`: the `attr` section, such as the tree it reads them from,
/// the file it reads them from beside the repository's own, how it matches their patterns, and whether the
/// repository is bare, where it reads them from HEAD's tree, as git-config(1) names them. A moved one is named;
/// [`attribute_inputs`] lists the files too.
fn reads_attributes(key: &str) -> bool {
    key.starts_with("attr.") || key == "core.attributesfile" || key == "core.ignorecase" || key == "core.bare"
}

/// What says, outside the checkout's own `.gitattributes`, what attributes git gives a path.
pub(crate) struct AttributeInputs {
    /// The files git reads them from: `info/attributes`, and the attributes file configuration names,
    /// or the one beside home where it names none.
    pub files: Vec<PathBuf>,
    /// The settings it reads them under ([`reads_attributes`]), each with its value, in key order.
    /// The configuration files that hold them are not inputs: their other settings decide no attribute,
    /// and a branch git starts to track rewrites the file.
    pub settings: Vec<(String, Option<String>)>,
}

/// What says what attributes git in the checkout at `root` gives a path; `None` when git did not answer.
pub(crate) fn attribute_inputs(root: &str) -> Option<AttributeInputs> {
    let Places { common, named, config, settings, .. } = places(root, false)?;
    let mut files = vec![common.join("info/attributes")];
    // Which files Git for Windows reads turns on more than `HOME`, so git is asked there. Git before 2.42 cannot say,
    // which folds the map on every run, so elsewhere the configured file and the one beside home are taken.
    if cfg!(windows) {
        files.extend(attribute_files(root)?.into_iter().filter(|file| !file.is_empty()).map(|file| Path::new(root).join(file)));
    } else {
        files.extend(named.into_iter().filter(|(key, _)| key == "core.attributesfile").map(|(_, file)| file));
        files.extend(config.map(|config| config.join("git/attributes")));
    }
    files.sort();
    files.dedup();
    Some(AttributeInputs { files, settings })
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

/// The key and optional value from each row of a NUL-delimited git config answer.
pub(crate) fn config_entries(listed: &str) -> impl Iterator<Item = (&str, Option<&str>)> {
    listed.split_terminator('\0').map(|entry| entry.split_once('\n').map_or((entry, None), |(key, value)| (key, Some(value))))
}

/// The driver named by a git filter configuration key.
pub(crate) fn filter_driver(key: &str) -> Option<&str> {
    key.strip_prefix("filter.").and_then(|rest| rest.rsplit_once('.')).map(|(name, _)| name)
}

/// Whether any object replacement exists. The caller cannot use physical
/// object names as authoritative while Git may read a replacement instead.
pub(crate) fn replaced(root: &Path) -> Option<bool> {
    let base = match std::env::var("GIT_REPLACE_REF_BASE") {
        Ok(base) => base,
        Err(std::env::VarError::NotPresent) => "refs/replace/".to_owned(),
        Err(_) => return None,
    };
    Some(!git::git(root.to_str()?, &["for-each-ref", "--count=1", "--format=%(refname)", &base], None)?.is_empty())
}
