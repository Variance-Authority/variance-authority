//! Readings a comparison is tested on, built by hand over two files: `cart.ts`, whose regions the record holds, and
//! `format.ts`, whose it does not.

use std::rc::Rc;

use serde_json::Value;

use super::{compare, Side};
use crate::story_compare_read::{Reading, Told};
use crate::story_places::Region;

pub(super) const ROOT: &str = "/checkout";

/// The bit a visit made while its module evaluated carries.
pub(super) const EVALUATING: i32 = i32::MIN;

pub(super) fn region(kind: &str, name: &str, path: &str, start: u32, end: u32) -> Region {
    Region { kind: Rc::from(kind), name: Rc::from(name), path: Rc::from(path), lines: Some((start, end)) }
}

/// `cart.ts`: a function holding a loop with an `if` in it, and a helper.
pub(super) fn cart() -> Vec<Region> {
    vec![
        region("module", "", "module", 1, 40),
        region("function", "removeItem", "entry", 12, 30),
        region("loop", "removeItem", "for#0/body", 18, 20),
        region("branch", "removeItem", "for#0/body/if#0/then", 19, 19),
        region("function", "price", "entry", 32, 36),
    ]
}

pub(super) fn notes(said: &[(u32, &str)]) -> Vec<(f64, String)> {
    said.iter().map(|(at, text)| (f64::from(*at), (*text).to_owned())).collect()
}

/// One reading of a case named `name` over `cart.ts` (0–4) and `format.ts` (5–6, no regions held).
pub(super) fn named(visits: &[i32], said: &[(u32, &str)], stopped: bool, before: &[i32], name: &str) -> Reading {
    Reading {
        told: Told {
            file: "/checkout/src/cart.test.ts".into(),
            name: name.into(),
            rows: vec![("src/cart.ts".into(), 5), ("src/format.ts".into(), 2)],
            before: before.to_vec(),
            visits: visits.to_vec(),
            notes: notes(said),
            stopped: Some(stopped),
            ..Told::default()
        },
        files: vec!["src/cart.ts".into(), "src/format.ts".into()],
        regions: vec![Some(Rc::new(cart())), None],
    }
}

/// One reading of `cart > removes the last item`.
pub(super) fn reading(visits: &[i32], said: &[(u32, &str)], stopped: bool) -> Reading {
    named(visits, said, stopped, &[], "cart > removes the last item")
}

/// A reading over the rows, files and regions given.
pub(super) fn over(rows: &[(&str, u32)], files: &[&str], regions: Vec<Option<Vec<Region>>>, visits: &[i32], said: &[(u32, &str)], stopped: bool) -> Reading {
    let mut read = reading(visits, said, stopped);
    read.told.rows = rows.iter().map(|(id, count)| ((*id).to_owned(), *count)).collect();
    read.files = files.iter().map(|file| (*file).to_owned()).collect();
    read.regions = regions.into_iter().map(|own| own.map(Rc::new)).collect();
    read
}

/// [`reading`] of a case that ran in pages: its test lines, `[at, line, said]`, and its realm parts.
pub(super) fn paged(visits: &[i32], lines: &[[u32; 3]], parts: &[[u32; 4]], said: &[(u32, &str)]) -> Reading {
    let mut read = reading(visits, said, false);
    read.told.lines = lines.iter().map(|line| line.map(f64::from)).collect();
    read.told.parts = Some(parts.iter().map(|part| part.map(f64::from)).collect());
    read
}

pub(super) fn side(name: &str, readings: Vec<Reading>) -> Side {
    Side { name: name.into(), readings }
}

pub(super) fn passed(readings: Vec<Reading>) -> Side {
    side("passed", readings)
}

pub(super) fn threw(readings: Vec<Reading>) -> Side {
    side("threw", readings)
}

pub(super) fn compared(sides: Vec<Side>) -> Value {
    compare(ROOT, &sides)
}

/// What each entry of `only` holds of one field, by the sides that hold it.
pub(super) fn only(comparison: &Value, field: &str) -> Vec<(Value, Value)> {
    comparison["only"].as_array().unwrap().iter().map(|only| (only["sides"].clone(), only[field].clone())).collect()
}

/// Each region `only` lists, its field `field`, across every entry.
pub(super) fn listed(comparison: &Value, field: &str) -> Vec<Value> {
    comparison["only"].as_array().unwrap().iter().flat_map(|only| only["places"].as_array().unwrap().iter().map(|place| place[field].clone())).collect()
}

/// The names of the declarations each order of `comparison` pairs.
pub(super) fn paired(comparison: &Value) -> Vec<Value> {
    comparison["orders"].as_array().unwrap().iter().map(|order| order["pair"].clone()).collect()
}
