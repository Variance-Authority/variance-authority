//! What an execution's functions were handed, read from the stories its heads told: a head started with
//! `VARIANCE_AUTHORITY_STORY=1` tapes each execution the way a test story tapes a case. The route is drawn by the same
//! code a test story is, with the regions the host cut from the checkout, and only the rows the watcher prints leave
//! here: a long execution never becomes a JavaScript list.

// compass: variance-authority.reach.story

use std::rc::Rc;

use napi::bindgen_prelude::Buffer;
use napi_derive::napi;
use rustc_hash::FxHashMap;

use crate::story_regions::path_of;
use crate::story_file;
use crate::story_places::Region;
use crate::story_route::{draw_route, Drawing, Route};
use crate::story_text::{gap_text, route_text, span_text, unnoted_text, unresolved_text, untaped_text, Span};

/// Every module the stories `stories` went through, as their ids, so the host can name them before they are drawn.
/// bound: the modules of one head's stories, one id a module
#[napi(catch_unwind)]
pub fn story_told_modules(stories: Vec<Buffer>) -> napi::Result<Vec<String>> {
    let mut ids = Vec::new();
    for bytes in &stories {
        ids.extend(story_file::decode(bytes).map_err(napi::Error::from_reason)?.rows.into_iter().map(|(id, _)| id));
    }
    Ok(ids)
}

/// One module's regions by ordinal, as the host cut them: `-1` where a region has no line.
#[napi(object)]
pub struct ToldModule {
    pub id: String,
    pub kind: Vec<String>,
    pub name: Vec<String>,
    pub path: Vec<String>,
    pub start_line: Vec<i32>,
    pub end_line: Vec<i32>,
}

/// One head's tellings of an execution, and how many more it told that the watcher did not keep.
#[napi(object)]
pub struct ToldHead {
    pub stories: Vec<Buffer>,
    pub modules: Vec<ToldModule>,
}

/// What the heads of one execution told: when it ran, and each head's rows, at most `limit` a head.
#[napi(object)]
pub struct ToldExecution {
    pub span: Option<String>,
    pub heads: Vec<Vec<String>>,
}

/// The rows of each head's tellings of one execution, the first `limit` of each and the rest counted. `complete` when
/// the execution settled and every head kept every telling, so the span is the whole of it; `untold`, by head, when a
/// head told more than the watcher kept.
/// bound: `limit` rows a head, and one line for the span
#[napi(catch_unwind)]
pub fn story_told(heads: Vec<ToldHead>, untold: Vec<bool>, complete: bool, limit: u32) -> napi::Result<ToldExecution> {
    let mut routes: Vec<Vec<Route>> = Vec::with_capacity(heads.len());
    for head in &heads {
        let modules: FxHashMap<&str, Vec<Region>> = head.modules.iter().map(|module| (module.id.as_str(), regions(module))).collect();
        let mut told = Vec::new();
        for bytes in &head.stories {
            let story = story_file::decode(bytes).map_err(napi::Error::from_reason)?;
            let files: Vec<String> = story.rows.iter().map(|(id, _)| path_of(id).to_owned()).collect();
            let own: Vec<Option<Vec<Region>>> =
                story.rows.iter().map(|(id, count)| modules.get(id.as_str()).filter(|regions| regions.len() == *count as usize).cloned()).collect();
            told.push(draw_route("", &story, &files, &own, Drawing::Whole));
        }
        routes.push(told);
    }
    let span = told_span(&routes, complete);
    let rows = routes
        .iter()
        .zip(&untold)
        .map(|(told, untold)| capped(told_rows(told, span.as_ref(), *untold), limit as usize))
        .collect();
    Ok(ToldExecution { span: span.as_ref().map(span_text), heads: rows })
}

fn regions(module: &ToldModule) -> Vec<Region> {
    (0..module.name.len())
        .map(|ordinal| Region {
            kind: Rc::from(module.kind[ordinal].as_str()),
            name: Rc::from(module.name[ordinal].as_str()),
            path: Rc::from(module.path[ordinal].as_str()),
            lines: (module.start_line[ordinal] >= 0).then(|| (module.start_line[ordinal] as u32, if module.end_line[ordinal] < 0 { crate::record_layout::LAYOUT.coverage.no_line } else { module.end_line[ordinal] as u32 })),
        })
        .collect()
}

/// When the steps the heads told ran: from the first stamped to the end of the last, `whole` where every head kept
/// every telling to its end.
fn told_span(heads: &[Vec<Route>], complete: bool) -> Option<Span> {
    let stamped: Vec<Vec<_>> = heads.iter().map(|routes| routes.iter().filter_map(|route| route.extent).collect::<Vec<_>>()).filter(|extents| !extents.is_empty()).collect();
    if stamped.is_empty() {
        return None;
    }
    let extents: Vec<_> = stamped.iter().flatten().collect();
    let whole = complete && heads.iter().all(|routes| !routes.is_empty() && routes.iter().all(|route| route.extent.is_some_and(|extent| extent.end.is_some())));
    let end = extents.iter().map(|one| one.end.unwrap_or(one.last)).fold(f64::NEG_INFINITY, f64::max);
    let start = extents.iter().map(|one| one.first).fold(f64::INFINITY, f64::min);
    Some(Span { start, end, whole, heads: stamped.len() as u64 })
}

/// A head's routes, a step a line, each with when in `span` it ran, a telling after the first said as told again.
fn told_rows(routes: &[Route], span: Option<&Span>, untold: bool) -> Vec<String> {
    let mut rows = Vec::new();
    for (told, route) in routes.iter().enumerate() {
        if told > 0 {
            let gap = span.map_or_else(String::new, |span| gap_text(&routes[told - 1], route, span, untold));
            rows.push(format!("told again, once more of it had run{gap}:"));
        }
        rows.extend(untaped_text(route));
        rows.extend(unnoted_text(route));
        rows.extend(unresolved_text(route));
        rows.extend(route_text(route, span).into_iter().filter(|row| !row.is_empty()));
    }
    rows
}

/// The first `limit` rows, each under the head, and the rest counted on one more line.
fn capped(rows: Vec<String>, limit: usize) -> Vec<String> {
    let more = rows.len().saturating_sub(limit);
    let mut shown: Vec<String> = rows.into_iter().take(limit).map(|row| format!("    {row}")).collect();
    if more > 0 {
        shown.push(format!("  and {more} more"));
    }
    shown
}

#[cfg(test)]
#[path = "story_told_tests.rs"]
mod tests;
