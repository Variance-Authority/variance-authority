//! Bounded questions over the separately published dependency corpus.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use napi_derive::napi;
use rustc_hash::FxHashMap;
use serde::Serialize;

use super::describing::{described, wanted, Described};
use super::view::{read, Lexicon, Row};
use super::{Api, Readme};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Match {
    source: &'static str,
    pub(crate) name: String,
    pub(crate) specifier: String,
    pub(crate) kind: String,
    pub(crate) package: String,
    /// The manifest that declares it, or the one it was imported under.
    pub(crate) manifest: String,
    /// The installed package's own manifest: which copy of it answered.
    #[serde(skip_serializing_if = "Option::is_none")]
    installed: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) declared_as: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) imports: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) site: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) summary: Option<String>,
    imported: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) signature: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) doc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) declaration_provider: Option<String>,
}

/// A package the workspace can resolve that publishes no names to match against, and what it ships instead.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Silent {
    pub(crate) package: String,
    pub(crate) specifier: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) version: Option<String>,
    /// The installed package's own manifest: which copy of it is silent.
    #[serde(skip_serializing_if = "Option::is_none")]
    installed: Option<String>,
    pub(crate) reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) readme: Option<Readme>,
    imported: bool,
}

/// `silent` is asked for by an exact name only: a search over words has no name to be silent about.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Matches {
    pub(crate) total: u32,
    pub(crate) shown: Vec<Match>,
    pub(crate) silent: Vec<Silent>,
    pub(crate) scope: Scope,
    /// Packages whose own words describe the question, asked for by words rather than one name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) described: Option<Vec<Described>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) described_total: Option<u32>,
    /// Why no package was asked to describe the question, when the catalogue cannot answer it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) described_unread: Option<String>,
}

/// What the question searched, so an empty answer says how much it looked at.
#[derive(Serialize)]
pub(crate) struct Scope {
    /// Manifests whose declared and imported dependencies were searched, by path.
    pub(crate) owners: Vec<String>,
    /// Distinct packages those manifests offered to the question.
    pub(crate) packages: u32,
    /// The manifests that own the paths the question stood at; absent when it stood nowhere.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) location: Option<Vec<String>>,
}

fn summary(doc: &str) -> String {
    let paragraph = doc.split("\n\n").next().unwrap_or(doc).split_whitespace().collect::<Vec<_>>().join(" ");
    paragraph.chars().take(180).collect()
}

fn matches(api: &Api, row: &Row, query: &str, exact: bool) -> Vec<Match> {
    api.names.as_deref().unwrap_or(&[]).iter().filter(|name| {
        if exact { name.name == query } else {
            [row.package, row.specifier, name.name.as_str(), name.doc.as_deref().unwrap_or("")]
                .iter().any(|field| field.to_lowercase().contains(query))
        }
    }).map(|name| Match {
        source: "third-party", name: name.name.clone(), specifier: row.specifier.to_owned(),
        kind: name.kind.clone(), package: row.package.to_owned(), manifest: row.owner.to_owned(),
        installed: api.runtime.as_ref().or(api.declarations.as_ref()).map(|identity| identity.manifest.clone()),
        declared_as: row.declared_as.map(str::to_owned), imports: row.imports, site: row.site.clone(),
        version: api.runtime.as_ref().or(api.declarations.as_ref()).map(|identity| identity.version.clone()),
        summary: name.doc.as_deref().map(summary), imported: row.imported == Some(true),
        at: exact.then(|| name.at.clone()), line: exact.then_some(name.line),
        signature: if exact { name.signature.clone() } else { None },
        doc: if exact { name.doc.clone() } else { None },
        declaration_provider: if exact { api.declarations.as_ref().filter(|declarations|
            Some(declarations.name.as_str()) != api.runtime.as_ref().map(|runtime| runtime.name.as_str()))
            .map(|declarations| format!("{}@{}", declarations.name, declarations.version)) } else { None },
    }).collect()
}

/// Read the corpus and return only matching names, counted before the cap.
/// `files=None` asks the whole checkout; an empty vector asks an empty area.
#[napi(catch_unwind)]
pub fn query_dependency_lexicon(path: String, sites: String, query: String, files: Option<Vec<String>>,
    exact: bool, package: Option<String>, limit: u32) -> napi::Result<Option<String>> {
    query_matches(path, sites, query, files, exact, package, limit)?
        .map(|answer| serde_json::to_string(&answer).map_err(|error| napi::Error::from_reason(error.to_string())))
        .transpose()
}

/// The lexicon's files in the layer `directory`: the catalogue, then the sites beside it.
pub(crate) fn files(directory: &std::path::Path) -> (std::path::PathBuf, std::path::PathBuf) {
    (directory.join("dependency-lexicon.bin"), directory.join("dependency-lexicon.sites.bin"))
}

/// The installed declarations named exactly `name`, usable at `files` when they are named, else anywhere in the checkout.
pub(crate) fn exact_dependencies(directory: &std::path::Path, name: &str, files: Option<Vec<String>>, package: Option<&str>, limit: u32) -> Option<Option<Matches>> {
    let (catalogue, sites) = self::files(directory);
    query_matches(catalogue.to_str()?.to_owned(), sites.to_str()?.to_owned(), name.to_owned(), files, true, package.map(str::to_owned), limit).ok()
}

#[cfg(feature = "standalone-cli")]
pub(crate) fn search_dependencies(directory: &std::path::Path, query: &str, files: Option<Vec<String>>, limit: u32) -> Option<Option<Matches>> {
    let (catalogue, sites) = self::files(directory);
    query_matches(catalogue.to_str()?.to_owned(), sites.to_str()?.to_owned(), query.to_owned(), files, false, None, limit).ok()
}

fn query_matches(path: String, sites: String, query: String, files: Option<Vec<String>>,
    exact: bool, package: Option<String>, limit: u32) -> napi::Result<Option<Matches>> {
    let Some((catalogue, held)) = read(&path, &sites)? else { return Ok(None) };
    let lexicon = Lexicon::open(&catalogue, held.as_deref())?;
    let allowed = files.as_ref().map(|files| lexicon.located(files));
    let query = if exact { query } else { query.to_lowercase() };
    let catalogue = &lexicon.catalogue;
    let describing = !exact && catalogue.stems_older().is_none();
    // The entries that can answer: decoded below as before, so the tables decide only what is not decoded.
    let candidates = catalogue.finds().map(|finds| {
        let mut wanted_entries = vec![false; catalogue.entries()];
        if exact { finds.named(catalogue.id_of(&query), package.is_some(), &mut wanted_entries) } else {
            finds.containing(&query, &mut wanted_entries);
            if let Some((stems, needed)) = wanted(&query).filter(|_| describing) {
                finds.stemmed(stems.iter().map(|stem| catalogue.id_of(stem)), needed, &mut wanted_entries);
            }
        }
        wanted_entries
    });
    let mut looked = (BTreeSet::<&str>::new(), BTreeSet::<&str>::new());
    // Rows repeat a package and a specifier across owners, so each is lowered and matched once.
    let mut holds = FxHashMap::<&str, bool>::default();
    // A pair's offers come one after another, so its owner and package are counted once, not once per offer.
    let mut counted: Option<(&str, &str)> = None;
    let (rows, _) = lexicon.rows(allowed.as_ref(), &mut |owner, row_package, specifier, entry| {
        if package.as_ref().is_some_and(|wanted| wanted != row_package && wanted != specifier) { return false; }
        let readable = match catalogue.finds() { Some(finds) => finds.readable(entry), None => lexicon.api(entry).is_some() };
        if !readable { return false; }
        if counted != Some((owner, row_package)) {
            looked.0.insert(owner);
            looked.1.insert(row_package);
            counted = Some((owner, row_package));
        }
        let Some(candidates) = &candidates else { return true };
        candidates[entry as usize] || !exact && [row_package, specifier].into_iter()
            .any(|field| *holds.entry(field).or_insert_with(|| field.to_lowercase().contains(query.as_str())))
    });
    let mut found = BTreeMap::<(&str, String, String, String), Match>::new();
    let mut searched = HashMap::<(u32, &str), Vec<Match>>::new();
    let mut silent = BTreeMap::<(&str, &str), Silent>::new();
    let mut read = Vec::new();
    for row in &rows {
        let Some(api) = lexicon.api(row.entry) else { continue };
        let entry = lexicon.entry_id(row.entry);
        read.push((row, api));
        // Unasked, a package silent about every name with no README to read has nothing to say about this one.
        let told = package.is_some() || super::finds::told_by_readme(api);
        if let (true, true, Some(reason)) = (exact, told, api.unavailable.as_ref()) {
            let imported = row.imported == Some(true);
            if silent.get(&(entry, row.specifier)).is_none_or(|prior| !prior.imported && imported) {
                silent.insert((entry, row.specifier), Silent {
                    package: row.package.to_owned(), specifier: row.specifier.to_owned(),
                    version: api.runtime.as_ref().map(|identity| identity.version.clone()),
                    installed: api.runtime.as_ref().map(|identity| identity.manifest.clone()),
                    reason: reason.clone(), readme: api.readme.clone(), imported,
                });
            }
        }
        let candidates = searched.entry((row.entry, row.specifier)).or_insert_with(|| matches(api, row, &query, exact));
        for mut hit in candidates.iter().cloned() {
            hit.imported = row.imported == Some(true);
            hit.manifest = row.owner.to_owned();
            hit.declared_as = row.declared_as.map(str::to_owned);
            hit.imports = row.imports;
            hit.site = row.site.clone();
            let key = (entry, hit.specifier.clone(), hit.name.clone(), hit.kind.clone());
            let prior = found.get(&key);
            if prior.is_none_or(|prior| !prior.imported && hit.imported) { found.insert(key, hit); }
        }
    }
    let total = found.len() as u32;
    let mut shown: Vec<Match> = found.into_values().collect();
    // A door that declares nothing is no fallback when its installed copy declares the name
    // through another: decided over every match, before the limit cuts them.
    let answered: BTreeSet<&str> = shown.iter().filter_map(|hit| hit.installed.as_deref()).collect();
    let silent: Vec<Silent> = silent.into_values()
        .filter(|one| one.installed.as_deref().is_none_or(|installed| !answered.contains(installed))).collect();
    shown.sort_by(|a, b| b.imported.cmp(&a.imported)
        .then_with(|| (&a.specifier, &a.name, &a.kind).cmp(&(&b.specifier, &b.name, &b.kind))));
    shown.truncate(limit as usize);
    let older = lexicon.catalogue.stems_older();
    let described_unread = older.filter(|_| !exact)
        .map(|version| format!("The dependency lexicon was written at version {version}, whose stems this release does not compare"));
    let words = if !describing { None } else { described(&query, read.iter().copied(), limit as usize) };
    let (described_total, described) = match words { Some((total, shown)) => (Some(total), Some(shown)), None => (None, None) };
    Ok(Some(Matches { total, shown, silent, described, described_total, described_unread,
        scope: Scope { owners: looked.0.into_iter().map(str::to_owned).collect(), packages: looked.1.len() as u32,
            location: allowed.map(|allowed| { let mut held: Vec<String> = allowed.into_iter().map(str::to_owned).collect(); held.sort_unstable(); held }) } }))
}
