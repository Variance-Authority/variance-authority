// compass: variance-authority.reach
//! The role and colour of a graded slice. The code map owns roles and root reach.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use napi_derive::napi;
use regex::Regex;

use super::scope_path;
use crate::entrypoints::glob;
use crate::git::worktree_moved;
use crate::orient_map_roles::Role;
use crate::orient_map_state::State;
use crate::package_owners::{parent, Package};

#[napi(object)]
pub struct ScopePolicy {
    pub index: String,
    /// Absolute checkout root: where git is asked what it ignores, and for manifest evidence when the code map cannot answer.
    pub root: Option<String>,
    pub fixed: Vec<String>,
    pub history_complete: bool,
    pub slices: Vec<DeclaredSlice>,
    pub support: Vec<String>,
}

#[napi(object)]
pub struct DeclaredSlice {
    pub glob: String,
    pub colour: String,
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Colour {
    Critical,
    Standard,
    Flexible,
}

impl Colour {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "critical" => Ok(Self::Critical),
            "standard" => Ok(Self::Standard),
            "flexible" => Ok(Self::Flexible),
            _ => Err(format!("unknown scope colour {value}")),
        }
    }

    pub(super) fn word(self) -> &'static str {
        match self {
            Self::Critical => "critical",
            Self::Standard => "standard",
            Self::Flexible => "flexible",
        }
    }
}

#[derive(Clone, Copy)]
pub(super) struct ScopeColour {
    pub(super) value: Colour,
    pub(super) declared: bool,
}

impl ScopeColour {
    pub(super) fn from(self) -> &'static str {
        if self.declared { "declared" } else { "derived" }
    }
}

pub(crate) struct FilePolicy {
    pub(crate) eligible: bool,
    pub(crate) flexible: bool,
    pub(crate) provisional: bool,
    colour: Option<ScopeColour>,
}

pub(crate) struct Policy<'a> {
    map: Option<State>,
    fixed: HashSet<&'a str>,
    packages: HashMap<String, Option<Colour>>,
    history: Option<bool>,
    slices: Vec<(Regex, Colour)>,
    support: Vec<Regex>,
    /// Recorded files git ignores: a built file a run loaded, which no map will hold and nobody edits.
    ignored: HashSet<String>,
}

impl<'a> Policy<'a> {
    pub(crate) fn of(ask: Option<&'a ScopePolicy>, map: Option<State>, manifests: Vec<Package>) -> Result<Self, String> {
        let (fixed, slices, support) = ask.map(|one| (one.fixed.as_slice(), one.slices.as_slice(), one.support.as_slice())).unwrap_or_default();
        let pattern = |value: &str| Regex::new(&glob(value)).map_err(|error| error.to_string());
        let packages = map.as_ref().zip(ask).map(|(map, ask)| Self::packages(map, ask))
            .unwrap_or_else(|| manifests.into_iter().map(|package| (package.directory, None)).collect());
        Ok(Self {
            map,
            fixed: fixed.iter().map(String::as_str).collect(),
            packages,
            history: ask.map(|one| one.history_complete),
            slices: slices.iter().map(|one| {
                Ok((pattern(one.glob.trim_end_matches('/'))?, Colour::parse(&one.colour)?))
            }).collect::<Result<_, String>>()?,
            support: support.iter().map(|one| pattern(one)).collect::<Result<_, _>>()?,
            ignored: HashSet::new(),
        })
    }

    /// Leaves out of every grade those of `paths`, relative to `root`, that the map gives no role and git ignores.
    /// Where git cannot answer, none is: each is graded as a source file newer than the map.
    pub(crate) fn leave_ignored<'p>(&mut self, root: &str, paths: impl Iterator<Item = &'p str>) {
        let roleless: Vec<&[u8]> = paths.filter(|path| self.role(path).is_none()).map(str::as_bytes).collect();
        self.ignored = worktree_moved::ignored(Path::new(root), &roleless).unwrap_or_default()
            .into_iter().filter_map(|path| String::from_utf8(path).ok()).collect();
    }

    fn role(&self, path: &str) -> Option<Role> {
        self.map.as_ref().and_then(|map| map.graph.file_index(path).map(|at| map.graph.roles.role[at]))
    }

    pub(crate) fn file(&self, path: &str, recorded_test: bool) -> FilePolicy {
        let role = self.role(path);
        let eligible = !recorded_test && !self.ignored.contains(path) && match role {
            Some(Role::Test) => false,
            Some(Role::Support) => self.support.iter().any(|glob| glob.is_match(path)),
            _ => true,
        };
        let colour = self.declared(path).or_else(|| {
            let role = role?;
            let value = if role == Role::Production && self.fixed.contains(path) {
                Colour::Critical
            } else if self.history == Some(true) {
                Colour::Standard
            } else {
                return None;
            };
            Some(ScopeColour { value, declared: false })
        });
        FilePolicy {
            eligible,
            flexible: colour.is_some_and(|one| one.value == Colour::Flexible),
            provisional: eligible && role.is_none(),
            colour,
        }
    }

    fn declared(&self, path: &str) -> Option<ScopeColour> {
        self.slices.iter().rev().find_map(|(glob, value)| {
            let mut ancestors = std::iter::successors(Some(path), |one| (!one.is_empty()).then(|| parent(one)));
            ancestors.any(|one| glob.is_match(scope_path(one))).then_some(ScopeColour { value: *value, declared: true })
        })
    }

    pub(super) fn scope(&self, path: &str, file: bool, files: &HashMap<&str, FilePolicy>) -> (&'static str, Option<ScopeColour>) {
        if file {
            return ("module", files.get(path).and_then(|rule| rule.colour));
        }
        let package = self.packages.get(path);
        let level = if path.is_empty() { "project" } else if package.is_some() { "package" } else { "folder" };
        let colour = self.declared(path).or_else(|| package.copied().flatten().map(|value| ScopeColour { value, declared: false }));
        (level, colour)
    }

    fn packages(map: &State, ask: &ScopePolicy) -> HashMap<String, Option<Colour>> {
        let graph = &map.graph;
        let rooted_fixes: HashSet<u32> = ask.fixed.iter()
            .filter_map(|path| graph.file_index(path))
            .filter(|&at| graph.roles.role[at] == Role::Production)
            .map(|at| graph.owner[at])
            .collect();
        map.shown.iter().enumerate().map(|(at, package)| {
            let colour = if rooted_fixes.contains(&(at as u32)) {
                Some(Colour::Critical)
            } else {
                ask.history_complete.then_some(Colour::Standard)
            };
            (package.directory.clone(), colour)
        }).collect()
    }

    pub(super) fn roles_read(&self) -> Option<bool> {
        self.history.map(|_| self.map.is_some())
    }

    /// How many recorded files were left out because git ignores them; `None` when none was.
    pub(super) fn ignored(&self) -> Option<u32> {
        (!self.ignored.is_empty()).then_some(self.ignored.len() as u32)
    }

    pub(super) fn history_complete(&self) -> Option<bool> {
        self.history
    }
}
