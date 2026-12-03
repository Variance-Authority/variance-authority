//! Where a checkout's source index and records live: the cache layers a
//! reader finds from the checkout's path, its configuration and the
//! environment, the addon and the standalone executable alike.

// compass: variance-authority.reach.source-index

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use napi_derive::napi;
use serde_json::Value;

/// A checkout's own cache layer over its primary checkout's.
pub(crate) struct Layers {
    pub(crate) top: PathBuf,
    pub(crate) base: PathBuf,
    pub(crate) cache: PathBuf,
    #[cfg_attr(not(feature = "standalone-cli"), allow(dead_code))]
    pub(crate) primary: PathBuf,
    pub(crate) primary_cache: PathBuf,
    /// The top of the checkout `root` is in: the directory holding its `.git`.
    checkout: PathBuf,
}

impl Layers {
    /// The layers of the checkout at `root`, or why they cannot be found.
    pub(crate) fn found(root: &Path) -> Result<Self, String> {
        if std::env::var_os("GIT_DIR").is_some() || std::env::var_os("GIT_WORK_TREE").is_some() {
            return Err("GIT_DIR or GIT_WORK_TREE is set, so the checkout git reads may not be the one the working directory is in; unset them to ask from here".to_owned());
        }
        let primary = primary_checkout(root);
        let checkout = root.ancestors().find(|at| at.join(".git").exists()).unwrap_or(root);
        let cache = cache_found(checkout)?;
        let layer = |cache: &Path| -> Result<PathBuf, String> {
            Ok(cache.join("test-selection").join(checkout_key(&primary, cache).ok_or_else(|| unspelled(cache))?))
        };
        let primary_cache = if primary == root { cache.clone() } else { cache_found(&primary)? };
        let base = layer(&primary_cache)?;
        let top = if primary == root {
            base.clone()
        } else {
            layer(&cache)?.join(".work").join(checkout_key(root, &cache).ok_or_else(|| unspelled(&cache))?)
        };
        Ok(Self { top, base, cache, primary, primary_cache, checkout: checkout.to_owned() })
    }

    /// Where this checkout's parse stores lie: its own cache's, then its
    /// primary checkout's, then the ones either of those started from
    /// (`started_through`). The primary is the one the checkout's top names, so
    /// a root below a worktree's top reads the store its primary checkout fills.
    pub(crate) fn parse_store_paths(&self) -> Option<Vec<String>> {
        let store = |cache: &Path| cache.join("test-selection/.parses/parses.bin").into_os_string().into_string().ok();
        let mut stores = vec![store(&self.cache)?];
        let primary = primary_checkout(&self.checkout);
        let primary_cache = if primary == self.checkout { self.cache.clone() } else { cache_found(&primary).ok()? };
        if primary_cache != self.cache {
            stores.push(store(&primary_cache)?);
        }
        started_through(&mut stores);
        Some(stores)
    }

    #[cfg(feature = "standalone-cli")]
    pub(crate) fn at(root: &Path) -> Option<Self> {
        Self::found(root).ok()
    }
}

/// Beside a parse store: the paths, one to a line, of the other checkouts' stores
/// the indexes beside it started from, whose parses and signatures stand for the
/// records they took. A store can be shared by checkouts seeded from different
/// donors, so the record is a set.
const STARTED_FROM: &str = ".started-from";

/// The stores the record beside `store` names, in the order they were added.
fn started_of(store: &str) -> Vec<String> {
    std::fs::read_to_string(format!("{store}{STARTED_FROM}")).map(|held| held.lines().map(str::to_owned).collect()).unwrap_or_default()
}

/// Record that the own store `own` started from `other`, so every later reader
/// of this checkout, an update or `ask grep`, reads `other` after its own and
/// never writes it. `other` is added to the stores already named, never put in
/// their place. Only the checkout's own layer is written; a record that cannot
/// be written leaves those readers to open the files themselves.
pub(crate) fn started_from(own: &str, other: &str) {
    let mut held = started_of(own);
    if held.iter().any(|from| from == other) {
        return;
    }
    held.push(other.to_owned());
    let _ = crate::journey_output::replace(&format!("{own}{STARTED_FROM}"), held.join("\n").as_bytes());
}

/// Add to `stores` the stores each listed one started from, nearest first, the
/// ones added included: a checkout seeded from one that was itself seeded parsed
/// nothing either, so its parses are where that one's record points, and a
/// store listed for any reason, the primary's among them, may have started from
/// another. A store already listed is not added again.
/// bound: one store per checkout seeded in turn
pub(crate) fn started_through(stores: &mut Vec<String>) {
    let mut next = 0;
    while next < stores.len() {
        for from in started_of(&stores[next]) {
            if Path::new(&from).is_absolute() && !stores.contains(&from) {
                stores.push(from);
            }
        }
        next += 1;
    }
}

/// The parse stores of the checkout `root` is in, its own cache's first, then
/// its primary checkout's, then the ones either started from; `null` where its
/// layers cannot be found. An update in JavaScript asks it, so the stores it
/// fills are the ones `ask grep` reads.
/// bound: two stores, and one per checkout seeded in turn
#[napi(js_name = "parseStorePaths")]
pub fn parse_stores_of(root: String) -> Option<Vec<String>> {
    Layers::found(Path::new(&root)).ok()?.parse_store_paths()
}

fn unspelled(cache: &Path) -> String {
    format!("the cache path {} is not UTF-8", cache.display())
}

pub(crate) fn primary_checkout(root: &Path) -> PathBuf {
    let named = std::fs::read_to_string(root.join(".git")).ok().and_then(|pointer| {
        pointer.lines().find_map(|line| line.strip_prefix("gitdir:")).map(|path| root.join(path.trim()))
    });
    if let Some(git_dir) = named {
        if let Some(worktrees) = git_dir.parent().filter(|path| path.ends_with(".git/worktrees")) {
            if let Some(primary) = worktrees.parent().and_then(Path::parent) {
                return physical(primary);
            }
        }
    }
    root.to_owned()
}

/// The checkout's `variance.config.json`, absent when it has none, or why it does not read.
pub(crate) fn config_read(checkout: &Path) -> Result<Option<Value>, String> {
    let at = checkout.join("variance.config.json");
    match std::fs::read(&at) {
        Ok(bytes) => serde_json::from_slice(&bytes).map(Some).map_err(|error| format!("{} does not parse: {error}", at.display())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("{} does not open: {error}", at.display())),
    }
}

#[cfg(feature = "standalone-cli")]
pub(crate) fn root_config(checkout: &Path) -> Option<Option<Value>> {
    config_read(checkout).ok()
}

fn cache_found(checkout: &Path) -> Result<PathBuf, String> {
    if let Some(named) = config_read(checkout)?.as_ref().and_then(|config| config.get("cacheRoot")) {
        return named.as_str().filter(|name| !name.is_empty()).map(|name| crate::conditions::normalize(&checkout.join(name)))
            .ok_or_else(|| format!("the `cacheRoot` of {} is not a path", checkout.join("variance.config.json").display()));
    }
    Ok(std::env::var_os("VARIANCE_AUTHORITY_CACHE").map(PathBuf::from).filter(|path| path.is_absolute())
        .map(|path| crate::conditions::normalize(&path)).unwrap_or_else(|| checkout.join("node_modules/.cache/variance-authority")))
}

pub(crate) fn physical(path: &Path) -> PathBuf {
    let canonical = path.canonicalize().or_else(|_| {
        let parent = path.parent().ok_or_else(|| io::Error::from(ErrorKind::NotFound))?;
        let name = path.file_name().ok_or_else(|| io::Error::from(ErrorKind::NotFound))?;
        Ok::<_, io::Error>(physical(parent).join(name))
    });
    let canonical = canonical.unwrap_or_else(|_| path.to_owned());
    if cfg!(windows) {
        if let Some(text) = canonical.to_str() {
            if let Some(unc) = text.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{unc}"));
            }
            if let Some(drive) = text.strip_prefix(r"\\?\") {
                return PathBuf::from(drive);
            }
        }
    }
    canonical
}

fn checkout_key(checkout: &Path, cache: &Path) -> Option<String> {
    let spelling = seen_from(checkout, cache);
    let digest = crate::digest::of_string(spelling.to_str()?);
    Some(digest.split_once(':')?.1.to_owned())
}

pub(crate) fn seen_from(checkout: &Path, cache: &Path) -> PathBuf {
    let cache = physical(cache);
    let mut from = cache.components().peekable();
    let mut to = checkout.components().peekable();
    let mut common = false;
    while from.peek().is_some() && from.peek() == to.peek() {
        common = true;
        from.next();
        to.next();
    }
    if common {
        let mut relative: PathBuf = from.map(|_| "..").collect();
        relative.extend(to);
        relative
    } else {
        checkout.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::{started_from, started_through};

    #[test]
    fn a_store_two_checkouts_share_lists_the_store_each_of_them_started_from() {
        let at = std::env::temp_dir().join(format!("sense-started-from-shared-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&at);
        let own = at.join("parses.bin").to_string_lossy().into_owned();
        let (first, second) = ("/first/parses.bin".to_owned(), "/second/parses.bin".to_owned());

        started_from(&own, &first);
        started_from(&own, &second);
        started_from(&own, &first);
        let mut stores = vec![own.clone()];
        started_through(&mut stores);

        assert_eq!(stores, [own, first, second], "a checkout seeded later does not take the other's store away");
    }
}
