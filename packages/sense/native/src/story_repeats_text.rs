//! `variance story --repeats`: the loops, and the callbacks a call ran again, whose every round made some of the same
//! visits, named through the record and ranked by the visits made again. It judges none: a loop asked to do one thing
//! for each of ten suites is listed beside one that read a whole record ten times.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::FxHashMap;
use serde_json::{Map, Value};

use crate::story_json::{js_number, number};
use crate::story_places::{code_unit_order, coordinates_of, Region};
use crate::story_read_napi::RepeatedLoop;
use crate::story_route::Route;
use crate::story_js::{end_line, pad_end, pad_start, units};

/// Rows an answer shows at most, the most made again first; the rest are counted.
const SHOWN: usize = 20;

/// What a row can hold that is not the loop's own: the tape has no exits, so a round is read to the next opening.
const ROUND_LIMIT: &str = "a round runs until the next begins, so it can hold work of a generator's or a stored callback's caller, or of another call of the same function";

/// A loop, or a callback, whose every round made some of the same visits, named.
pub(crate) struct RepeatedRounds {
    at: Rc<str>,
    file: Rc<str>,
    name: Rc<str>,
    lines: Option<(u32, u32)>,
    rounds: u32,
    same: u32,
    again: f64,
    fewest: u32,
    most: u32,
}

/// Each loop the addon found, named by its module's regions, the most made again first.
pub(crate) fn told_of(loops: Vec<RepeatedLoop>, files: &[Rc<str>], regions: &[Option<Vec<Region>>]) -> Vec<RepeatedRounds> {
    let mut coordinates: FxHashMap<u32, Vec<Rc<str>>> = FxHashMap::default();
    let mut found: Vec<RepeatedRounds> = loops
        .into_iter()
        .filter_map(|each| {
            let (file, own) = (&files[each.row as usize], regions[each.row as usize].as_ref()?);
            let at = coordinates.entry(each.row).or_insert_with(|| coordinates_of(file, own));
            let region = &own[each.ordinal as usize];
            Some(RepeatedRounds {
                at: at[each.ordinal as usize].clone(),
                file: file.clone(),
                name: region.name.clone(),
                lines: region.lines,
                rounds: each.rounds,
                same: each.same,
                again: each.again,
                fewest: each.fewest,
                most: each.most,
            })
        })
        .collect();
    found.sort_by(|one, other| other.again.total_cmp(&one.again).then_with(|| code_unit_order(&one.at, &other.at)));
    found
}

/// A loop by its function and its keyword, a callback by its own name.
fn name_of(row: &RepeatedRounds) -> String {
    let keyword = row.at.strip_suffix("/body").and_then(|rest| {
        let (head, digits) = rest.rsplit_once('#')?;
        if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        ["for", "while"].into_iter().find(|keyword| head.ends_with(keyword))
    });
    match keyword {
        Some(keyword) => format!("{}, {keyword}", row.name),
        None => row.name.to_string(),
    }
}

fn lines_text((start, end): (u32, u32)) -> String {
    if start == end { format!("{start}") } else { format!("{start}-{}", end_line(end)) }
}

pub(crate) fn repeats_text(route: &Route, repeats: &[RepeatedRounds]) -> Vec<String> {
    if repeats.is_empty() {
        let partial = if route.untaped > 0 || !route.unresolved.is_empty() { " in what the story holds" } else { "" };
        return vec![format!("  no loop, and no function written in a call, made the same visits again in every round{partial}")];
    }
    let shown = &repeats[..repeats.len().min(SHOWN)];
    let rest = repeats.len() - shown.len();
    let cells: Vec<[String; 6]> = shown
        .iter()
        .map(|row| {
            let of = if row.fewest == row.most { format!("{}", row.most) } else { format!("{}-{}", row.fewest, row.most) };
            let span = row.lines.map_or_else(String::new, |lines| format!(":{}", lines_text(lines)));
            [js_number(row.again), row.rounds.to_string(), row.same.to_string(), of, format!("{}{span}", row.file), name_of(row)]
        })
        .collect();
    let width = |column: usize| cells.iter().map(|cell| units(&cell[column])).max().unwrap_or(0);
    let (again, rounds, same, of, at) = (width(0), width(1), width(2), width(3), width(4));
    let mut text = vec![
        format!(
            "  {} made some of the same visits in every round, the most made again first;",
            if repeats.len() == 1 { "1 loop or callback".to_owned() } else { format!("{} loops and callbacks", repeats.len()) }
        ),
        "  the same visits are not the same input, so read one before you change it".to_owned(),
        format!("  {ROUND_LIMIT}"),
    ];
    for cell in &cells {
        text.push(format!(
            "  again {}  {} rounds, {} visits the same in each, of {}  {}  {}",
            pad_start(&cell[0], again),
            pad_start(&cell[1], rounds),
            pad_start(&cell[2], same),
            pad_end(&cell[3], of),
            pad_end(&cell[4], at),
            cell[5]
        ));
    }
    if rest > 0 {
        text.push(format!("  and {rest} more, each made again no more often"));
    }
    text
}

/// The same rows for json, with how many loops there are and how many were left out.
pub(crate) fn repeats_json(repeats: &[RepeatedRounds]) -> Value {
    let shown: Vec<Value> = repeats
        .iter()
        .take(SHOWN)
        .map(|row| {
            let mut one = Map::new();
            one.insert("at".into(), (*row.at).into());
            one.insert("file".into(), (*row.file).into());
            one.insert("name".into(), (*row.name).into());
            if let Some((start, end)) = row.lines {
                one.insert("startLine".into(), start.into());
                one.insert("endLine".into(), end_line(end).into());
            }
            one.insert("rounds".into(), row.rounds.into());
            one.insert("same".into(), row.same.into());
            one.insert("again".into(), number(row.again));
            one.insert("fewest".into(), row.fewest.into());
            one.insert("most".into(), row.most.into());
            Value::Object(one)
        })
        .collect();
    let rest = repeats.len() - shown.len();
    let mut out = Map::new();
    out.insert("loops".into(), repeats.len().into());
    out.insert("found".into(), shown.into());
    if rest > 0 {
        out.insert("more".into(), rest.into());
    }
    out.insert("limit".into(), ROUND_LIMIT.into());
    Value::Object(out)
}

#[cfg(test)]
#[path = "story_repeats_text_tests.rs"]
mod tests;
