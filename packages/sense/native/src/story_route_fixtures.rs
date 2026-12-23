//! Stories a route is tested on, built by hand over two files: `cart.ts` (rows 0–4), whose regions the record holds, and
//! `format.ts` (rows 5–6), whose it does not.

// compass: variance-authority.reach.story

use std::rc::Rc;

use serde_json::{json, Value};

use crate::story_file::Story;
use crate::story_fold::Step;
use crate::story_places::Region;
use crate::story_route::{draw_route, Drawing, Route, Stop};

pub(crate) const ROOT: &str = "/checkout";

pub(crate) fn region(kind: &str, name: &str, path: &str, start: u32, end: u32) -> Region {
    Region { kind: Rc::from(kind), name: Rc::from(name), path: Rc::from(path), lines: Some((start, end)) }
}

/// `cart.ts`: a module with a function holding a loop, and a helper.
pub(crate) fn cart() -> Vec<Region> {
    vec![
        region("module", "", "module", 1, 40),
        region("function", "removeItem", "entry", 12, 30),
        region("loop", "removeItem", "for#0/body", 18, 20),
        region("branch", "removeItem", "for#0/body/if#0/then", 19, 19),
        region("function", "price", "entry", 32, 36),
    ]
}

/// A story over `cart.ts` and `format.ts`, from visits spelled as ordinals.
pub(crate) fn story(visits: &[i32], before: &[i32]) -> Story {
    let header = json!({
        "file": "/checkout/src/cart.test.ts",
        "name": "cart > removes the last item",
        "rows": [["src/cart.ts", 5], ["src/format.ts", 2]],
        "untaped": 0,
        "interleaved": 0,
        "notes": [],
        "beforeNotes": [],
        "lines": [],
        "beforeLines": [],
        "unnoted": 0,
    });
    let Value::Object(header) = header else { unreachable!() };
    Story {
        rows: vec![("src/cart.ts".to_owned(), 5), ("src/format.ts".to_owned(), 2)],
        header,
        before: before.to_vec(),
        visits: visits.to_vec(),
        stamps: None,
        returns: Vec::new(),
        ticks: Vec::new(),
        partial: false,
    }
}

/// `story` with each of `fields` written into its header.
pub(crate) fn with(mut story: Story, fields: Value) -> Story {
    let Value::Object(fields) = fields else { panic!("fields are an object") };
    story.header.extend(fields);
    story
}

/// `story` stamped: when each visit was made.
pub(crate) fn stamped(mut story: Story, stamps: &[f64]) -> Story {
    story.stamps = Some(stamps.to_vec());
    story
}

/// The route of `story`, `cart.ts` read with `regions` and `format.ts` with none.
pub(crate) fn route_over(story: &Story, regions: Vec<Region>, drawing: Drawing) -> Route {
    draw_route(ROOT, story, &["src/cart.ts".to_owned(), "src/format.ts".to_owned()], &[Some(regions), None], drawing)
}

/// The route of `story` over `cart.ts`, drawn whole.
pub(crate) fn route_of(story: &Story) -> Route {
    route_over(story, cart(), Drawing::Whole)
}

/// A route in one line: a declaration by name, `loaded[...]`, and `(…)` for a loop.
pub(crate) fn drawn(steps: &[Step<Stop>]) -> String {
    steps
        .iter()
        .map(|step| match step {
            Step::Repeat(body, _) => format!("({})", drawn(body)),
            Step::Token(Stop::Loaded { loaded, .. }) => format!("loaded[{}]", loaded.join(",")),
            Step::Token(Stop::Place { place, .. }) if place.name.is_empty() => format!("{}:top", place.file),
            Step::Token(Stop::Place { place, .. }) => place.name.to_string(),
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// What was said at a stop, as owned strings; empty where nothing was.
pub(crate) fn said(stop: &Stop) -> Vec<String> {
    stop.said().unwrap_or_default().iter().map(|one| one.to_string()).collect()
}

pub(crate) fn strings(all: &[Rc<str>]) -> Vec<String> {
    all.iter().map(|one| one.to_string()).collect()
}
