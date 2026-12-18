//! Routes `variance story` is answered for in tests, built by hand: a cart test through four files with a loop in it,
//! and an application that goes through a design system in another package of the workspace.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::FxHashMap;

use crate::story_answer::{answer, StoryAsked};
use crate::story_fold::Step;
use crate::story_places::Place;
use crate::story_repeats_text::RepeatedRounds;
use crate::story_route::{Arm, Route, Stop, Untaken};

/// A declaration of `file`, named by its coordinate as the record names its first one.
pub(crate) fn place(file: &str, name: &str, start: u32, end: u32, kind: &str) -> Rc<Place> {
    let at = if name.is_empty() { format!("{file}#module") } else { format!("{file}#{name}/entry") };
    placed_at(file, name, &at, start, end, kind)
}

pub(crate) fn placed_at(file: &str, name: &str, at: &str, start: u32, end: u32, kind: &str) -> Rc<Place> {
    Rc::new(Place { file: Rc::from(file), name: Rc::from(name), kind: Rc::from(kind), at: Rc::from(at), lines: Some((start, end)) })
}

/// An arm of `place` at `path`, gone into `times` times.
pub(crate) fn arm(place: &Place, path: &str, start: u32, end: u32, times: u64) -> Arm {
    let owner = place.at.strip_suffix("/entry").unwrap_or(&place.at);
    Arm { path: Rc::from(path), at: Rc::from(format!("{owner}/{path}")), lines: Some((start, end)), times }
}

pub(crate) fn stop(place: Rc<Place>, entered: u64, arms: Vec<Arm>, said: Option<&[&str]>) -> Step<Stop> {
    Step::Token(Stop::Place { place, entered, arms, said: said.map(|said| said.iter().map(|line| Rc::from(*line)).collect()), time: None })
}

/// A function of `file` entered once, nothing said.
pub(crate) fn at(file: &str, name: &str, start: u32, end: u32) -> Step<Stop> {
    stop(place(file, name, start, end, "function"), 1, Vec::new(), None)
}

/// A function of `file` entered once, with what was said at it.
pub(crate) fn said_at(file: &str, name: &str, start: u32, end: u32, said: &[&str]) -> Step<Stop> {
    stop(place(file, name, start, end, "function"), 1, Vec::new(), Some(said))
}

pub(crate) fn strings(items: &[&str]) -> Vec<Rc<str>> {
    items.iter().map(|item| Rc::from(*item)).collect()
}

/// A route through `count` declarations in `file`, each once, numbered from `from`.
pub(crate) fn parts(file: &str, count: u32, from: u32) -> Vec<Step<Stop>> {
    (from..from + count).map(|at| self::at(file, &format!("part{at}"), at + 1, at + 1)).collect()
}

/// A route of `cart.test.ts` with `before` and `steps`, through `files`, nothing else said of it.
pub(crate) fn route(before: Vec<Step<Stop>>, steps: Vec<Step<Stop>>, files: &[&str], interleaved: u64) -> Route {
    Route {
        file: "src/cart.test.ts".into(),
        name: "cart > removes the last item".into(),
        before,
        route: steps,
        opening_before: Vec::new(),
        opening_route: Vec::new(),
        unnoted: 0,
        files: strings(files),
        unresolved: Vec::new(),
        untaken: Vec::new(),
        untaped: 0,
        interleaved,
        stopped: None,
        project: None,
        lost: None,
        documents: None,
        extent: None,
    }
}

pub(crate) const CART_FILES: [&str; 5] = ["src/cart.test.ts", "src/cart.ts", "src/format.ts", "src/price.ts", "src/tax.ts"];

pub(crate) fn remove_item() -> Rc<Place> {
    place("src/cart.ts", "Cart/removeItem", 12, 30, "function")
}

/// `Cart/removeItem` with the `then` of its `if` taken once and its loop round forty times.
pub(crate) fn remove_item_stop() -> Step<Stop> {
    let place = remove_item();
    let arms = vec![arm(&place, "if#0/then", 14, 16, 1), arm(&place, "for#0/body", 18, 22, 40)];
    stop(place, 1, arms, None)
}

/// The cart's steps: four files loaded, `removeItem`, then two steps forty times over.
pub(crate) fn cart_steps() -> Vec<Step<Stop>> {
    vec![
        Step::Token(Stop::Loaded { loaded: strings(&["src/cart.ts", "src/price.ts", "src/format.ts", "src/tax.ts"]), said: None, time: None, late: false }),
        remove_item_stop(),
        Step::Repeat(vec![stop(place("src/price.ts", "applyTier", 6, 8, "function"), 40, Vec::new(), None), stop(place("src/format.ts", "", 1, 1, "module"), 1, Vec::new(), None)], 40),
    ]
}

/// `ROUTE` of the old `story.test.ts`: a hook, then the cart's steps, with another test's work interleaved twice.
pub(crate) fn cart() -> Route {
    route(vec![at("src/cart.test.ts", "beforeEach.arg0", 3, 8)], cart_steps(), &CART_FILES, 2)
}

/// `cart` with `steps` in place of the cart's.
pub(crate) fn cart_with(steps: Vec<Step<Stop>>) -> Route {
    route(vec![at("src/cart.test.ts", "beforeEach.arg0", 3, 8)], steps, &CART_FILES, 2)
}

/// What `removeItem` never went into: the `else` of its `if`, and the code after its loop.
pub(crate) fn remove_item_untaken() -> Untaken {
    let place = remove_item();
    let arms = vec![arm(&place, "if#0/else", 17, 17, 0), arm(&place, "for#0/after", 24, 29, 0)];
    Untaken { place, arms }
}

/// A long route of an application that goes through a design system beside it.
pub(crate) fn app() -> Route {
    let mut steps = vec![at("src/app.ts", "render", 1, 9)];
    steps.extend(parts("ui/src/button.ts", 300, 0));
    steps.push(at("src/app.ts", "onClick", 10, 12));
    route(Vec::new(), steps, &["src/app.ts", "ui/src/button.ts"], 0)
}

pub(crate) fn packages(homes: &[(&str, &str)]) -> FxHashMap<Rc<str>, Rc<str>> {
    homes.iter().map(|(file, home)| (Rc::from(*file), Rc::from(*home))).collect()
}

pub(crate) fn app_packages() -> FxHashMap<Rc<str>, Rc<str>> {
    packages(&[("src/cart.test.ts", "app"), ("src/app.ts", "app"), ("ui/src/button.ts", "@acme/ui")])
}

/// What is asked when nothing is narrowed: the text of the whole route.
pub(crate) fn asked() -> StoryAsked {
    StoryAsked {
        path: String::new(),
        root: String::new(),
        json: false,
        reading: None,
        whole: None,
        in_file: None,
        package: None,
        around: None,
        page: None,
        repeats: None,
    }
}

/// `route`'s answer to `asked`, with each file's package from `homes` and the loops `repeats` names: the text, or why
/// it was refused.
pub(crate) fn told_with(route: &Route, asked: &StoryAsked, homes: &FxHashMap<Rc<str>, Rc<str>>, repeats: Option<&[RepeatedRounds]>) -> Result<String, String> {
    let answered = answer(asked, route, homes, repeats);
    match (answered.text, answered.refused) {
        (Some(text), None) => Ok(text),
        (None, Some(refused)) => Err(refused),
        _ => panic!("an answer is a text or a refusal"),
    }
}

/// `route`'s text answer to `asked`, in no package.
pub(crate) fn told(route: &Route, asked: StoryAsked) -> String {
    told_with(route, &asked, &FxHashMap::default(), None).expect("answered")
}

/// `route`'s json answer to `asked`, parsed.
pub(crate) fn json(route: &Route, asked: StoryAsked, homes: &FxHashMap<Rc<str>, Rc<str>>) -> serde_json::Value {
    let text = told_with(route, &StoryAsked { json: true, ..asked }, homes, None).expect("answered");
    serde_json::from_str(&text).expect("json")
}

/// `text` as its lines.
pub(crate) fn lines(text: &str) -> Vec<&str> {
    text.split('\n').collect()
}

/// The lines of `text` from the first that is `from`.
pub(crate) fn from<'t>(text: &'t str, first: &str) -> Vec<&'t str> {
    let all = lines(text);
    let at = all.iter().position(|line| *line == first).unwrap_or_else(|| panic!("no line `{first}` in:\n{text}"));
    all[at..].to_vec()
}

pub(crate) const HEAD: [&str; 3] = [
    "story  src/cart.test.ts > cart > removes the last item",
    "  goes through 5 files in 5 steps",
    "  another test's work ran in the middle of this one twice, and is left out",
];

pub(crate) const KEY: [&str; 6] = [
    "  key  step   one function, method or callback, from the test going in or coming back until it goes to another",
    "       ×N     beside a function, how many times the test called it at this step; beside a branch or a loop, how",
    "              many times it ran there; under `steps a-b ran N times`, every pass of them is added",
    "       ✗      a branch the test never took, or a loop whose body never ran",
    "       ↑      a branch or a loop body the test went into at an earlier step; this step runs inside it",
    "       in 255 then:  inside the `then` branch of the `if` on line 255",
];

pub(crate) const FILES: [&str; 3] = ["", "  in src: cart.test.ts, cart.ts, price.ts, format.ts, tax.ts", ""];

/// `parts` joined as lines, each part a list of lines.
pub(crate) fn joined(parts: &[&[&str]]) -> String {
    parts.concat().join("\n")
}
