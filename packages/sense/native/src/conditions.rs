//! The export conditions a `tsconfig` adds: `compilerOptions.customConditions`.
//!
//! A workspace that points its packages' `exports` at source under a condition
//! of its own — `"@tanstack/custom-condition": "./src/index.ts"` beside an
//! `import` that names a `build/` directory git does not track — tells
//! TypeScript so in `customConditions`, and TypeScript is the owner of what the
//! specifier means. `oxc_resolver` finds the `tsconfig` that governs a file
//! (`Resolver::find_tsconfig`) but does not parse this option, so this module
//! reads it from the file that resolver chose, following `extends` the way
//! TypeScript does: a config that sets the option replaces what it inherits,
//! `null` clears it, and of several bases the last one wins.
//!
//! The JavaScript oracle reads the same option by the same rule
//! (`src/conditions.ts`), and the two are compared on a fixture.
//!
//! The emit options (`emitted.rs`) inherit along the same chain, so both are
//! asked of `Configs`, which reads each file of the chain once in a scan.

// compass: variance-authority.reach.source-scan

use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, OnceLock};

use dashmap::DashMap;
use rustc_hash::FxBuildHasher;
use serde_json::{Map, Value};

use crate::listing::Listing;
use crate::publication_inputs::{Look, Seen};
use crate::workspace_members::Tracked;

/// What one config file says by itself: its `compilerOptions`, and the files
/// its `extends` names, the last first.
struct Config {
    directory: PathBuf,
    options: Map<String, Value>,
    bases: Vec<PathBuf>,
}

/// What one config path holds: no config, a config, or a config the checkout
/// holds and does not read, with why: the disk refuses it, git's blob is not
/// the file checkout writes, or it is not JSON.
#[derive(Clone)]
enum Held {
    Absent,
    Config(Arc<Config>),
    Unreadable(String),
}

/// What a config chain sets for one option, as [`Configs::setting`] walks it.
pub(crate) struct Setting<T> {
    /// What the configs the walk read set: `None` where none of them names
    /// the option.
    pub(crate) value: Option<T>,
    /// Why the first config of the chain the walk met before `value`'s was
    /// held and not read: the disk refuses it, git's blob is not the file
    /// checkout writes, or it is not JSON.
    pub(crate) unread: Option<String>,
}

impl<T> Setting<T> {
    /// The setting as a reader that refuses a chain it cannot read takes it,
    /// as TypeScript does.
    pub(crate) fn read(self) -> Result<Option<T>, String> {
        match self.unread {
            Some(why) => Err(why),
            None => Ok(self.value),
        }
    }
}

/// One scan's reading of its `tsconfig` files. A base a thousand packages
/// extend is asked for once per option per package, so each file is read and
/// parsed once and kept while the scan's resolvers live; the next scan reads
/// the disk again.
#[derive(Clone, Default)]
pub struct Configs {
    /// One cell per file, so resolvers asking at once read it once.
    files: Arc<DashMap<PathBuf, Arc<OnceLock<Held>>, FxBuildHasher>>,
    /// Where a publication notes what it read, when one does.
    pub(crate) seen: Option<Arc<Seen>>,
    /// The checkout a config is read from where a sparse checkout leaves it
    /// out of the disk; the disk alone when none is given.
    pub(crate) tracked: Option<Arc<Tracked>>,
    /// The listed root, whose member list answers an `extends` that names a
    /// member, with or without an install.
    pub(crate) listed: Option<(PathBuf, Arc<Listing>)>,
}

impl Configs {
    /// A reading of the configs `tracked` holds: off the disk, or from git's
    /// objects for one a sparse checkout leaves out.
    pub(crate) fn over(tracked: Arc<Tracked>) -> Configs {
        Configs { tracked: Some(tracked), ..Configs::default() }
    }

    /// A reading of the configs off the disk, an `extends` naming a member
    /// answered by the member list of `listed` where one is given.
    pub(crate) fn listed(listed: Option<(PathBuf, Arc<Listing>)>) -> Configs {
        Configs { listed, ..Configs::default() }
    }

    /// What a config chain says about `customConditions`: nothing, or a list,
    /// where a `null` in the chain is the empty list, as
    /// [`Configs::setting`] walks the chain.
    pub(crate) fn custom_conditions(&self, tsconfig: &Path) -> Setting<Vec<String>> {
        let Setting { value, unread } = self.setting(tsconfig, "customConditions");
        let value = value.map(|(value, _)| match value {
            Value::Array(names) => names.iter().filter_map(Value::as_str).map(str::to_owned).collect(),
            _ => Vec::new(),
        });
        Setting { value, unread }
    }

    /// A compiler option as the config chain sets it, with the directory of
    /// the config that wrote it. The nearest config that names it wins, and of
    /// several bases the last one. A config of the chain that is held and not
    /// read is passed over, and the walk goes on to the next base; the answer
    /// carries why the first one met was not read, and each caller decides
    /// what that means: TypeScript refuses a chain it cannot read, a scan
    /// reads the rest of it.
    pub(crate) fn setting(&self, path: &Path, name: &str) -> Setting<(Value, PathBuf)> {
        let mut unread = None;
        let value = self.inherited(path, name, &mut Vec::new(), &mut unread);
        Setting { value, unread }
    }

    fn inherited(&self, path: &Path, name: &str, seen: &mut Vec<PathBuf>, unread: &mut Option<String>) -> Option<(Value, PathBuf)> {
        if seen.iter().any(|known| known == path) {
            return None;
        }
        seen.push(path.to_owned());
        let config = match self.config(path) {
            Held::Config(config) => config,
            Held::Unreadable(why) => {
                unread.get_or_insert(why);
                return None;
            }
            Held::Absent => return None,
        };
        if let Some(value) = config.options.get(name) {
            return Some((value.clone(), config.directory.clone()));
        }
        config.bases.iter().find_map(|base| self.inherited(base, name, seen, unread))
    }

    fn config(&self, path: &Path) -> Held {
        let known = self.files.get(path).map(|cell| Arc::clone(&cell));
        let cell = known.unwrap_or_else(|| Arc::clone(&self.files.entry(path.to_owned()).or_default()));
        cell.get_or_init(|| {
            if let Some(seen) = &self.seen { seen.disk(path, Look::Whole) }
            read(path, self)
        }).clone()
    }
}

fn read(path: &Path, configs: &Configs) -> Held {
    let tracked = configs.tracked.as_deref();
    let held = match tracked {
        Some(tracked) => tracked.held(path),
        None => match std::fs::read(path) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(format!("{} could not be read: {error}", path.display())),
        },
    };
    let mut bytes = match held {
        Ok(Some(bytes)) => bytes,
        Ok(None) => return Held::Absent,
        Err(why) => return Held::Unreadable(why),
    };
    if bytes.starts_with(b"\xEF\xBB\xBF") {
        bytes.drain(..3);
    }
    let not_json = |why: &dyn std::fmt::Display| Held::Unreadable(format!("{} is not readable JSON: {why}", path.display()));
    if let Err(why) = json_strip_comments::strip_slice(&mut bytes) {
        return not_json(&why);
    }
    let mut config = match bytes.iter().all(u8::is_ascii_whitespace) {
        true => Value::Null,
        false => match serde_json::from_slice(&bytes) {
            Ok(config) => config,
            Err(why) => return not_json(&why),
        },
    };
    let Some(directory) = path.parent().map(Path::to_owned) else { return Held::Absent };
    let bases: Vec<&str> = match config.get("extends") {
        Some(Value::String(one)) => vec![one.as_str()],
        Some(Value::Array(many)) => many.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    };
    let bases = bases.into_iter().rev().filter_map(|base| extended(&directory, base, configs)).collect();
    let options = match config.get_mut("compilerOptions").map(Value::take) {
        Some(Value::Object(options)) => options,
        _ => Map::new(),
    };
    Held::Config(Arc::new(Config { directory, options, bases }))
}

/// The file an `extends` entry names: a path, a workspace member by its name
/// beneath a listed root, or a package under a `node_modules` above the
/// config. A `#` import is not followed.
fn extended(directory: &Path, specifier: &str, configs: &Configs) -> Option<PathBuf> {
    let (seen, tracked) = (configs.seen.as_deref(), configs.tracked.as_deref());
    // FIXME: a package `extends` is read as the path `node_modules/<specifier>`
    // and never through the package's `exports`, which `oxc_resolver` follows
    // for the governing module resolver. A base published only behind
    // `exports` is missed here and found there, so conditions and resolution can read one
    // `tsconfig` under different bases.
    if specifier.starts_with('/') || specifier.starts_with('.') {
        return config_file(&normalize(&directory.join(specifier)), seen, tracked);
    }
    if specifier.starts_with('#') || specifier.is_empty() {
        return None;
    }
    if let Some((root, listing)) = configs.listed.as_ref().filter(|(root, _)| directory.starts_with(root)) {
        let links = listing.links(root);
        if let Some(seen) = seen { seen.listed(root, 'm', || links.answer()) }
        if let Some(member) = links.reached(root, specifier) {
            return config_file(&member, seen, tracked);
        }
    }
    directory
        .ancestors()
        .find_map(|at| config_file(&at.join("node_modules").join(specifier), seen, tracked))
}

/// The order `oxc_resolver` loads an extended config in: the file, a
/// directory's `tsconfig.json`, then the name with `.json` added, each path
/// noted in `seen` before it is asked about.
fn config_file(path: &Path, seen: Option<&Seen>, tracked: Option<&Tracked>) -> Option<PathBuf> {
    let note = |at: &Path| if let Some(seen) = seen { seen.disk(at, Look::Whole) };
    let is_file = |at: &Path| tracked.map_or_else(|| at.is_file(), |tracked| tracked.is_file(at));
    note(path);
    if is_file(path) {
        return Some(path.to_owned());
    }
    let chosen = if tracked.map_or_else(|| path.is_dir(), |tracked| tracked.is_dir(path)) {
        path.join("tsconfig.json")
    } else {
        let mut named = path.as_os_str().to_owned();
        named.push(".json");
        PathBuf::from(named)
    };
    note(&chosen);
    is_file(&chosen).then_some(chosen)
}

pub(crate) fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(files: &[(&str, &str)]) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "sense-conditions-{}-{}",
            std::process::id(),
            files.len()
        ));
        let _ = std::fs::remove_dir_all(&root);
        for (path, text) in files {
            let at = root.join(path);
            std::fs::create_dir_all(at.parent().unwrap()).unwrap();
            std::fs::write(at, text).unwrap();
        }
        root
    }

    #[test]
    fn a_child_replaces_and_null_clears() {
        let root = fixture(&[
            (
                "tsconfig.json",
                "{ // comment\n \"compilerOptions\": { \"customConditions\": [\"@acme/source\"], }, }",
            ),
            ("a/tsconfig.json", "{ \"extends\": \"../tsconfig.json\" }"),
            (
                "b/tsconfig.json",
                "{ \"extends\": \"../tsconfig\", \"compilerOptions\": { \"customConditions\": null } }",
            ),
            (
                "c/tsconfig.json",
                "{ \"extends\": [\"../tsconfig.json\", \"./other.json\"] }",
            ),
            (
                "c/other.json",
                "{ \"compilerOptions\": { \"customConditions\": [\"other\"] } }",
            ),
            ("d/tsconfig.json", "{}"),
        ]);
        let of = |dir: &str| Configs::default().custom_conditions(&root.join(dir).join("tsconfig.json")).read();

        assert_eq!(of(""), Ok(Some(vec!["@acme/source".to_owned()])));
        assert_eq!(of("a"), Ok(Some(vec!["@acme/source".to_owned()])));
        assert_eq!(of("b"), Ok(Some(Vec::new())));
        assert_eq!(of("c"), Ok(Some(vec!["other".to_owned()])));
        assert_eq!(of("d"), Ok(None));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_config_that_does_not_parse_is_unreadable_not_absent_through_the_chain() {
        let root = std::env::temp_dir().join(format!("sense-conditions-unreadable-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for (path, text) in [("broken/tsconfig.json", "{ \"compilerOptions\": "), ("child/tsconfig.json", "{ \"extends\": \"../broken/tsconfig.json\" }")] {
            std::fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
            std::fs::write(root.join(path), text).unwrap();
        }
        let configs = Configs::default();
        let of = |dir: &str| configs.custom_conditions(&root.join(dir).join("tsconfig.json")).read();

        assert_eq!(of("absent"), Ok(None));
        for dir in ["broken", "child"] {
            let why = of(dir).unwrap_err();
            assert!(why.starts_with(&format!("{} is not readable JSON: ", root.join("broken/tsconfig.json").display())), "{why}");
        }
        let _ = std::fs::remove_dir_all(&root);
    }
}
