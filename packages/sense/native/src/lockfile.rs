//! What a lockfile installs: each package's identity, and the packages it depends on.

// compass: variance-authority.reach

use std::cell::OnceCell;
use std::collections::{BTreeMap, BTreeSet};

use napi_derive::napi;
use serde_json::Value;

use crate::order::code_unit;

#[path = "lockfile_yaml.rs"]
mod yaml;

use yaml::{map_at, opening, text_at, unquoted, Map, Node};

/// Nearest first where a folder holds several.
pub(crate) const LOCKFILES: [&str; 4] = ["pnpm-lock.yaml", "yarn.lock", "package-lock.json", "npm-shrinkwrap.json"];

/// The oldest `yarn.lock` with a `__metadata.version` whose entries hold the fields read here.
const BERRY_FLOOR: f64 = 4.0;

#[derive(Default, Debug)]
pub(crate) struct Lockfile {
    format: &'static str,
    /// Every installed instance of a name, by its version, its source and its checksum.
    identities: BTreeMap<String, BTreeSet<String>>,
    dependencies: BTreeMap<String, BTreeSet<String>>,
}

impl Lockfile {
    fn add(&mut self, name: &str, identity: String) {
        if !name.is_empty() {
            self.identities.entry(name.to_owned()).or_default().insert(identity);
        }
    }

    fn depend(&mut self, name: &str, on: &str) {
        if !name.is_empty() && !on.is_empty() && name != on {
            self.dependencies.entry(name.to_owned()).or_default().insert(on.to_owned());
        }
    }

    /// Each package and one it depends on, where the lockfile installs both.
    pub(crate) fn relations(&self) -> impl Iterator<Item = (&str, &str)> {
        self.dependencies.iter().flat_map(|(name, on)| on.iter().map(move |to| (name.as_str(), to.as_str()))).filter(|(_, to)| self.identities.contains_key(*to))
    }
}

/// The packages two lockfiles install differently, sorted. Two formats spell every identity
/// differently, so between them it is every package.
pub(crate) fn changed_packages<'a>(before: &'a Lockfile, after: &'a Lockfile) -> Vec<&'a str> {
    moved(&before.identities, &after.identities, before.format != after.format)
}

/// A selection can compare several recorded commits against the same install.
/// Keep its bytes and parse it once, only when a comparison needs it.
#[napi]
pub struct InstallComparison {
    name: String,
    text: String,
    parsed: OnceCell<Result<Lockfile, String>>,
}

impl InstallComparison {
    pub(crate) fn compare(&self, before: &str) -> Result<(Vec<String>, Option<&Lockfile>), String> {
        if self.text == before {
            return Ok((Vec::new(), None));
        }
        let before = read(&self.name, before)?;
        let after = self.parsed.get_or_init(|| read(&self.name, &self.text)).as_ref().map_err(Clone::clone)?;
        let changed = changed_packages(&before, after).into_iter().map(str::to_owned).collect();
        Ok((changed, Some(after)))
    }
}

#[napi]
impl InstallComparison {
    // bound: packages in the two lockfile texts supplied by the caller.
    #[napi]
    pub fn changed(&self, before: String) -> napi::Result<Vec<String>> {
        self.compare(&before).map(|(changed, _)| changed).map_err(napi::Error::from_reason)
    }
}

#[napi]
pub fn compare_install_to(name: String, text: String) -> InstallComparison {
    InstallComparison { name, text, parsed: OnceCell::new() }
}

fn moved<'a, Identity: PartialEq>(before: &'a BTreeMap<String, Identity>, after: &'a BTreeMap<String, Identity>, mixed: bool) -> Vec<&'a str> {
    let names: BTreeSet<_> = before.keys().chain(after.keys()).collect();
    let mut changed: Vec<_> = names
        .into_iter()
        .filter(|name| mixed || before.get(*name) != after.get(*name))
        .map(String::as_str)
        .collect();
    changed.sort_unstable_by(|a, b| code_unit(a, b));
    changed
}

/// The lockfile `path` names, or why it cannot be read.
pub(crate) fn read(path: &str, text: &str) -> Result<Lockfile, String> {
    match path.rsplit('/').next().unwrap_or(path) {
        "pnpm-lock.yaml" => pnpm(text),
        "yarn.lock" if text.lines().any(|line| line.starts_with("__metadata:")) => berry(text),
        "yarn.lock" => classic(text),
        "package-lock.json" | "npm-shrinkwrap.json" => npm(text),
        name => Err(format!("{name} is not a lockfile this reads; it reads {}", LOCKFILES.join(", "))),
    }
}

/// `@scope/name` of `@scope/name@npm:^1.0.0`.
fn package_name(descriptor: &str) -> &str {
    descriptor.match_indices('@').find(|(at, _)| *at > 0).map_or(descriptor, |(at, _)| &descriptor[..at])
}

/// A lockfile's package name, for consumers holding a descriptor.
#[napi]
pub fn lock_package_name(descriptor: String) -> String {
    package_name(&descriptor).to_owned()
}

/// The public lockfile shape, with map entries expressed as arrays.
#[napi(object, object_from_js = false)]
pub struct LockfileRead {
    pub format: String,
    pub identities: Vec<Vec<String>>,
    pub dependencies: Vec<Vec<String>>,
}

// bound: package identities and dependency edges in the supplied lockfile text.
#[napi]
pub fn read_install_lockfile(name: String, text: String) -> napi::Result<LockfileRead> {
    let lock = read(&name, &text).map_err(napi::Error::from_reason)?;
    let identities = lock.identities.iter().map(|(name, instances)| {
        let mut instances: Vec<_> = instances.iter().map(String::as_str).collect();
        instances.sort_unstable_by(|a, b| code_unit(a, b));
        vec![name.clone(), instances.join(" ")]
    }).collect();
    let dependencies = lock.dependencies.iter().filter_map(|(name, on)| {
        let mut edges: Vec<_> = on.iter().filter(|to| lock.identities.contains_key(*to)).cloned().collect();
        if edges.is_empty() {
            return None;
        }
        edges.sort_unstable_by(|a, b| code_unit(a, b));
        edges.insert(0, name.clone());
        Some(edges)
    }).collect();
    Ok(LockfileRead { format: lock.format.to_owned(), identities, dependencies })
}

// bound: the two explicit lists of lockfile identities supplied by the caller.
#[napi]
pub fn changed_lock_packages(before: Vec<Vec<String>>, after: Vec<Vec<String>>, mixed: bool) -> Vec<String> {
    fn identities(entries: Vec<Vec<String>>) -> BTreeMap<String, String> {
        entries.into_iter().filter_map(|row| {
            let [name, identity] = <[String; 2]>::try_from(row).ok()?;
            Some((name, identity))
        }).collect()
    }
    moved(&identities(before), &identities(after), mixed).into_iter().map(str::to_owned).collect()
}

/// The names one heading declares, `a@^1, a@^2` among them once.
fn declared(heading: &str) -> BTreeSet<&str> {
    heading.split(',').map(|one| package_name(unquoted(one.trim()))).collect()
}

fn berry(text: &str) -> Result<Lockfile, String> {
    let root = yaml::read(text, 1)?;
    let version = map_at(&root, "__metadata").and_then(|metadata| text_at(metadata, "version"));
    let declares = version.and_then(|version| unquoted(version).parse::<f64>().ok());
    if !declares.is_some_and(|version| version.fract() == 0.0 && version >= BERRY_FLOOR) {
        let version = version.unwrap_or("(absent)");
        return Err(format!("yarn.lock declares __metadata.version {version}, and this reader reads {BERRY_FLOOR} and above"));
    }
    let mut lock = Lockfile { format: "yarn-berry", ..Lockfile::default() };
    for (heading, entry) in &root {
        let Node::Map(entry) = entry else { continue };
        let resolution = text_at(entry, "resolution");
        if *heading == "__metadata" || resolution.is_some_and(|resolution| resolution.contains("@workspace:")) {
            continue;
        }
        let identity: Vec<_> = [resolution, text_at(entry, "checksum"), text_at(entry, "version")].into_iter().flatten().map(unquoted).collect();
        let identity = identity.join(" ");
        for name in declared(heading) {
            lock.add(name, identity.clone());
            for on in map_at(entry, "dependencies").into_iter().flat_map(Map::keys) {
                lock.depend(name, on);
            }
        }
    }
    Ok(lock)
}

fn classic(text: &str) -> Result<Lockfile, String> {
    let mut lock = Lockfile { format: "yarn-classic", ..Lockfile::default() };
    let mut names = BTreeSet::new();
    let mut identity = Vec::new();
    let mut depending = false;
    for (at, raw) in text.split('\n').enumerate() {
        let indent = raw.len() - raw.trim_start().len();
        let body = raw.trim();
        if body.is_empty() || body.starts_with('#') {
            continue;
        }
        match indent {
            0 => {
                let heading = body.strip_suffix(':').ok_or_else(|| format!("line {}: `{}` is not an entry heading", at + 1, opening(body)))?;
                for name in std::mem::replace(&mut names, declared(heading)) {
                    lock.add(name, identity.join(" "));
                }
                identity.clear();
                depending = false;
            }
            2 => {
                depending = body.ends_with("Dependencies:") || body == "dependencies:";
                if let Some((_, value)) = field(body).filter(|(key, _)| !depending && matches!(*key, "version" | "resolved" | "integrity")) {
                    identity.push(value);
                }
            }
            4.. if depending => {
                if let Some((on, _)) = field(body) {
                    names.iter().for_each(|name| lock.depend(name, on));
                }
            }
            _ => {}
        }
    }
    for name in names {
        lock.add(name, identity.join(" "));
    }
    Ok(lock)
}

/// `name "value"`, as a classic `yarn.lock` writes a field.
fn field(body: &str) -> Option<(&str, &str)> {
    let (key, value) = match body.strip_prefix('"') {
        Some(quoted) => quoted.split_once('"')?,
        None => body.split_once(' ')?,
    };
    Some((key, unquoted(value.trim())))
}

fn npm(text: &str) -> Result<Lockfile, String> {
    let root: Value = serde_json::from_str(text).map_err(|error| format!("package-lock.json is not JSON: {error}"))?;
    let version = root.get("lockfileVersion");
    if !version.and_then(Value::as_f64).is_some_and(|version| version == 2.0 || version == 3.0) {
        let version = version.map_or_else(|| "undefined".to_owned(), Value::to_string);
        return Err(format!("package-lock.json declares lockfileVersion {version}, and this reader reads 2 and 3"));
    }
    let entries = root.get("packages").and_then(Value::as_object).ok_or("package-lock.json has no `packages` map to read")?;
    let mut lock = Lockfile { format: "npm", ..Lockfile::default() };
    for (path, entry) in entries {
        let Some((_, name)) = path.rsplit_once("node_modules/").filter(|_| entry.is_object()) else { continue };
        if entry.get("link") == Some(&Value::Bool(true)) {
            continue;
        }
        let part = |field: &str| entry.get(field).and_then(Value::as_str).unwrap_or_default();
        lock.add(name, [part("version"), part("resolved"), part("integrity")].join(" "));
        for section in ["dependencies", "optionalDependencies"] {
            for on in entry.get(section).and_then(Value::as_object).into_iter().flat_map(|on| on.keys()) {
                lock.depend(name, on);
            }
        }
    }
    Ok(lock)
}

/// pnpm writes the packages of `configDependencies` as a document of their own, before the install's.
fn pnpm(text: &str) -> Result<Lockfile, String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text).replace("\r\n", "\n");
    let mut lock = Lockfile { format: "pnpm", ..Lockfile::default() };
    let install = match text.strip_prefix("---\n") {
        None => (text.as_str(), 1),
        Some(rest) => {
            let (environment, install) = rest.split_once("\n---\n").ok_or("pnpm-lock.yaml holds no lockfile after its environment document")?;
            pnpm_document(&mut lock, "pnpm-lock.yaml's environment document", environment, 2)?;
            (install, 4 + environment.matches('\n').count())
        }
    };
    pnpm_document(&mut lock, "pnpm-lock.yaml", install.0, install.1)?;
    Ok(lock)
}

fn pnpm_document(lock: &mut Lockfile, name: &str, text: &str, first: usize) -> Result<(), String> {
    let root = yaml::read(text, first)?;
    let version = unquoted(text_at(&root, "lockfileVersion").unwrap_or_default());
    if !version.starts_with('9') {
        let version = if version.is_empty() { "(absent)" } else { version };
        return Err(format!("{name} declares lockfileVersion {version}, and this reader reads 9"));
    }
    let packages = map_at(&root, "packages");
    for (key, entry) in packages.into_iter().flatten() {
        let identity = match entry {
            Node::Scalar(text) => text,
            Node::Map(entry) => text_at(entry, "resolution").unwrap_or_default(),
        };
        lock.add(pnpm_name(key), format!("{} {identity}", key.strip_prefix('/').unwrap_or(key)));
    }
    for (key, entry) in map_at(&root, "snapshots").or(packages).into_iter().flatten() {
        let Node::Map(entry) = entry else { continue };
        for section in ["dependencies", "optionalDependencies"] {
            for on in map_at(entry, section).into_iter().flat_map(Map::keys) {
                lock.depend(pnpm_name(key), pnpm_name(on));
            }
        }
    }
    Ok(())
}

/// `react-dom` of `react-dom@19.0.0(react@19.0.0)`.
fn pnpm_name(key: &str) -> &str {
    let key = key.strip_prefix('/').unwrap_or(key);
    package_name(key.split('(').next().unwrap_or(key))
}

#[cfg(test)]
#[path = "lockfile_tests.rs"]
mod tests;
