//! Suite settings and the cache layers they read.

// compass: variance-authority.reach

use std::path::{Path, PathBuf};

use regress::Regex;
use serde_json::Value;

use crate::cli::{cache::Layers, root_config};
use crate::story_regions::local_file;

use super::declared::{listed, valid_suite};
use super::unmeasured;

pub(super) struct Snapshot {
    pub(super) layers: Layers,
    pub(super) file: PathBuf,
    /// Where a layer keeps the suite's record.
    pub(super) inside: PathBuf,
    pub(super) suite: Option<String>,
    /// Why no suite's own settings apply, where several are declared and none is named: a journey file needs none.
    pub(super) unnamed: Option<String>,
    pub(super) tsconfig: crate::resolve::Tsconfig,
    pub(super) before: Vec<String>,
    pub(super) file_use: bool,
    pub(super) function_use: bool,
    /// The imports add to what the record charges, a file at a time.
    pub(super) by_file: bool,
    /// The walk of the import graph carries the moved exports alone, by name.
    pub(super) by_name: bool,
    /// A command, which no import reaches.
    pub(super) job: bool,
    /// The record alone answers: no import and no asset is followed.
    pub(super) declines: bool,
    /// The globs whose files are not read, where the suite names any.
    pub(super) ignore: Option<Vec<String>>,
    compiled_ignore: Option<Vec<(bool, Regex)>>,
}

pub(in crate::cli) fn needs_node(root: &Path, suite: Option<&str>, named: Option<&Path>, optional_node: bool) -> bool {
    let config = root_config(root).flatten();
    let suites = config.as_ref().and_then(|value| value.get("suites")).and_then(Value::as_object);
    let Some(suites) = suites else { return false };
    let declared = suite.and_then(|name| suites.get_key_value(name)).or_else(|| {
        (suite.is_none() && suites.len() == 1).then(|| suites.iter().next()).flatten()
    });
    let Some((name, declared)) = declared else { return false };
    let shared = declared.get("carry").and_then(Value::as_str) == Some("share");
    let complex = listed(declared.get("ignore")).is_some_and(|patterns| !simple(&patterns));
    // For a named record the Node shell can add a cached-record recommendation. The selection stands without it.
    complex || (shared && named.is_none_or(|file| {
        optional_node && Layers::at(root).is_some_and(|layers| {
            [&layers.cache, &layers.primary_cache].into_iter()
                .any(|cache| crate::recordings::mainline_read_root(cache, name).is_dir())
        }) && crate::recorded_text::has_retired_probes(file)
    }))
}

fn simple(patterns: &[String]) -> bool {
    patterns.iter().all(|pattern| pattern.trim_start_matches('!').bytes().all(|byte| {
        byte.is_ascii_alphanumeric() || b"-_./*".contains(&byte)
    }) && !pattern.starts_with("!!"))
}

pub(super) fn unknown_suite(root: &Path, requested: Option<&str>) -> Option<String> {
    let name = requested?;
    let config = root_config(root)?;
    let config_file = config.as_ref().map_or_else(|| "the root variance.config.json".to_owned(), |_| root.join("variance.config.json").display().to_string());
    match config.as_ref().and_then(|value| value.get("suites")) {
        None => Some(format!("the suite \"{name}\" is named, and {config_file} declares no suites; declare it there under \"suites\", with its kind")),
        Some(suites) => {
            let suites = suites.as_object()?;
            let names = super::render::sorted(suites.keys().map(String::as_str));
            let listed = names.iter().map(|name| format!("\"{name}\"")).collect::<Vec<_>>().join(", ");
            (!suites.contains_key(name)).then(|| format!("the suite \"{name}\" is not declared in {config_file}, which declares {listed}"))
        }
    }
}

pub(super) fn snapshot(root: &Path, requested: Option<&str>, expressions: Option<&[String]>) -> Option<Snapshot> {
    let layers = Layers::at(root)?;
    let config = root_config(root)?;
    let tsconfig = crate::checkout_layers::tsconfig(root, config.as_ref())?;
    let config = config.as_ref();
    let mut before = listed(config.and_then(|config| config.get("before")))?;
    let (mut file_use, mut function_use, mut by_file, mut by_name) = (false, false, false, false);
    let (mut job, mut declines) = (false, false);
    let (mut ignore, mut unnamed) = (None, None);
    let (suite, inside) = match config.and_then(|value| value.get("suites")) {
        None if requested.is_none() => (None, PathBuf::from("coverage.bin")),
        None => return None,
        Some(suites) => {
            let suites = suites.as_object()?;
            if !suites.iter().all(|(name, value)| valid_suite(name, value).is_some()) {
                return None;
            }
            let name = requested.or_else(|| suites.keys().next().map(String::as_str))?;
            if requested.is_none() && suites.len() > 1 {
                unnamed = Some(unmeasured::unnamed(suites.keys()));
                for suite in suites.values() {
                    before.extend(listed(suite.get("before"))?);
                }
            }
            let suite = if unnamed.is_some() { &Value::Null } else { suites.get(name)? };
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
            (unnamed.is_none().then(|| name.to_owned()), Path::new("suites").join(name).join("coverage.bin"))
        }
    };
    let own = layers.top.join(&inside);
    let base = layers.base.join(&inside);
    let file = if own.try_exists().ok()? || own == base || !base.try_exists().ok()? { own } else { base };
    if before.iter().any(|file| Path::new(file).is_absolute()) {
        return None;
    }
    let compiled_ignore = match (&ignore, expressions) {
        (Some(patterns), Some(expressions)) if patterns.len() == expressions.len() => Some(patterns.iter().zip(expressions)
            .map(|(pattern, expression)| Regex::new(expression).ok().map(|regex| (pattern.starts_with('!'), regex)))
            .collect::<Option<Vec<_>>>()?),
        (Some(patterns), _) if !simple(patterns) => return None,
        _ => None,
    };
    Some(Snapshot { layers, file, inside, suite, unnamed, tsconfig, before, file_use, function_use, by_file, by_name, job, declines, ignore, compiled_ignore })
}

impl Snapshot {
    /// Whether the suite says `file` is not read: a glob names it, and no `!` one keeps it.
    pub(super) fn ignores(&self, file: &str) -> bool {
        if let Some(compiled) = &self.compiled_ignore {
            let matches = |kept| compiled.iter().any(|(keep, regex)| *keep == kept && regex.find(file).is_some());
            return matches(false) && !matches(true);
        }
        let named = |kept: bool| {
            let mut globs = self.ignore.iter().flatten().filter(move |glob| glob.starts_with('!') == kept);
            globs.any(|glob| {
                let pattern = glob.trim_start_matches('!').trim_start_matches("./");
                let root = pattern.trim_end_matches("/**");
                fast_glob::glob_match(pattern, file) || (root != pattern && fast_glob::glob_match(root, file))
            })
        };
        named(false) && !named(true)
    }

    /// The local record: this checkout's own, whichever layer the commits' record at `file` was
    /// found in, or the one beside a record that was `named`.
    pub(super) fn local(&self, named: Option<&Path>) -> PathBuf {
        match named {
            Some(record) => local_file(record),
            None => local_file(&self.layers.top.join(&self.inside)),
        }
    }
}
