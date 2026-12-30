//! Installed third-party public names, indexed on the native side of the boundary.
//!
//! The source index owns observed requests. Manifests own install intent, and the resolver owns availability.
//! The lexicon is two files of its own: a catalogue of what the manifests ask for and what the installed
//! packages offer, and the requests each source file writes, kept as a log. An edit appends its files' requests
//! to the log, and the catalogue is made again only when an owner a manifest declares, an installed package, or a
//! specifier no request asked for before moves it; a manifest edit that moves no owner only stamps it again.
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::{fs, path::Path};
use napi_derive::napi;
use serde::Serialize;
#[path = "dependency_lexicon_boundary.rs"] mod boundary;
#[path = "dependency_lexicon_build.rs"] mod build;
#[path = "dependency_lexicon_catalogue.rs"] mod catalogue;
#[path = "dependency_lexicon_codec.rs"] mod codec;
#[path = "dependency_lexicon_entry.rs"] mod entry;
#[path = "dependency_lexicon_files.rs"] mod files;
#[path = "dependency_lexicon_finds.rs"] mod finds;
#[cfg(test)]
#[path = "dependency_lexicon_finds_tests.rs"]
mod finds_tests;
#[path = "dependency_lexicon_carry.rs"]
mod carry;
#[cfg(test)]
#[path = "dependency_lexicon_carry_tests.rs"]
mod carry_tests;
#[cfg(test)]
#[path = "dependency_lexicon_keep_tests.rs"]
mod keep_tests;
#[path = "dependency_lexicon_looked.rs"] mod looked;
#[path = "dependency_lexicon_sites.rs"] mod sites;
#[path = "dependency_lexicon_stamps.rs"] mod stamps;
#[path = "dependency_lexicon_view.rs"] mod view;
#[path = "dependency_lexicon_wanted.rs"] mod wanted;
#[path = "dependency_lexicon_query.rs"]
pub(crate) mod query;
#[path = "dependency_stack.rs"]
mod stack;
#[path = "dependency_described.rs"]
pub(crate) mod describing;
#[path = "dependency_purpose.rs"]
pub(crate) mod purposes;
use purposes::Purpose;
#[path = "dependency_skills.rs"]
mod skilled;
use skilled::Skill;
use catalogue::Catalogue;
use sites::State;

#[derive(Clone, PartialEq, Eq)]
struct Identity { name: String, version: String, manifest: String }
#[derive(Clone)]
struct Name { name: String, kind: String, at: String, line: u32, signature: Option<String>, doc: Option<String> }
#[derive(Clone)]
struct Source { at: String, digest: String }
/// The `README.md` beside an installed package's manifest: where it is and how long, or why it did not read.
#[derive(Clone, Serialize)]
pub(crate) struct Readme {
    pub(crate) at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) lines: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) unreadable: Option<String>,
}
#[derive(Clone)]
struct Api {
    runtime: Option<Identity>,
    declarations: Option<Identity>,
    entrypoint: Option<String>,
    names: Option<Vec<Name>>,
    sources: Option<Vec<Source>>,
    unavailable: Option<String>,
    /// Only on an unavailable entry: the package's own prose may be all it ships.
    readme: Option<Readme>,
    /// What the package says it is for, read from the installed package at refresh.
    purpose: Option<Purpose>,
    /// The agent skills the package ships in `skills/`, read from the installed package at refresh.
    skills: Option<Vec<Skill>>,
    /// The directories its lookups chose from ([`looked`]), which no question reads.
    looked: Vec<String>,
}
/// A tracked manifest that reads as JSON: what it declares, and its `name`, empty where it gives none.
#[derive(Clone, PartialEq, Eq)]
struct Owner {
    manifest: String, directory: String, name: String,
    declared: BTreeSet<String>, kinds: BTreeMap<String, &'static str>,
}

#[napi(object)]
pub struct LexiconRefresh {
    pub path: String,
    pub sites: String,
    pub packages: u32,
    pub entrypoints: u32,
    pub reused: u32,
    pub unavailable: u32,
    /// Entries that resolved to no entrypoint; absent when the catalogue was not written again to count them.
    pub unresolved: Option<u32>,
    /// The source files whose requests this refresh recorded.
    pub appended: u32,
    /// True when the requests file was written whole, because its base or the names a request is internal to moved.
    pub rebuilt: bool,
    /// The edited manifests whose stamps the catalogue was written again with, every row kept; 0 when none was.
    pub restamped: u32,
    /// What became of the catalogue: `unchanged` when nothing was read, `kept` as it lies, `restamped` with only the
    /// edited manifests' stamps written again, or `made` again. `no checkout` when git keeps no checkout here to list,
    /// so there is no lexicon to write and nothing failed.
    #[napi(ts_type = "'unchanged' | 'kept' | 'restamped' | 'made' | 'no checkout'")]
    pub outcome: String,
    /// The line `variance index` prints for this refresh, saying what became of the catalogue.
    pub line: String,
}

/// The lexicon's line: every printer of a refresh prints it, so `outcome` is put in words once.
fn line(root: &str, one: &LexiconRefresh) -> String {
    let edited = |count: u32| format!("kept, {count} edited {} stamped again: ", if count == 1 { "manifest" } else { "manifests" });
    let outcome = match one.outcome.as_str() {
        "no checkout" => return format!("dependency lexicon: not prepared: {}", unlisted(root)),
        "unchanged" => return format!("dependency lexicon: unchanged, nothing read: {} workspace-dependency pairs, {} public entrypoints, {} unavailable, at {}", one.packages, one.entrypoints, one.unavailable, one.path),
        "kept" => "kept: ".to_owned(),
        "restamped" => edited(one.restamped),
        _ => String::new(),
    };
    let read = if !one.rebuilt && one.appended > 0 {
        format!("{} changed source {} read: ", one.appended, if one.appended == 1 { "file" } else { "files" })
    } else {
        String::new()
    };
    format!("dependency lexicon: {read}{outcome}{} workspace-dependency pairs, {} public entrypoints, {} reused, {} unavailable, at {}", one.packages, one.entrypoints, one.reused, one.unavailable, one.path)
}

fn unlisted(root: &str) -> String { format!("git could not list the checkout at {root}") }

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/")
}

fn failed(error: impl std::fmt::Display) -> napi::Error { napi::Error::from_reason(error.to_string()) }

/// Refresh the installed lexicon from Git, the source index and the package manager's resolver. No
/// per-dependency object crosses N-API.
#[napi(ts_return_type = "Promise<LexiconRefresh>")]
pub fn refresh_dependency_lexicon(
    root: String,
    index: String,
    path: String,
    sites: String,
    tsconfig: Option<napi::Either<String, bool>>,
) -> napi::bindgen_prelude::AsyncTask<crate::off_thread::OffThread<LexiconRefresh>> {
    let tsconfig = crate::resolve::Tsconfig::from_js(tsconfig);
    crate::off_thread::off_thread(move || refresh(root, index, path, sites, tsconfig))
}

/// Whether a path the catalogue beside the index at `index` was read from no longer holds what was seen there; true
/// when no catalogue can say. A refresh finds the same, so nothing it would act on is left out.
pub(crate) fn moved(root: &Path, index: &Path) -> bool {
    let bytes = index.parent().and_then(|directory| fs::read(query::files(directory).0).ok());
    let catalogue = bytes.as_deref().and_then(|bytes| Catalogue::open(bytes).ok()).filter(|catalogue| catalogue.older().is_none());
    catalogue.is_none_or(|catalogue| !stamps::moved(root, &catalogue.stamps()).is_empty())
}

/// What the requests file is to hold after a refresh: as it was, or the bytes to write past `end`, or whole. It is
/// written after the catalogue, so a refresh that stops between the two leaves a requests file that has not seen
/// the chain, and the next refresh reads that increment again.
enum Wrote { Held, None, Appended(usize, sites::Writer), Rebuilt(Vec<u8>, sites::Writer) }

pub(crate) fn refresh(root: String, index: String, path: String, sites_path: String, tsconfig: crate::resolve::Tsconfig) -> napi::Result<LexiconRefresh> {
    // Read before anything else, and once, so a chain that moves during the refresh is never recorded as the one
    // it read, nor the identity of one manifest beside the chain of another.
    let manifest = fs::read(&index).ok();
    refresh_over(root.clone(), index, manifest.as_deref(), path, sites_path, tsconfig).map(|one| LexiconRefresh { line: line(&root, &one), ..one })
}

/// `refresh` over the manifest bytes it read: the chain it follows and the source it records are theirs, whatever
/// the file at `index` holds by the time either is written.
fn refresh_over(root: String, index: String, manifest: Option<&[u8]>, path: String, sites_path: String, tsconfig: crate::resolve::Tsconfig) -> napi::Result<LexiconRefresh> {
    let root_path = Path::new(&root);
    let project = match &tsconfig {
        crate::resolve::Tsconfig::Auto => "auto".to_owned(),
        crate::resolve::Tsconfig::Off => "off".to_owned(),
        crate::resolve::Tsconfig::Named(path) => format!("file:{}", relative(root_path, path)),
    };
    let (chain, working, source) = manifest.and_then(crate::index_chain::sourced_references_of)
        .map_or((None, 0, None), |(chain, working, source)| (Some(chain), working, Some(source)));
    let base = chain.as_ref().map_or(0, |chain| chain.len().saturating_sub(working));
    let held_catalogue = fs::read(&path).ok();
    let held_sites = fs::read(&sites_path).ok();
    let (catalogue, project_inputs) = held_catalogue.as_deref().and_then(|bytes| Catalogue::open(bytes).ok())
        // An older catalogue answers questions, but nothing in it is reused: its owners or its stems were cut another way.
        .filter(|catalogue| catalogue.older().is_none())
        .and_then(|catalogue| {
            let inputs = stamps::matching_project(root_path, &project, catalogue.project)?;
            Some((catalogue, inputs))
        }).unzip();
    let state = held_sites.as_deref().and_then(State::read);
    let seen_end = state.as_ref().map_or(0, |state| state.end);
    let based = |state: &State| chain.as_ref().is_some_and(|chain| state.base.iter().copied().eq(chain[..base].iter().map(|reference| reference.digest.as_str())));
    let seen = |state: &State| chain.as_ref().is_some_and(|chain|
        state.seen.as_ref().is_some_and(|seen| seen.iter().copied().eq(chain[base..].iter().map(|reference| reference.digest.as_str()))));
    let held_stamps = catalogue.as_ref().map(Catalogue::stamps).unwrap_or_default();
    let moved = if catalogue.is_some() { stamps::moved(root_path, &held_stamps) } else { Vec::new() };
    // Stamps of old files cannot notice a newly tracked package manifest.
    let refreshed = |summary: [u32; 4], outcome: &str, appended: u32, rebuilt: bool, reused: u32, unresolved: Option<u32>| LexiconRefresh {
        path: path.clone(), sites: sites_path.clone(), packages: summary[0], entrypoints: summary[1], reused,
        unavailable: summary[3], unresolved, appended, rebuilt, restamped: 0, outcome: outcome.to_owned(), line: String::new(),
    };
    let Some(listed) = wanted::manifests(&root) else {
        return if crate::git_inputs::watched(&root).is_none() { Ok(refreshed([0; 4], "no checkout", 0, false, 0, None)) } else { Err(failed(unlisted(&root))) };
    };
    if let (Some(catalogue), Some(state)) = (catalogue.as_ref(), state.as_ref()) {
        let same_source = source.as_deref().is_some_and(|source| state.source == Some(source));
        let same_manifests = catalogue.manifests().iter().copied().eq(listed.iter().map(String::as_str));
        if same_source && same_manifests && moved.is_empty() {
            let summary = catalogue.summary();
            return Ok(refreshed(summary, "unchanged", 0, false, summary[2], None));
        }
    }

    let moved_manifests: Vec<&str> = moved.iter().copied().filter(|at| listed.binary_search_by(|held| crate::order::code_unit(held, at)).is_ok()).collect();
    // A root manifest git does not track still names the workspaces.
    let manifest_moved = !moved_manifests.is_empty() || moved.contains(&"package.json");
    let only_manifests = moved_manifests.len() == moved.len();
    // An owner row is all the catalogue takes from a manifest no reading used, so a description, a version or a
    // range edited keeps it: the manifest is a file like any other, and only its own row is read again.
    let mut compared = std::collections::HashMap::new();
    let kept = catalogue.as_ref().filter(|catalogue| catalogue.manifests().iter().copied().eq(listed.iter().map(String::as_str))
        && (!manifest_moved || only_manifests && wanted::held(root_path, catalogue, &moved_manifests, crate::publication_inputs::read)
            .map(|observed| compared = observed).is_some()));
    let (owners, internal): (Vec<Owner>, Vec<String>) = match kept {
        Some(catalogue) => { let owners = catalogue.owners(); let names = wanted::internal(&owners); (owners, names) }
        None => wanted::owners(root_path, &listed),
    };
    let internal_names: HashSet<&str> = internal.iter().map(String::as_str).collect();
    let digest = sites::internal_digest(&internal_names.iter().copied().collect::<Vec<_>>());

    let sites_file = Path::new(&sites_path);
    let wrote = match chain.as_ref() {
        None => Wrote::None,
        Some(chain) => match state.as_ref().filter(|state| based(state) && state.internal == digest) {
            Some(state) if seen(state) => Wrote::Held,
            Some(state) => match sites::increment(&index, chain, base, state, &internal_names) {
                Some(writer) => Wrote::Appended(state.end, writer),
                None => rebuilt(&index, chain, base, &internal_names, &digest)?,
            },
            None => rebuilt(&index, chain, base, &internal_names, &digest)?,
        },
    };
    let (appended, rebuilt_whole) = match &wrote {
        Wrote::Appended(_, writer) => (writer.appended, false),
        Wrote::Rebuilt(_, writer) => (writer.appended, true),
        _ => (0, false),
    };
    let names: HashSet<&str> = owners.iter().map(|owner| owner.name.as_str()).collect();
    let covered = match (&wrote, catalogue.as_ref()) {
        (_, None) => false,
        (Wrote::Appended(_, writer), Some(catalogue)) => view::covers(catalogue, &owners, &names,
            writer.written.iter().map(|(file, rows)| (file.as_str(), rows.iter().map(|(package, specifier)| (package.as_str(), specifier.as_str())).collect()))),
        (Wrote::Rebuilt(bytes, _), Some(catalogue)) => State::read(bytes).is_some_and(|state| view::covers(catalogue, &owners, &names,
            state.files().map(|(file, rows)| (file, sites::sites(rows).map(|site| (site.package, site.specifier)).collect())))),
        (Wrote::Held | Wrote::None, Some(_)) => true,
    };
    // Manifests no reading used leave every row as it was, so only their stamps are taken again.
    let settled = kept.filter(|catalogue| covered && !moved.is_empty() && only_manifests && moved.iter().all(|at| catalogue.read(at) == Some(false)));
    if covered && kept.is_some() && (moved.is_empty() || settled.is_some()) {
        let _writing = writing(&index)?;
        if let Some(catalogue) = settled {
            let paths = held_stamps.iter().map(|(at, _)| (*at).to_owned()).collect();
            let stamped = stamps::held_as(root_path, paths, &compared, &stamps::standing(catalogue, &moved), &stamps::directories(root_path, &owners));
            sites::publish(Path::new(&path), &catalogue.restamped(&stamped)).map_err(failed)?;
        }
        written(&wrote, sites_file, seen_end, source.as_deref())?;
        let summary = catalogue.as_ref().map(Catalogue::summary).unwrap_or_default();
        return Ok(LexiconRefresh { restamped: settled.map_or(0, |_| moved.len() as u32), ..refreshed(summary, if settled.is_some() { "restamped" } else { "kept" }, appended, rebuilt_whole, summary[2], None) });
    }

    // The catalogue is made over the requests the file holds now.
    let now = match &wrote {
        Wrote::None | Wrote::Held => None,
        Wrote::Appended(end, writer) => held_sites.as_ref().map(|held| { let mut bytes = held[..*end].to_vec(); bytes.extend_from_slice(writer.bytes()); bytes }),
        Wrote::Rebuilt(bytes, _) => Some(bytes.clone()),
    };
    let now_state = if matches!(wrote, Wrote::Held) { state } else { now.as_deref().and_then(State::read) };
    let (made, reused, unresolved) = build::made(root_path, owners, listed, now_state.as_ref(), catalogue.as_ref().zip(project_inputs), &moved, tsconfig);
    let _writing = writing(&index)?;
    sites::publish(Path::new(&path), &made.encode(&project)).map_err(failed)?;
    written(&wrote, sites_file, seen_end, source.as_deref())?;
    Ok(refreshed(made.summary, "made", appended, rebuilt_whole, reused, Some(unresolved)))
}

/// The requests file made whole over the chain's base, not yet written.
fn rebuilt(index: &str, chain: &[crate::index_chain::Reference], base: usize, internal: &HashSet<&str>, digest: &str) -> napi::Result<Wrote> {
    let (bytes, writer) = sites::rebuild(index, chain, base, internal, digest).ok_or_else(|| failed("the source index did not read"))?;
    Ok(Wrote::Rebuilt(bytes, writer))
}

/// The writer lock of the source index at `index`, which every publication beside it is written under: the
/// catalogue and its requests file are written as one, and a reader holding it sees both of one refresh.
fn writing(index: &str) -> napi::Result<crate::log::Locked> {
    if let Some(parent) = Path::new(index).parent() { crate::cache_folder::made(parent).map_err(failed)?; }
    crate::log::Locked::at(index, crate::log::Over::Anything).map_err(failed)?.ok_or_else(|| failed("a lock over anything is always held"))
}

/// Write what the requests file is to hold, once the catalogue that covers it stands; with no chain, there is none.
fn written(wrote: &Wrote, file: &Path, seen_end: usize, source: Option<&str>) -> napi::Result<()> {
    let end = match wrote {
        Wrote::Appended(end, writer) => { sites::append(file, *end, writer.bytes()).map_err(failed)?; end + writer.bytes().len() }
        Wrote::Rebuilt(bytes, _) => { sites::publish(file, bytes).map_err(failed)?; bytes.len() }
        Wrote::Held => seen_end,
        Wrote::None => return match fs::remove_file(file) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(failed(error)),
            _ => Ok(()),
        },
    };
    source.map_or(Ok(()), |source| sites::append(file, end, &sites::source_marker(source)).map_err(failed))
}

#[cfg(test)]
mod line_tests {
    use super::{line, LexiconRefresh};

    fn refreshed(outcome: &str, appended: u32, restamped: u32) -> LexiconRefresh {
        LexiconRefresh { path: "lexicon".to_owned(), sites: "sites".to_owned(), packages: 3, entrypoints: 2, reused: 1, unavailable: 0,
            unresolved: (outcome == "made").then_some(0), appended, rebuilt: false, restamped, outcome: outcome.to_owned(), line: String::new() }
    }

    #[test]
    fn the_line_says_what_became_of_the_catalogue() {
        assert_eq!(line("root", &refreshed("unchanged", 0, 0)), "dependency lexicon: unchanged, nothing read: 3 workspace-dependency pairs, 2 public entrypoints, 0 unavailable, at lexicon");
        assert_eq!(line("root", &refreshed("kept", 1, 0)), "dependency lexicon: 1 changed source file read: kept: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon");
        assert_eq!(line("root", &refreshed("restamped", 0, 2)), "dependency lexicon: kept, 2 edited manifests stamped again: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon");
        assert_eq!(line("root", &refreshed("made", 2, 0)), "dependency lexicon: 2 changed source files read: 3 workspace-dependency pairs, 2 public entrypoints, 1 reused, 0 unavailable, at lexicon");
    }
}

#[cfg(test)]
mod manifest_tests {
    use super::{refresh, Catalogue};
    use crate::resolve::Tsconfig;
    use std::fs;

    #[test]
    fn published_owners_and_internal_names_keep_their_own_manifest_rules_and_order() {
        let root = std::env::temp_dir().join(format!("sense-lexicon-owner-names-{}", std::process::id()));
        let root = root.to_str().unwrap();
        let file = |at: &str| std::path::Path::new(root).join(at);
        for (at, text) in [
            ("package.json", r#"{"name":"root"}"#),
            ("a/package.json", r#"{"name":"shared"}"#),
            ("a/nested/package.json", r#"{"name":"shared"}"#),
            ("array/package.json", r#"["positional",null,null,null,null,null,null,null,null]"#),
            ("broken/package.json", "{"),
            ("duplicate/package.json", r#"{"name":"first","name":"last"}"#),
            ("empty/package.json", r#"{"name":""}"#),
            ("missing/package.json", "{}"),
            ("number/package.json", r#"{"name":7,"dependencies":{"thing":"1"},"devDependencies":{"thing":"2"}}"#),
            ("unreadable/package.json", "{}"),
        ] {
            let path = file(at);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        crate::git::git(root, &["init", "-q"], None).unwrap();
        crate::git::git(root, &["add", "."], None).unwrap();
        fs::remove_file(file("unreadable/package.json")).unwrap();
        let path = |at: &str| file(at).to_str().unwrap().to_owned();
        refresh(root.to_owned(), path("index"), path("catalogue"), path("sites"), Tsconfig::Off).unwrap();
        let bytes = fs::read(file("catalogue")).unwrap();
        let catalogue = Catalogue::open(&bytes).unwrap();
        let owners = catalogue.owners();
        let fields: Vec<_> = owners.iter().map(|owner| (owner.directory.as_str(), owner.name.as_str())).collect();
        assert_eq!(fields, [
            ("a/nested", "shared"), ("a", "shared"), ("duplicate", "last"),
            ("empty", ""), ("missing", ""), ("number", ""), ("", "root"),
        ]);
        assert_eq!(owners[5].kinds.get("thing"), Some(&"dependency"));
        assert_eq!(catalogue.internal(), ["root", "shared", "shared", "last"]);
        fs::remove_dir_all(root).unwrap();
    }
}
