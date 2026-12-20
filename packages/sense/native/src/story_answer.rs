//! `variance story` for one case: its route read, drawn at the finest level that fits, narrowed a part at a time, and
//! told as text or json. The CLI chooses the story and hands its path; everything sized by the route — its steps, its
//! lines, its drawings — stays here, so a case of any length answers in a bounded string.

// compass: variance-authority.reach.story

use std::rc::Rc;

use napi_derive::napi;
use rustc_hash::{FxHashMap, FxHashSet};
use serde_json::{Map, Value};

use crate::package_owners::{packages_above, Ownership};
use crate::story_answer_json::{drawing_json, drawn_untaken, head_json};
use crate::story_json::stringify;
use crate::story_levels::{drawings, pick, Drawing, BUDGET};
use crate::story_page::{page_json, page_text};
use crate::story_places::{in_checkout, regions_of, Region};
use crate::story_regions::path_of;
use crate::story_read_napi::{placed, repeated_loops, Placed};
use crate::story_repeats_text::{repeats_json, repeats_text, told_of};
use crate::story_route::{draw_route, Drawing as RouteDrawing, Route, Stop};
use crate::story_js::{iso_time, units};
use crate::story_text::{arm_starts, drawing_text, said_text, unnoted_text, unresolved_text, untaped_text, SAID};
use crate::story_view::{numbered, through, window, Item, Line};

/// Which reading of the case this is, and how many are kept.
#[napi(object)]
pub struct StoryReading {
    pub of: f64,
    pub label: Option<String>,
    pub written: Option<f64>,
    /// Why `--compare` drew this reading alone: the side it names that holds none.
    pub unmatched: Option<String>,
}

pub(crate) type Reading = StoryReading;

/// One story to answer for, and how much of it to read: at most one of the zooms is set.
#[napi(object)]
pub struct StoryAsked {
    pub path: String,
    pub root: String,
    pub json: bool,
    pub reading: Option<StoryReading>,
    pub whole: Option<bool>,
    /// `--in`, a file as the checkout names it.
    pub in_file: Option<String>,
    pub package: Option<String>,
    pub around: Option<f64>,
    pub page: Option<String>,
    pub repeats: Option<bool>,
}

/// The answer, or why the flags ask for something the route does not hold.
#[napi(object)]
pub struct StoryAnswered {
    pub text: Option<String>,
    pub refused: Option<String>,
}

/// Steps shown either side of the one `--around` names.
const AROUND: usize = 3;

/// `variance story`'s answer for the one story at `asked.path`. A file on the route is in the package the addon's
/// one package owner names (`package_owners.rs`), read from the manifests above the route's files.
/// bound: one story's answer, kept under the story budget unless `--whole` asks for every step
#[napi(catch_unwind)]
pub fn story_answer(asked: StoryAsked) -> napi::Result<StoryAnswered> {
    let path = asked.path.clone();
    placed(&path, |regions, Placed { story, modules }| -> napi::Result<StoryAnswered> {
        let (route, files, own) = drawn(regions, &story, &modules, &asked.root, RouteDrawing::Whole);
        let homes = homes(&asked.root, &route);
        if asked.repeats == Some(true) {
            let shown: Vec<Rc<str>> = files.iter().map(|file| Rc::from(in_checkout(&asked.root, file))).collect();
            let repeats = told_of(repeated_loops(regions, &story, &modules), &shown, &own);
            return Ok(answer(&asked, &route, &homes, Some(&repeats)));
        }
        Ok(answer(&asked, &route, &homes, None))
    })?
}

/// The package each file on `route` is in, by the addon's one package owner, read from the manifests above them:
/// its manifest's name, or its folder (`./apps/web`) when it gives none. A file no package holds has no entry.
pub(crate) fn homes(root: &str, route: &Route) -> FxHashMap<Rc<str>, Rc<str>> {
    let on_route: FxHashSet<Rc<str>> = std::iter::once(Rc::from(route.file.as_str())).chain(route.files.iter().cloned()).collect();
    let owners = Ownership::of(packages_above(root, on_route.iter().map(|file| &**file)));
    on_route
        .into_iter()
        .filter_map(|file| {
            let name: Rc<str> = Rc::from(owners.package_of(&file));
            (!name.is_empty()).then_some((file, name))
        })
        .collect()
}

/// The route of `story`, read with the record's regions of each row, and the rows' files and regions it was read with.
pub(crate) fn drawn(
    regions: &crate::story_regions::Regions,
    story: &crate::story_file::Story,
    modules: &[Option<std::sync::Arc<crate::story_regions::Module>>],
    root: &str,
    drawing: RouteDrawing,
) -> (Route, Vec<String>, Vec<Option<Vec<Region>>>) {
    let files: Vec<String> = story.rows.iter().map(|(id, _)| path_of(id).to_owned()).collect();
    let own: Vec<Option<Vec<Region>>> = modules.iter().map(|module| module.as_ref().map(|module| regions_of(regions, module))).collect();
    let route = draw_route(root, story, &files, &own, drawing);
    (route, files, own)
}

/// The answer to `asked` for a route already drawn, each file's package in `homes`, and the loops `--repeats` names.
pub(crate) fn answer(asked: &StoryAsked, route: &Route, homes: &FxHashMap<Rc<str>, Rc<str>>, repeats: Option<&[crate::story_repeats_text::RepeatedRounds]>) -> StoryAnswered {
    let package_of = |file: &str| homes.get(file).cloned();
    let own = package_of(&route.file);
    let lines = numbered(route);
    let steps = lines.iter().filter(|line| line.step.is_some()).count();
    let reading = asked.reading.as_ref();
    let json = |fields: Vec<(&str, Value)>| {
        let mut head = head_json(route, own.as_deref(), reading);
        head.insert("steps".into(), steps.into());
        for (key, value) in fields {
            head.insert(key.into(), value);
        }
        format!("{}\n", stringify(&Value::Object(head)))
    };
    let said = |body: Vec<String>| format!("{}\n", header(route, steps, reading, SAID).into_iter().chain(body).collect::<Vec<_>>().join("\n"));
    let done = |text: String| StoryAnswered { text: Some(text), refused: None };
    if let Some(pattern) = &asked.page {
        return done(if asked.json { json(vec![("page", page_json(route, pattern))]) } else { said(page_text(route, pattern)) });
    }
    if let Some(repeats) = repeats {
        return done(if asked.json { json(vec![("repeats", repeats_json(repeats))]) } else { said(repeats_text(route, repeats)) });
    }
    let part = match part_of(&lines, asked, &package_of, own.as_ref(), steps) {
        Ok(part) => part,
        Err(refused) => return StoryAnswered { text: None, refused: Some(refused) },
    };
    let empty = part.lines.is_empty();
    let drawn = drawings(part.lines, &package_of, &part.open);
    let width = steps.to_string().len();
    let starts = arm_starts(lines.iter(), &route.untaken);
    let draw = |drawing: &Drawing| drawing_text(drawing, !route.before.is_empty(), width, &route.untaken, &starts);
    let whole = asked.whole == Some(true);
    // The header, with the most lines said before the first step first: they give way before the route does.
    let heads: Vec<String> = (0..=SAID).map(|fewer| format!("{}\n", header(route, steps, reading, SAID - fewer).join("\n"))).collect();
    let least = heads.iter().fold(&heads[0], |least, each| if units(each) < units(least) { each } else { least });
    let telling = Telling { drawn: &drawn, steps, empty, asked: part.asked.as_deref(), kept: part.kept.as_deref() };
    // Finest first: a level says how long the whole answer would be one level down.
    let mut sizes = vec![0; drawn.len()];
    let mut texts = vec![String::new(); drawn.len()];
    for at in (0..drawn.len()).rev() {
        texts[at] = telling.told(at, draw(&drawn[at]), &sizes);
        sizes[at] = units(&heads[0]) + units(&texts[at]);
    }
    let chosen = pick(&texts.iter().map(|text| units(least) + units(text)).collect::<Vec<_>>(), whole);
    let reading = &drawn[chosen];
    if asked.json {
        let mut fields = vec![("reading", drawing_json(reading))];
        let never = drawn_untaken(reading, &route.untaken);
        if !never.is_empty() {
            fields.push(("untaken", Value::Array(never)));
        }
        if chosen + 1 < drawn.len() {
            let mut finer = Map::new();
            finer.insert("level".into(), drawn[chosen + 1].level().into());
            finer.insert("characters".into(), sizes[chosen + 1].into());
            fields.push(("finer", Value::Object(finer)));
        }
        return done(json(fields));
    }
    let text = &texts[chosen];
    let head = if whole { Some(&heads[0]) } else { heads.iter().find(|each| units(each) + units(text) < BUDGET) };
    if let Some(head) = head {
        return done(format!("{head}{text}"));
    }
    let room = BUDGET.saturating_sub(units(least));
    done(format!("{least}{}", fitted(reading, room, &|drawing, left| telling.told(chosen, draw(drawing).into_iter().chain(left).collect(), &sizes))))
}

/// What a drawing is told with: the levels it was chosen among, and what the part asked for.
struct Telling<'d, 'a> {
    drawn: &'d [Drawing<'a>],
    steps: usize,
    empty: bool,
    asked: Option<&'d str>,
    kept: Option<&'d str>,
}

impl Telling<'_, '_> {
    /// What follows the header when the part is drawn at level `at`, with `body` drawn.
    fn told(&self, at: usize, body: Vec<String>, sizes: &[usize]) -> String {
        let mut text: Vec<String> = Vec::new();
        let reading = &self.drawn[at];
        if self.steps == 0 {
            text.extend(["".to_owned(), "  the test ran no instrumented code".to_owned()]);
        } else if self.empty {
            text.extend(["".to_owned(), format!("  the test does not go through {}", self.asked.unwrap_or("such a step"))]);
        } else {
            if at + 1 < self.drawn.len() {
                text.push(format!(
                    "  drawn by {}: by {} it would be {} characters, and a story is kept under {BUDGET};",
                    reading.level(),
                    self.drawn[at + 1].level(),
                    sizes[at + 1]
                ));
                text.push("  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole".to_owned());
            }
            if let Some(kept) = self.kept {
                text.push(format!("  {kept}"));
            }
            text.extend(key_of(reading));
            text.extend(body);
        }
        format!("{}\n", text.join("\n"))
    }
}

/// The most packages or files told under `room` characters, at least one, with how many are left out.
fn fitted(reading: &Drawing, room: usize, told: &dyn Fn(&Drawing, Vec<String>) -> String) -> String {
    let rows = match reading {
        Drawing::Packages(packages) => packages.len(),
        Drawing::Files(files) => files.len(),
        _ => 0,
    };
    if rows < 2 {
        return told(reading, Vec::new());
    }
    let cut = |shown: usize| -> String {
        let fewer = match reading {
            Drawing::Packages(packages) => Drawing::Packages(packages[..shown].to_vec()),
            Drawing::Files(files) => Drawing::Files(files[..shown].to_vec()),
            _ => unreachable!("only packages and files are cut"),
        };
        let left = rows - shown;
        let level = reading.level();
        let noun = if left == 1 { &level[..level.len() - 1] } else { level };
        told(&fewer, vec![format!("  … and {left} more {noun}")])
    };
    let (mut fits, mut over) = (1, rows);
    while over - fits > 1 {
        let middle = (fits + over) >> 1;
        if units(&cut(middle)) < room {
            fits = middle;
        } else {
            over = middle;
        }
    }
    cut(fits)
}

/// The part of the route a zoom asks for, and the packages it opens.
struct Part<'a> {
    lines: Vec<Item<'a>>,
    open: FxHashSet<Rc<str>>,
    /// What `--in` or `--package` asked for, to say so when the case goes through none of it.
    asked: Option<String>,
    /// Which steps the part keeps, said above them, so a step outside what was asked is not read as a filter ignored.
    kept: Option<String>,
}

fn part_of<'a>(lines: &[Line<'a>], asked: &StoryAsked, package_of: &dyn Fn(&str) -> Option<Rc<str>>, own: Option<&Rc<str>>, steps: usize) -> Result<Part<'a>, String> {
    let mut open: FxHashSet<Rc<str>> = own.into_iter().cloned().collect();
    if asked.in_file.is_some() || asked.package.is_some() {
        let inside = |file: &str| match (&asked.in_file, &asked.package) {
            (Some(within), _) => file == within,
            (_, Some(package)) => package_of(file).is_some_and(|home| *home == **package),
            _ => false,
        };
        for line in lines.iter().filter(|line| through(line, &inside)) {
            let files: Vec<&str> = match line.stop {
                Some(Stop::Loaded { loaded, .. }) => loaded.iter().map(|file| &**file).collect(),
                Some(Stop::Place { place, .. }) => vec![&place.file],
                None => Vec::new(),
            };
            for file in files {
                if let Some(home) = package_of(file).filter(|_| inside(file)) {
                    open.insert(home);
                }
            }
        }
        let what = match (&asked.in_file, &asked.package) {
            (Some(file), _) => format!("the file `{file}`"),
            (_, package) => format!("the package `{}`", package.as_deref().unwrap_or_default()),
        };
        let kept = format!("the steps through {what}, and the step either side of each run of them");
        return Ok(Part { lines: window(lines, &|line| through(line, &inside), 1), open, asked: Some(what), kept: Some(kept) });
    }
    if let Some(around) = asked.around {
        if around > steps as f64 {
            return Err(format!("--around {} is past the end: this route has {steps} steps", crate::story_json::js_number(around)));
        }
        let kept = format!("the {AROUND} steps either side of step {}, and the loops they sit in", crate::story_json::js_number(around));
        return Ok(Part { lines: window(lines, &|line| line.step.is_some_and(|step| step as f64 == around), AROUND), open, asked: None, kept: Some(kept) });
    }
    Ok(Part { lines: lines.iter().cloned().map(Item::Line).collect(), open, asked: None, kept: None })
}

/// What a drawing's marks mean, said above it.
fn key_of(reading: &Drawing) -> Vec<String> {
    let mut text = Vec::new();
    if let Drawing::Steps(_, passed) = reading {
        text.push(format!("  passed through {}, one line for each series of steps in a row there; open one with --package <name>", listed(passed)));
    }
    if matches!(reading, Drawing::Declarations(_)) {
        text.push("  key  step   the test going into a function or coming back to it; 39×6 is step 39, repeated 6 times".to_owned());
    }
    if matches!(reading, Drawing::Steps(..) | Drawing::Every(_)) {
        text.extend(
            [
                "  key  step   one function, method or callback, from the test going in or coming back until it goes to another",
                "       ×N     beside a function, how many times the test called it at this step; beside a branch or a loop, how",
                "              many times it ran there; under `steps a-b ran N times`, every pass of them is added",
                "       ✗      a branch the test never took, or a loop whose body never ran",
                "       ↑      a branch or a loop body the test went into at an earlier step; this step runs inside it",
                "       in 255 then:  inside the `then` branch of the `if` on line 255",
            ]
            .map(str::to_owned),
        );
    }
    text
}

/// `a, b and c`.
fn listed(names: &[Rc<str>]) -> String {
    match names {
        [] => "undefined".to_owned(),
        [one] => one.to_string(),
        [rest @ .., last] => format!("{} and {last}", rest.iter().map(|name| &**name).collect::<Vec<_>>().join(", ")),
    }
}

fn times(count: u64) -> String {
    match count {
        1 => "once".to_owned(),
        2 => "twice".to_owned(),
        _ => format!("{count} times"),
    }
}

/// What is said above a drawing, with up to `opening` lines of each kind said before the first step.
fn header(route: &Route, steps: usize, reading: Option<&Reading>, opening: usize) -> Vec<String> {
    let files = route.files.len();
    let mut lines = vec![format!("story  {} > {}", route.file, route.name)];
    if let Some(project) = &route.project {
        lines.push(format!("  under the project {project}"));
    }
    lines.push(format!(
        "  goes through {files} {} in {steps} {}",
        if files == 1 { "file" } else { "files" },
        if steps == 1 { "step" } else { "steps" }
    ));
    if let Some(reading) = reading.filter(|reading| reading.of > 1.0) {
        let label = reading.label.as_ref().map_or_else(String::new, |label| format!(", labelled {label}"));
        let written = reading.written.map_or_else(String::new, |written| format!(", written {}", iso_time(written)));
        let compare = if reading.unmatched.is_none() { "; set them against each other with --compare" } else { "" };
        lines.push(format!("  the newest of {} readings{label}{written}{compare}", crate::story_json::js_number(reading.of)));
    }
    if let Some(unmatched) = reading.and_then(|reading| reading.unmatched.as_ref()) {
        lines.push(format!("  {unmatched}"));
    }
    if route.stopped == Some(true) {
        lines.push("  the test threw or rejected, so the route ends where it stopped".to_owned());
    }
    if route.lost == Some(true) {
        lines.push("  a page the test ran in was gone before what it ran there was read, so the route is missing that".to_owned());
    }
    lines.extend(untaped_text(route).into_iter().map(|line| format!("  {line}")));
    if route.interleaved > 0 {
        lines.push(format!("  another test's work ran in the middle of this one {}, and is left out", times(route.interleaved)));
    }
    if let Some(documents) = route.documents {
        lines.push(format!(
            "  ran in {documents} page documents, each said where the route moves into it; a ref is its own document's, and what two of them did within one test line is in the order it reached the runner, not the order it ran"
        ));
    }
    lines.extend(unnoted_text(route).into_iter().map(|line| format!("  {line}")));
    for (part, said) in [("before the test", &route.opening_before), ("the test", &route.opening_route)] {
        if said.is_empty() {
            continue;
        }
        lines.push(format!("  said as {part} began, before its first step:"));
        lines.extend(said_text(said, "    ", opening));
    }
    lines.extend(unresolved_text(route).into_iter().map(|line| format!("  {line}")));
    lines
}

#[cfg(test)]
#[path = "story_answer_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "story_answer_json_tests.rs"]
mod json_tests;

#[cfg(test)]
#[path = "story_answer_limit_tests.rs"]
mod limit_tests;
