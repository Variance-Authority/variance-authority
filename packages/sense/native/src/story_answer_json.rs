//! A route's parts as the JSON `variance story --format json` answers with, keys in the order the TypeScript reading
//! put them, so the answer reads as it always has.

// compass: variance-authority.reach.story

use serde_json::{Map, Value};

use crate::story_json::number;
use crate::story_levels::{Drawing, Passing};
use crate::story_places::Place;
use crate::story_route::{Arm, Route, Stop, Timing, Untaken};
use crate::story_view::{Item, Line};

fn object(fields: Vec<(&str, Value)>) -> Value {
    Value::Object(fields.into_iter().map(|(key, value)| (key.to_owned(), value)).collect())
}

fn lines_of(fields: &mut Map<String, Value>, lines: Option<(u32, u32)>) {
    if let Some((start, end)) = lines {
        fields.insert("startLine".into(), start.into());
        fields.insert("endLine".into(), crate::story_js::end_line(end).into());
    }
}

fn strings<S: AsRef<str>>(items: &[S]) -> Value {
    Value::Array(items.iter().map(|item| Value::String(item.as_ref().to_owned())).collect())
}

fn steps(items: &[u64]) -> Value {
    Value::Array(items.iter().map(|step| Value::from(*step)).collect())
}

pub(crate) fn place_json(place: &Place) -> Value {
    let mut fields = Map::new();
    fields.insert("file".into(), (*place.file).into());
    fields.insert("name".into(), (*place.name).into());
    fields.insert("kind".into(), (*place.kind).into());
    fields.insert("at".into(), (*place.at).into());
    lines_of(&mut fields, place.lines);
    Value::Object(fields)
}

fn arm_json(arm: &Arm, times: bool) -> Value {
    let mut fields = Map::new();
    fields.insert("path".into(), (*arm.path).into());
    fields.insert("at".into(), (*arm.at).into());
    lines_of(&mut fields, arm.lines);
    if times {
        fields.insert("times".into(), arm.times.into());
    }
    Value::Object(fields)
}

fn time_json(time: &Timing) -> Value {
    let mut fields = Map::new();
    fields.insert("at".into(), number(time.at));
    if let Some(leg) = time.leg {
        fields.insert("leg".into(), number(leg));
        if time.crossed {
            fields.insert("crossed".into(), true.into());
        }
    }
    Value::Object(fields)
}

/// A stop's own fields, put after what `fields` already holds.
fn stop_into(stop: &Stop, fields: &mut Map<String, Value>) {
    let said = |fields: &mut Map<String, Value>| {
        if let Some(said) = stop.said() {
            fields.insert("said".into(), strings(said));
        }
    };
    let time = |fields: &mut Map<String, Value>| {
        if let Some(time) = stop.time() {
            fields.insert("time".into(), time_json(time));
        }
    };
    match stop {
        Stop::Place { place, entered, arms, .. } => {
            fields.insert("place".into(), place_json(place));
            fields.insert("entered".into(), (*entered).into());
            fields.insert("arms".into(), Value::Array(arms.iter().map(|arm| arm_json(arm, true)).collect()));
            said(fields);
            time(fields);
        }
        Stop::Loaded { loaded, late, .. } => {
            fields.insert("loaded".into(), strings(loaded));
            if *late {
                time(fields);
                said(fields);
            } else {
                said(fields);
                time(fields);
            }
        }
    }
}

fn line_json(line: &Line) -> Value {
    let mut fields = Map::new();
    match line.stop {
        None => {
            fields.insert("repeats".into(), line.times.unwrap_or(0).into());
            if let Some((from, to)) = line.span {
                fields.insert("steps".into(), steps(&[from, to]));
            }
            fields.insert("depth".into(), line.depth.into());
            fields.insert("before".into(), line.before.into());
        }
        Some(stop) => {
            fields.insert("step".into(), line.step.unwrap_or(0).into());
            fields.insert("depth".into(), line.depth.into());
            fields.insert("before".into(), line.before.into());
            stop_into(stop, &mut fields);
        }
    }
    Value::Object(fields)
}

fn item_json(item: &Item) -> Value {
    match item {
        Item::Line(line) => line_json(line),
        Item::Gap { gap: (from, to), depth } => object(vec![("gap", steps(&[*from, *to])), ("depth", (*depth).into())]),
    }
}

/// A drawing as its json reading.
pub(crate) fn drawing_json(drawing: &Drawing) -> Value {
    let level = ("level", Value::from(drawing.level()));
    match drawing {
        Drawing::Packages(packages) => object(vec![
            level,
            ("packages", Value::Array(packages.iter().map(|each| object(vec![
                ("package", (*each.package).into()),
                ("own", each.own.into()),
                ("files", each.files.into()),
                ("steps", steps(&each.steps)),
            ])).collect())),
        ]),
        Drawing::Files(files) => object(vec![
            level,
            ("files", Value::Array(files.iter().map(|file| {
                let mut fields = Map::new();
                fields.insert("file".into(), (*file.file).into());
                if let Some(home) = &file.package {
                    fields.insert("package".into(), (**home).into());
                }
                if let Some(at) = file.loaded_at {
                    fields.insert("loadedAt".into(), at.into());
                }
                fields.insert("steps".into(), steps(&file.steps));
                Value::Object(fields)
            }).collect())),
        ]),
        Drawing::Declarations(visits) => object(vec![
            level,
            ("visits", Value::Array(visits.iter().map(|file| {
                let mut fields = Map::new();
                fields.insert("file".into(), (*file.file).into());
                if let Some(at) = file.loaded_at {
                    fields.insert("loadedAt".into(), at.into());
                }
                fields.insert("declarations".into(), Value::Array(file.declarations.iter().map(|visit| {
                    let mut one = Map::new();
                    one.insert("name".into(), (*visit.name).into());
                    one.insert("kind".into(), (*visit.kind).into());
                    lines_of(&mut one, visit.lines);
                    one.insert("steps".into(), steps(&visit.steps));
                    one.insert("passes".into(), steps(&visit.passes));
                    Value::Object(one)
                }).collect()));
                Value::Object(fields)
            }).collect())),
        ]),
        Drawing::Steps(lines, passed) => object(vec![
            level,
            ("lines", Value::Array(lines.iter().map(|line| match line {
                Passing::Item(item) => item_json(item),
                Passing::Through(through) => object(vec![
                    ("through", (*through.through).into()),
                    ("steps", steps(&[through.steps.0, through.steps.1])),
                    ("names", strings(&through.names)),
                    ("depth", through.depth.into()),
                    ("before", through.before.into()),
                ]),
            }).collect())),
            ("passed", strings(passed)),
        ]),
        Drawing::Every(lines) => object(vec![level, ("lines", Value::Array(lines.iter().map(item_json).collect()))]),
    }
}

/// What the declarations a drawing draws never went into: the route carries it once, and so does the reading.
pub(crate) fn drawn_untaken(drawing: &Drawing, untaken: &[Untaken]) -> Vec<Value> {
    let mut drawn = rustc_hash::FxHashSet::default();
    let mut add = |item: &Item| {
        if let Item::Line(Line { stop: Some(Stop::Place { place, .. }), .. }) = item {
            drawn.insert(place.at.clone());
        }
    };
    match drawing {
        Drawing::Steps(lines, _) => lines.iter().for_each(|line| if let Passing::Item(item) = line { add(item) }),
        Drawing::Every(lines) => lines.iter().for_each(&mut add),
        _ => return Vec::new(),
    }
    untaken
        .iter()
        .filter(|one| drawn.contains(&one.place.at))
        .map(|one| object(vec![("place", place_json(&one.place)), ("arms", Value::Array(one.arms.iter().map(|arm| arm_json(arm, false)).collect()))]))
        .collect()
}

/// What every json answer opens with: the route but its steps, its package, and which readings it was read from.
pub(crate) fn head_json(route: &Route, own: Option<&str>, reading: Option<&crate::story_answer::Reading>) -> Map<String, Value> {
    let mut head = Map::new();
    head.insert("file".into(), route.file.clone().into());
    head.insert("name".into(), route.name.clone().into());
    head.insert("files".into(), strings(&route.files));
    head.insert("unresolved".into(), strings(&route.unresolved));
    if !route.opening_before.is_empty() || !route.opening_route.is_empty() {
        let mut opening = Map::new();
        if !route.opening_before.is_empty() {
            opening.insert("before".into(), strings(&route.opening_before));
        }
        if !route.opening_route.is_empty() {
            opening.insert("route".into(), strings(&route.opening_route));
        }
        head.insert("opening".into(), Value::Object(opening));
    }
    if route.unnoted > 0 {
        head.insert("unnoted".into(), route.unnoted.into());
    }
    head.insert("untaped".into(), route.untaped.into());
    head.insert("interleaved".into(), route.interleaved.into());
    if let Some(stopped) = route.stopped {
        head.insert("stopped".into(), stopped.into());
    }
    if let Some(project) = &route.project {
        head.insert("project".into(), project.clone().into());
    }
    if let Some(lost) = route.lost {
        head.insert("lost".into(), lost.into());
    }
    if let Some(documents) = route.documents {
        head.insert("documents".into(), documents.into());
    }
    if let Some(extent) = route.extent {
        let mut fields = Map::new();
        fields.insert("first".into(), number(extent.first));
        fields.insert("last".into(), number(extent.last));
        if let Some(end) = extent.end {
            fields.insert("end".into(), number(end));
        }
        head.insert("extent".into(), Value::Object(fields));
    }
    if let Some(own) = own {
        head.insert("package".into(), own.into());
    }
    if let Some(reading) = reading {
        head.insert("readings".into(), reading.of.into());
        if let Some(label) = &reading.label {
            head.insert("label".into(), label.clone().into());
        }
        if let Some(written) = reading.written {
            head.insert("written".into(), number(written));
        }
        if let Some(unmatched) = &reading.unmatched {
            head.insert("unmatched".into(), unmatched.clone().into());
        }
    }
    head
}
