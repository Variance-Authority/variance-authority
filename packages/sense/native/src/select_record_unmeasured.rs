//! The answer where no record says what a test ran, and what is said where nothing answers.

// compass: variance-authority.reach

use std::collections::HashSet;
use std::path::Path;

use super::render;
use super::{imports, install, local, patch, resting, source, stands, Request, Snapshot};

/// The answer and its notes, or why there is nothing to select by.
pub(in crate::cli) type Answered = Result<(String, String), String>;

/// Why no record answers, and what it still names.
pub(super) struct Missing<'a> {
    pub(super) ground: &'static str,
    pub(super) from: String,
    /// The commit the record names, where there is one.
    pub(super) commit: Option<&'a str>,
    /// The test files the record holds, which count whatever their names say.
    pub(super) tests: Vec<&'a str>,
    /// Whether the record holds something of a run at a commit. A run over uncommitted files lays its checks there too.
    pub(super) committed: bool,
}

impl<'a> Missing<'a> {
    pub(super) fn journal(at: &str) -> Self {
        Missing { ground: "no-journal", from: format!("no execution journal at {at}"), commit: None, tests: Vec::new(), committed: false }
    }

    /// Where only the local record at `local` holds runs, they are named: they choose no test until one at a commit is
    /// recorded.
    fn beside(self, local: &Path) -> Self {
        let from = format!(
            "every run recorded at {} was over uncommitted files, or git could not tell, and a record counts from its first run at a commit",
            local.display()
        );
        Missing { from, ..self }
    }

    pub(super) fn coverage(at: &str, committed: bool) -> Self {
        Missing { ground: "no-coverage", from: format!("the record at {at} holds no coverage"), commit: None, tests: Vec::new(), committed }
    }

    /// The record is there, and what changed since it cannot be read.
    pub(super) fn diff(from: String, commit: Option<&'a str>) -> Self {
        Missing { ground: "no-diff", from, commit, tests: Vec::new(), committed: true }
    }
}

const UNPARSED: &str = "the patch it was given is not one git writes, so what changed is unknown and there is nothing to select by";

pub(super) fn unparsed() -> Answered {
    Err(UNPARSED.to_owned())
}

/// Without the index nothing says what imports a changed file, and it could be neither read nor rebuilt.
pub(super) fn unindexed(index: &std::path::Path) -> Answered {
    Err(format!(
        "the source index at {} could be neither read nor brought up to date, so nothing says which tests import a changed file. \
         Delete it and run `variance index` to build it again.",
        index.display()
    ))
}

/// Reading from another base would select for a change nobody asked about.
pub(super) fn unsince(since: &str) -> Answered {
    Err(format!(
        "--since {since} could not read what changed. Reading it from another base would select for a change you did not ask about, \
         so it refuses instead. Check that the ref exists, and in a shallow clone fetch it."
    ))
}

/// Why a record is not read where the root config declares several suites and none is named.
pub(super) fn unnamed<'a>(suites: impl Iterator<Item = &'a String>) -> String {
    let names: Vec<_> = render::sorted(suites.map(String::as_str)).into_iter().map(|name| format!("\"{name}\"")).collect();
    format!(
        "the root variance.config.json declares the suites {}, and each records on its own; \
         pass `--suite <name>` to say which record to read",
        names.join(", ")
    )
}

fn baseless(from: &str, ci: bool) -> Answered {
    Err(if ci {
        format!(
            "{from}, and git found no merge base with the mainline to read what changed from, so there is nothing to select by. \
             Fetch the history the change starts from, as `fetch-depth: 0` does for `actions/checkout`, or name the commit with `--since`."
        )
    } else {
        format!(
            "{from}, and git could not read what changed from the mainline's merge base or from `HEAD` either, so there is nothing to select by. \
             Run it in a git checkout, and in a shallow clone fetch the history the change starts from."
        )
    })
}

/// The answer without a record: the imports choose, and a job runs.
pub(super) fn unmeasured(root: &Path, request: &Request<'_>, held: &Snapshot, at: &str, missing: Missing<'_>) -> Option<Answered> {
    let local = held.local(request.execution.map(|_| Path::new(at)));
    let failed = local::failed(&local);
    let missing = if !missing.committed && failed.is_some() { missing.beside(&local) } else { missing };
    let mut source: Vec<_> = request.source.map(str::to_owned).into_iter().collect();
    if held.job {
        return render::unmeasured(at, request.format, &missing, request.leg, &source).map(Ok);
    }
    let (mut files, base) = match (request.patch, request.since) {
        (Some(patch), _) => match patch::changes(patch) {
            Some(files) => (files, None),
            None => return Some(unparsed()),
        },
        (None, since) => match stands::own_change(root, since, request.ci) {
            Some(own) => {
                source.extend(own.missed);
                let instead = since.map_or_else(String::new, |since| format!(", not since `{since}`"));
                source.extend(own.onto.map(|onto| format!(
                    "what its commits up to {} changed is left to the base branch `{onto}`, so only what this checkout changed since is read{instead}",
                    &own.base[..12]
                )));
                (own.names.into_iter().map(|name| patch::File::part(name, Vec::new())).collect(), Some(own.base))
            }
            None => return Some(since.map_or_else(|| baseless(&missing.from, request.ci), unsince)),
        },
    };
    let names: Vec<String> = files.iter().map(|file| file.change.file.clone()).collect();
    let Some(source::Indexed { tree, stale }) = source::read(root, request.no_git, held.tsconfig.clone(), &names) else {
        return Some(unindexed(&crate::published_index::source_index(root)?));
    };
    let Some(install) = install::since(root, base.as_deref(), &tree, stale.as_deref(), &mut files) else {
        return Some(request.since.map_or_else(|| baseless(&missing.from, request.ci), unsince));
    };
    let changed: HashSet<_> = files.iter().map(|file| file.change.file.as_str()).collect();
    let read = changed.iter().copied().filter(|file| !held.ignores(file)).collect();
    if let Some((reason, rests)) = resting(root, &tree, &held.before, request.suite, ("this diff", &read), &mut Vec::new()) {
        let on = render::Rests { at, commit: missing.commit, format: request.format, job: false, leg: request.leg, changed: &read, probes: None };
        return render::before(&on, &reason, &rests, &source, None).map(Ok);
    }
    if request.execution.is_some() && missing.ground == "no-journal" {
        return Some(Err(format!("the recorded execution journal at {at} could not be read: no execution journal exists at this path")));
    }
    let fell = imports::Fell { missing, at, format: request.format, leg: request.leg, stale: stale.as_deref(), source };
    imports::fallback(&tree, &changed, &failed.unwrap_or_default(), &install, fell).map(Ok)
}
