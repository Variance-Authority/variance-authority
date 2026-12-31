//! Standalone entry into source queries over the last published generation.

// compass: variance-authority.report.agent-surface

use std::ffi::OsString;
use std::path::Path;


use crate::help_grep_answer::{self, Roots, Said};
use crate::help::help_barrels_answer;
use crate::help_page::Page;
use crate::help_package_answer;
use crate::help_search_answer::search;
use crate::help_surface::{CLI, Surface};
use crate::help_unread::{symbol_not_answered, uses_not_answered, SymbolAsked};
use crate::help_symbol_answer::{self, exact_symbols};
use crate::help_symbol_line;
use crate::help_uses_answer::{self, uses};
use crate::index_chain::OpenedChain;
use crate::published_index::{publication, published_tree};
use crate::text_cut::blank;

#[path = "cli_cache.rs"]
pub(crate) mod cache;
#[path = "cli_source.rs"]
mod source;
#[path = "cli_index.rs"]
pub(crate) mod index;
#[path = "cli_manifests.rs"]
mod manifests;
#[path = "cli_daemon.rs"]
pub(crate) mod daemon;
#[path = "cli_follow_ups.rs"]
mod follow_ups;
#[path = "help_discover.rs"]
mod discover;
#[path = "select_cli.rs"]
mod select;

/// Coordinate index publication before falling through to the other CLI commands.
pub fn index_answer(args: &[OsString], waiting: impl FnMut(&str), out: impl FnOnce(&str)) -> Option<(i32, String)> {
    let (command, args) = args.split_first()?;
    if command != "index" {
        return None;
    }
    let args = args.iter().map(|arg| arg.to_str()).collect::<Option<Vec<_>>>()?;
    index::answer(&args, &physical(&std::env::current_dir().ok()?), waiting, out)
}

/// Answer a published query in the standalone process. Other calls belong to
/// the Node dispatcher, which also owns recovery when the publication is absent.
///
/// `caught_up` is left as what the daemon said, where one runs, so the Node dispatcher does not ask it again.
pub fn answer(args: &[OsString], mut waiting: impl FnMut(&str), caught_up: &mut Option<bool>, optional_node: bool) -> Option<(i32, String)> {
    let args = args.iter().map(|arg| arg.to_str()).collect::<Option<Vec<_>>>()?;
    let root = physical(&std::env::current_dir().ok()?);
    if let ["covering", rest @ ..] = args.as_slice() {
        return crate::covering_answer::answer(crate::covering_answer::Request::parse(rest, &root)?);
    }
    if let ["select", rest @ ..] = args.as_slice() {
        return Some(match select::answer(rest, &root, &mut waiting, optional_node)? {
            Ok((out, err)) => {
                waiting(&err);
                (0, out)
            }
            Err(error) => (2, format!("{error}\n")),
        });
    }
    let question = match args.as_slice() {
        ["ask", "packages", rest @ ..] => Question::Packages(page_args(rest)?),
        ["ask", "barrels", rest @ ..] => {
            let mut from = None;
            let rest = without_from(rest, &mut from)?;
            Question::Barrels(page_args(&rest)?, from)
        }
        ["ask", "gaps"] => Question::Gaps,
        ["ask", "entrypoint", rest @ ..] => {
            let (package, subpath) = entrypoint_args(rest)?;
            Question::Entrypoint(package, subpath)
        }
        ["ask", "discover", rest @ ..] => Question::Discover(discover::Request::parse(rest)?),
        ["ask", "grep", rest @ ..] => Question::Grep(QueryRequest::from_args(rest)?),
        ["ask", "symbol", rest @ ..] => Question::Symbol(SymbolRequest::from_args(rest)?),
        ["ask", "uses", rest @ ..] => Question::Uses(UsesRequest::from_args(rest)?),
        ["ask", "search", rest @ ..] => Question::Search(QueryRequest::from_args(rest)?),
        _ => return None,
    };
    // A name question says why it is not answered here and is never handed on: the Node entry answers it with this same reading.
    let name = matches!(question, Question::Symbol(_) | Question::Uses(_));
    let layers = match cache::Layers::found(&root) {
        Ok(layers) => layers,
        Err(why) => return name.then(|| (2, format!("variance: the source index of this checkout cannot be found: {why}.\n"))),
    };
    let index = layers.top.join("source-index.bin");
    // A daemon's update makes the follow-ups too, so its one deadline is the whole wait.
    let kept = daemon::caught_up(&index, daemon::Kind::Index);
    if let Some(Err(why)) = &kept {
        waiting(&daemon::said(why));
    }
    *caught_up = kept.map(|kept| kept.is_ok());
    if caught_up.is_none() {
        follow_ups::settled(&index, &mut waiting)?;
    }
    let current = *caught_up == Some(true);
    let Some(root_text) = root.to_str() else {
        return name.then(|| (2, format!("variance: the checkout path {} is not UTF-8\n", root.display())));
    };
    let (mut file, published) = match publication(root_text, &index) {
        Ok(publication) => publication,
        Err(why) => return name.then_some((2, why)),
    };
    let text = match question {
        Question::Packages(page) => Ok(help_package_answer::packages(&mut file, &page)?),
        Question::Barrels(page, from) => {
            let chain = match name_chain(&index) { Ok(chain) => chain, Err(why) => return Some((2, why)) };
            let owners = crate::package_owners::Ownership::indexed(root_text, index.to_str()?, chain.layers());
            help_barrels_answer::barrels(root_text, &owners, chain.layers(), &help_barrels_answer::Asked { page, from, surface: Surface(Some(CLI)) })
        }
        Question::Gaps => Ok(crate::help_gaps_answer::gaps(&mut file)?),
        Question::Entrypoint(package, subpath) => help_package_answer::names(&mut file, package, subpath)?,
        Question::Discover(request) => {
            if root != published.graph_root { return None }
            let tree = published_tree(&root, &index, &published)?;
            discover::answer(root.to_str()?, &index, &tree, request)?
        }
        Question::Grep(request) => {
            let tree = crate::stages::timed("grep/graph", || published_tree(&root, &index, &published))?;
            let said = Said { offset: request.offset, limit: request.limit };
            let roots = Roots { workspace: &root, graph: &published.graph_root };
            let asked = help_grep_answer::Asked { query: request.query, from: request.from, to: request.to, said };
            help_grep_answer::answered(&tree, &roots, asked, Surface(Some(CLI)))
        }
        Question::Symbol(request) => 'symbol: {
            let chain = match name_chain(&index) { Ok(chain) => chain, Err(why) => return Some((2, why)) };
            let owners = crate::package_owners::Ownership::indexed(root_text, index.to_str()?, chain.layers());
            let asking = help_symbol_answer::Asking {
                root: root_text, owners: &owners, lexicon: &layers.top, layers: chain.layers(), wanted: request.package, from: &request.from, limit: request.limit, surface: Surface(Some(CLI)),
            };
            let asked = SymbolAsked { names: &request.names, package: request.package, from: &request.from, line: request.line, limit: request.limit };
            let refused = |why: String| symbol_not_answered(Surface(Some(CLI)), &asked, &why);
            let answers = match exact_symbols(&asking, &mut file, &request.names) { Ok(answers) => answers, Err(why) => break 'symbol Err(refused(why)) };
            match request.line {
                Some(line) => {
                    let recorded = match crate::recordings::recorded(&root) { Ok(recorded) => recorded, Err(why) => break 'symbol Err(refused(why)) };
                    help_symbol_line::at_line(root_text, &request.names, line, &answers, &recorded)
                }
                None => Ok(answers.into_iter().map(|answer| answer.text).collect::<Vec<_>>().join("\n\n")),
            }
        }
        Question::Uses(request) => {
            let chain = match name_chain(&index) { Ok(chain) => chain, Err(why) => return Some((2, why)) };
            let owners = crate::package_owners::Ownership::indexed(root_text, index.to_str()?, chain.layers());
            let asking = help_uses_answer::Asking {
                root: root_text, owners: &owners, layers: chain.layers(), name: request.name, wanted: request.package,
                from: request.from, file: request.file, consumer: request.consumer, limit: request.limit, surface: Surface(Some(CLI)), listed: Default::default(), recordings: &Default::default(), unrun: Default::default(),
            };
            uses(&asking, &mut file).map(|answer| answer.unwrap_or_else(|nothing| nothing)).map_err(|why| uses_not_answered(&asking, &why))
        }
        Question::Search(request) => {
            if request.offset.is_some() { return None }
            let scope = if request.from.is_empty() && request.to.is_empty() { None } else {
                let tree = published_tree(&root, &index, &published)?;
                Some(help_grep_answer::resolve(&tree, root.to_str()?, request.from, request.to))
            };
            Ok(match scope {
                Some(Err(why)) => format!("No search was run: {why}. Say a real path from the root — `src/dispatch/read.ts` is that file, `src/dispatch/*` its folder's own files, `src/dispatch/` everything under it. A name on its own is not a path. To search the whole workspace, leave the start point out."),
                scope => search(root.to_str()?, &index, &mut file, request.query.trim_matches(blank), request.limit, scope.and_then(Result::ok).as_ref())?,
            })
        }
    };
    let footer = snapshot_line(&published.generated_at, current, None);
    Some(match text {
        Ok(text) => (0, format!("{text}\n{footer}\n")),
        Err(error) => (2, format!("{error}\n\n{footer}\n")),
    })
}

/// The line that dates a source answer, for the native command line and for Node alike. A generation nobody `compared`
/// with the checkout may miss what changed since, and `why` says what kept it from being compared.
pub fn snapshot_line(at: &str, compared: bool, why: Option<&str>) -> String {
    match (compared, why) {
        (true, _) => format!("Snapshot {at}."),
        (false, None) => format!("Snapshot {at} may miss later changes: run `variance index`."),
        (false, Some(why)) => format!("Snapshot {at} may miss later changes ({why}): run `variance index`."),
    }
}

enum Question<'a> {
    Packages(Page),
    Barrels(Page, Option<&'a str>),
    Gaps,
    Entrypoint(&'a str, Option<&'a str>),
    Discover(discover::Request<'a>),
    Grep(QueryRequest<'a>),
    Symbol(SymbolRequest<'a>),
    Uses(UsesRequest<'a>),
    Search(QueryRequest<'a>),
}

/// The page `ask packages` said: `--limit` and `--offset`, each once; any other flag is the Node dispatcher's to refuse.
fn page_args(args: &[&str]) -> Option<Page> {
    let (mut offset, mut limit) = (None, None);
    let mut args = args.iter().copied();
    while let Some(flag) = args.next() {
        let (flag, value) = match flag.split_once('=') {
            Some(pair) => pair,
            None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
        };
        match flag {
            "--offset" if offset.is_none() => offset = Some(value.parse().ok()?),
            "--limit" if limit.is_none() => limit = Some(value.parse().ok().filter(|value| *value > 0)?),
            _ => return None,
        }
    }
    Some(Page { offset: offset.unwrap_or(0), limit: limit.unwrap_or(help_package_answer::SHOWN) })
}

/// `args` without the one `--from` they may hold, which `from` is given.
fn without_from<'a>(args: &[&'a str], from: &mut Option<&'a str>) -> Option<Vec<&'a str>> {
    let mut rest = Vec::new();
    let mut args = args.iter().copied();
    while let Some(arg) = args.next() {
        let value = match arg.strip_prefix("--from") {
            Some("") => args.next().filter(|value| !value.starts_with("--"))?,
            Some(value) if value.starts_with('=') => &value[1..],
            _ => { rest.push(arg); continue }
        };
        if from.replace(value).is_some() { return None }
    }
    Some(rest)
}

fn entrypoint_args<'a>(args: &[&'a str]) -> Option<(&'a str, Option<&'a str>)> {
    let (mut package, mut subpath) = (None, None);
    let mut args = args.iter().copied();
    while let Some(flag) = args.next() {
        let (flag, value) = match flag.split_once('=') {
            Some(pair) => pair,
            None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
        };
        match flag {
            "--package" if package.is_none() && !value.trim_matches(blank).is_empty() => package = Some(value),
            "--subpath" if subpath.is_none() => subpath = Some(value),
            _ => return None,
        }
    }
    Some((package?, subpath))
}

struct UsesRequest<'a> {
    name: &'a str,
    consumer: Option<&'a str>,
    package: Option<&'a str>,
    from: Option<&'a str>,
    file: Option<&'a str>,
    limit: Option<usize>,
}

impl<'a> UsesRequest<'a> {
    fn from_args(args: &[&'a str]) -> Option<Self> {
        let (mut name, mut package, mut from, mut file, mut consumer, mut limit) = (None, None, None, None, None, None);
        let mut args = args.iter().copied();
        while let Some(flag) = args.next() {
            let (flag, value) = match flag.split_once('=') {
                Some(values) => values,
                None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
            };
            match flag {
                "--name" if name.is_none() => name = Some(value.trim_matches(blank)),
                "--package" if package.is_none() => package = Some(value),
                "--from" if from.is_none() => from = Some(value),
                "--file" if file.is_none() => file = Some(value),
                "--consumer" if consumer.is_none() => consumer = Some(value),
                "--limit" if limit.is_none() => limit = Some(value.parse().ok().filter(|value| *value > 0)?),
                _ => return None,
            }
        }
        let name = name?;
        (!name.is_empty()).then_some(Self { name, package: package.filter(|value| !value.is_empty()), from: from.filter(|value| !value.is_empty()), consumer, file: file.filter(|value| !value.is_empty()), limit })
    }
}

struct SymbolRequest<'a> {
    names: Vec<&'a str>,
    package: Option<&'a str>,
    from: Vec<String>,
    limit: Option<usize>,
    line: Option<&'a str>,
}

impl<'a> SymbolRequest<'a> {
    fn from_args(args: &[&'a str]) -> Option<Self> {
        let mut name = None;
        let mut package = None;
        let mut from = Vec::new();
        let mut limit = None;
        let mut line = None;
        let mut args = args.iter().copied();
        while let Some(flag) = args.next() {
            let (flag, value) = match flag.split_once('=') {
                Some(values) => values,
                None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
            };
            match flag {
                "--name" if name.is_none() => name = Some(value),
                "--package" if package.is_none() => package = Some(value),
                "--from" => push_point(&mut from, value),
                "--limit" if limit.is_none() => limit = Some(value.parse().ok().filter(|value| *value > 0)?),
                "--line" if line.is_none() => line = Some(value),
                _ => return None,
            }
        }
        let mut seen = std::collections::HashSet::new();
        let names: Vec<_> = name?.split(',')
            .map(|name| name.trim_matches(blank))
            .filter(|name| !name.is_empty() && seen.insert(*name))
            .collect();
        (!names.is_empty() && names.iter().all(|name| !name.starts_with("--")))
            .then_some(Self { names, package: package.filter(|value| !value.is_empty()), from, limit, line })
    }
}

struct QueryRequest<'a> {
    query: &'a str,
    from: Vec<String>,
    to: Vec<String>,
    offset: Option<usize>,
    limit: Option<usize>,
}

impl<'a> QueryRequest<'a> {
    fn from_args(args: &[&'a str]) -> Option<Self> {
        let mut query = None;
        let mut from = Vec::new();
        let mut to = Vec::new();
        let mut offset = None;
        let mut limit = None;
        let mut args = args.iter().copied();
        while let Some(flag) = args.next() {
            let (flag, value) = match flag.split_once('=') {
                Some(values) => values,
                None => (flag, args.next().filter(|value| !value.starts_with("--"))?),
            };
            match flag {
                "--query" if query.is_none() && !value.trim_matches(blank).is_empty() => query = Some(value),
                "--from" => push_point(&mut from, value),
                "--to" => push_point(&mut to, value),
                "--offset" if offset.is_none() => offset = Some(value.parse().ok()?),
                "--limit" if limit.is_none() => limit = Some(value.parse().ok().filter(|value| *value > 0)?),
                _ => return None,
            }
        }
        Some(Self { query: query?, from, to, offset, limit })
    }
}

fn push_point(points: &mut Vec<String>, said: &str) {
    let said = said.trim_matches(blank);
    if !said.is_empty() && !points.iter().any(|point| point == said) {
        points.push(said.to_owned());
    }
}

/// The chain a name question reads, or what it prints when there is none: no
/// index published, said apart from an index that does not read.
fn name_chain(index: &Path) -> Result<OpenedChain, String> {
    let at = index.to_str().ok_or_else(|| format!("variance: the source index path {} is not UTF-8\n", index.display()))?;
    match OpenedChain::read(at) {
        Ok(Some(chain)) => Ok(chain),
        Ok(None) => Err("No source index is published for this checkout; run `variance index`.\n".to_owned()),
        Err(why) => Err(format!("The source index at {at} does not read: {why}\n")),
    }
}

pub(crate) use crate::checkout_layers::{physical, root_config, seen_from};
