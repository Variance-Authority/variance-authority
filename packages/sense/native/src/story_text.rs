//! A route as the text a reader reads: every step a line, the arms it took drawn under it as the code is nested, and
//! what was said there under that, `» handed name=value`; or, at a coarser level, the packages, files or declarations
//! it went through with the steps it was there. `variance story` draws a test's route by it, and `variance ask ran
//! --story` an execution's, so a step and what it was handed read the same in both.

// compass: variance-authority.reach.story

use std::rc::Rc;

use rustc_hash::FxHashMap;

use crate::story_levels::{Drawing, FileSteps, PackageVisits, Passing, Through};
use crate::story_places::Place;
use crate::story_route::{Arm, Route, Stop, Timing, Untaken};
use crate::story_tree::{arm_tree, Starts};
use crate::story_view::{numbered, FileVisits, Item, Line};

/// Lines said before a part's first step, or at one step, listed before the rest are counted.
pub(crate) const SAID: usize = 5;

/// When the first recorded step of an execution ran, on any head, and how far the tellings of it reach.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Span {
    pub start: f64,
    pub end: f64,
    pub whole: bool,
    pub heads: u64,
}

/// One line of a part as the text draws it: a line or a gap of a window, or steps passed through.
#[derive(Clone, Copy)]
pub(crate) enum Drawn<'l, 'a> {
    Item(&'l Item<'a>),
    Through(&'l Through),
}

/// Every step of a route, numbered, with the arms it took, what was said there and, where it was stamped, when in
/// `span` it ran, blank line first.
pub(crate) fn route_text(route: &Route, span: Option<&Span>) -> Vec<String> {
    let lines: Vec<Item> = numbered(route).into_iter().map(Item::Line).collect();
    let steps = lines.iter().filter(|line| line.line().is_some_and(|line| line.step.is_some())).count();
    let starts = arm_starts(lines.iter().filter_map(Item::line), &route.untaken);
    let mut text = Vec::new();
    let drawn: Vec<Drawn> = lines.iter().map(Drawn::Item).collect();
    lines_text(&drawn, !route.before.is_empty(), steps.to_string().len(), &route.untaken, &starts, &mut text, span);
    text
}

/// What the tape lost of a route's visits, said when it lost any.
pub(crate) fn untaped_text(route: &Route) -> Vec<String> {
    if route.untaped > 0 {
        vec![format!("the recording filled up, and {} later visits are not on this route", route.untaped)]
    } else {
        Vec::new()
    }
}

/// What the tape lost of the lines said on a route, said when it lost any.
pub(crate) fn unnoted_text(route: &Route) -> Vec<String> {
    if route.unnoted > 0 {
        vec![format!("the recording kept its first lines said, and {} later ones are not on this route", route.unnoted)]
    } else {
        Vec::new()
    }
}

/// The files a route is drawn through as the file alone, said when there are any.
pub(crate) fn unresolved_text(route: &Route) -> Vec<String> {
    let files = route.unresolved.len();
    if files == 0 {
        return Vec::new();
    }
    let (are, them) = if files == 1 { ("file is", "it") } else { ("files are", "them") };
    vec![format!("{files} {are} drawn as the file alone: the recording holds no regions for {them} at this text")]
}

/// How long after one telling of an execution the next began, or nothing where either carries no times or they overlap.
pub(crate) fn gap_text(before: &Route, after: &Route, span: &Span, untold: bool) -> String {
    let (Some(told), Some(next)) = (before.extent, after.extent) else { return String::new() };
    let gap = next.first - told.end.unwrap_or(told.last);
    if gap < 0.0 {
        return String::new();
    }
    let from = if told.end.is_none() { "the last recorded of the above" } else { "the above ended" };
    format!(", {} after {from}{}", share_text(gap, span), if untold { ", where a telling not kept may have run" } else { "" })
}

/// When a step ran within `span`: `+10.0 ms, then 30.0 ms (60%)`.
pub(crate) fn time_text(time: &Timing, span: &Span) -> String {
    let at = format!("+{}", duration(time.at - span.start));
    let Some(leg) = time.leg else { return at };
    format!("{at}, then {}{}", share_text(leg, span), if time.crossed { ", other work of the process in it" } else { "" })
}

/// What a span's steps are placed in: when it began and how long it was, or how far the tellings of it reach.
pub(crate) fn span_text(span: &Span) -> String {
    let length = format!("{} {}", duration(span.end - span.start), if span.whole { "in all" } else { "as far as it was recorded" });
    let clocks = if span.heads > 1 { "; heads are placed by their own machines' clocks" } else { "" };
    format!("began {}, {length}; each step: when it ran, then the time to the next recorded step and its share{clocks}", iso_time(span.start))
}

fn share_text(milliseconds: f64, span: &Span) -> String {
    let whole = span.end - span.start;
    if whole > 0.0 {
        format!("{} ({}%)", duration(milliseconds), js_round(milliseconds / whole * 100.0))
    } else {
        duration(milliseconds)
    }
}

/// A step's own tenths, whatever its size, so the steps of one listing read on one scale.
fn duration(milliseconds: f64) -> String {
    format!("{} ms", to_fixed(milliseconds, 1))
}

/// `Math.round`: halves go up.
pub(crate) fn js_round(value: f64) -> i64 {
    (value + 0.5).floor() as i64
}

/// `Number.prototype.toFixed`: the exact decimal value of the double, a tie rounded away from zero.
pub(crate) fn to_fixed(value: f64, digits: usize) -> String {
    if !value.is_finite() || value.abs() >= 1e21 {
        return crate::story_json::js_number(value);
    }
    // Rust prints a double's exact decimal expansion at any precision, so a tie is seen as one.
    let exact = format!("{:.*}", digits + 40, value.abs());
    let (whole, fraction) = exact.split_once('.').unwrap();
    let mut kept: Vec<u8> = whole.bytes().chain(fraction.bytes().take(digits)).collect();
    if fraction.as_bytes()[digits] >= b'5' {
        let mut at = kept.len();
        loop {
            if at == 0 {
                kept.insert(0, b'1');
                break;
            }
            at -= 1;
            if kept[at] == b'9' {
                kept[at] = b'0';
            } else {
                kept[at] += 1;
                break;
            }
        }
    }
    let point = kept.len() - digits;
    let mut text = String::from_utf8(kept[..point].to_vec()).unwrap();
    if digits > 0 {
        text.push('.');
        text.push_str(std::str::from_utf8(&kept[point..]).unwrap());
    }
    // `(-0.04).toFixed(1)` is `-0.0`: the sign is the value's, not the digits'.
    if value < 0.0 { format!("-{text}") } else { text }
}

/// `new Date(milliseconds).toISOString()`.
pub(crate) fn iso_time(milliseconds: f64) -> String {
    let total = milliseconds.floor() as i64;
    let (days, of_day) = (total.div_euclid(86_400_000), total.rem_euclid(86_400_000));
    // Howard Hinnant's civil-from-days.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    let year = if (0..=9999).contains(&year) { format!("{year:04}") } else { format!("{}{:06}", if year < 0 { '-' } else { '+' }, year.abs()) };
    format!(
        "{year}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        of_day / 3_600_000,
        of_day / 60_000 % 60,
        of_day / 1000 % 60,
        of_day % 1000
    )
}

/// A drawing as the lines of text it reads as, blank line first.
pub(crate) fn drawing_text(drawing: &Drawing, sections: bool, width: usize, untaken: &[Untaken], starts: &Starts) -> Vec<String> {
    let mut text = Vec::new();
    match drawing {
        Drawing::Packages(packages) => packages_text(packages, &mut text),
        Drawing::Files(files) => files_text(files, &mut text),
        Drawing::Declarations(visits) => overview_text(visits, &mut text),
        Drawing::Steps(lines, _) => {
            let drawn: Vec<Drawn> = lines.iter().map(|line| match line {
                Passing::Item(item) => Drawn::Item(item),
                Passing::Through(through) => Drawn::Through(through),
            }).collect();
            lines_text(&drawn, sections, width, untaken, starts, &mut text, None);
        }
        Drawing::Every(lines) => {
            let drawn: Vec<Drawn> = lines.iter().map(Drawn::Item).collect();
            lines_text(&drawn, sections, width, untaken, starts, &mut text, None);
        }
    }
    text
}

fn packages_text(packages: &[PackageVisits], text: &mut Vec<String>) {
    text.push(String::new());
    for each in packages {
        let files = format!("{} {}", each.files, if each.files == 1 { "file" } else { "files" });
        text.push(format!("  {}{}  {files}, {}", each.package, if each.own { "  the test's own" } else { "" }, step_list(&each.steps, None)));
    }
}

fn files_text(files: &[FileSteps], text: &mut Vec<String>) {
    let mut homes: Vec<&Option<Rc<str>>> = files.iter().map(|file| &file.package).collect();
    homes.dedup();
    let grouped = {
        let mut distinct: Vec<&Option<Rc<str>>> = Vec::new();
        for home in homes {
            if !distinct.contains(&home) {
                distinct.push(home);
            }
        }
        distinct.len() > 1
    };
    let mut home: Option<&Option<Rc<str>>> = None;
    text.push(String::new());
    for file in files {
        if grouped && (home != Some(&file.package) || text.len() == 1) {
            text.push(format!("  {}", file.package.as_deref().unwrap_or("(no package)")));
        }
        home = Some(&file.package);
        let mut said: Vec<String> = Vec::new();
        if let Some(at) = file.loaded_at {
            said.push(format!("loaded at step {at}"));
        }
        if !file.steps.is_empty() {
            said.push(step_list(&file.steps, None));
        }
        text.push(format!("  {}{}  {}", if grouped { "  " } else { "" }, file.file, said.join(", ")));
    }
}

fn overview_text(files: &[FileVisits], text: &mut Vec<String>) {
    for file in files {
        text.push(String::new());
        text.push(format!("  {}{}", file.file, file.loaded_at.map_or_else(String::new, |at| format!("  loaded at step {at}"))));
        for visit in &file.declarations {
            let where_ = line_range(visit.lines);
            let name = if where_.is_empty() { "(the file alone)".to_owned() } else { format!("{where_}  {}", declaration(&visit.name, &visit.kind)) };
            text.push(format!("    {name}  {}", step_list(&visit.steps, Some(&visit.passes))));
        }
    }
}

fn lines_text(lines: &[Drawn], sections: bool, width: usize, untaken: &[Untaken], starts: &Starts, text: &mut Vec<String>, span: Option<&Span>) {
    let names = short_names(lines);
    let short: FxHashMap<&str, &str> = names.iter().map(|(file, name)| (&**file, name.as_str())).collect();
    let never: FxHashMap<&str, &[Arm]> = untaken.iter().map(|one| (&*one.place.at, one.arms.as_slice())).collect();
    text.push(String::new());
    text.extend(files_in(&names));
    text.push(String::new());
    let mut before: Option<bool> = None;
    let blank = " ".repeat(width);
    for drawn in lines {
        let line = match drawn {
            Drawn::Item(Item::Gap { gap: (from, to), depth }) => {
                let steps = if from == to { format!("step {from}") } else { format!("steps {from}-{to}") };
                text.push(format!("  {blank}  {}… {steps} left out", "  ".repeat(*depth)));
                continue;
            }
            Drawn::Through(through) => {
                section(sections, through.before, &mut before, text);
                let (from, to) = through.steps;
                text.push(format!("  {:>width$}  {}through {}, steps {from}-{to}: {}", from, "  ".repeat(through.depth), through.through, named(&through.names)));
                continue;
            }
            Drawn::Item(Item::Line(line)) => line,
        };
        section(sections, line.before, &mut before, text);
        let indent = "  ".repeat(line.depth);
        let Some(stop) = line.stop else {
            let (from, to) = line.span.unwrap_or((0, 0));
            let steps = if from == to { format!("step {from}") } else { format!("steps {from}-{to}") };
            text.push(format!("  {blank}  {indent}{steps} ran {} times in all:", line.times.unwrap_or(0)));
            continue;
        };
        let number = format!("{:>width$}", line.step.unwrap_or(0));
        let when = match (stop.time(), span) {
            (Some(time), Some(span)) => format!("  {}", time_text(time, span)),
            _ => String::new(),
        };
        match stop {
            Stop::Loaded { loaded: files, .. } => {
                let shown: Vec<&str> = files.iter().map(|file| short.get(&**file).copied().unwrap_or(file)).collect();
                text.push(format!("  {number}  {indent}{}{when}", loaded(&shown)));
            }
            Stop::Place { place, entered, arms, .. } => {
                text.push(format!("  {number}  {indent}{}{when}", place_text(place, *entered, &short)));
                let tree = arm_tree(arms, never.get(&*place.at).copied().unwrap_or_default(), starts.get(&place.at));
                for branch in tree {
                    text.push(format!("  {blank}  {indent}  {branch}"));
                }
            }
        }
        if let Some(said) = stop.said() {
            text.extend(said_text(said, &format!("  {blank}  {indent}  "), SAID));
        }
    }
}

fn section(sections: bool, at: bool, before: &mut Option<bool>, text: &mut Vec<String>) {
    if sections && *before != Some(at) {
        text.push(if at { "  before the test" } else { "  the test" }.to_owned());
    }
    *before = Some(at);
}

/// What was said, one `»` line each: the first `listed` printed and the first `listed` handed, counted apart, then a
/// count of the rest.
pub(crate) fn said_text(said: &[Rc<str>], indent: &str, listed: usize) -> Vec<String> {
    let (mut printed, mut handed) = (0, 0);
    let mut shown = Vec::new();
    let mut told = 0;
    // Each change to the page is a line of its own, for `--page` to search; the step keeps its count.
    for line in said.iter().filter(|line| !line.starts_with("dom ")) {
        told += 1;
        let seen = if line.starts_with("handed ") || line.starts_with("holds ") || line.starts_with("returned ") { &mut handed } else { &mut printed };
        if *seen < listed {
            shown.push(format!("{indent}» {line}"));
        }
        *seen += 1;
    }
    let rest = told - shown.len();
    if rest > 0 {
        shown.push(format!("{indent}» and {rest} more {}", if rest == 1 { "line" } else { "lines" }));
    }
    shown
}

/// Where each arm the route took or never took starts, by declaration, so a step's arms are named by the line they start on.
pub(crate) fn arm_starts<'l, 'a: 'l>(lines: impl Iterator<Item = &'l Line<'a>>, untaken: &[Untaken]) -> Starts {
    let mut starts: Starts = FxHashMap::default();
    let mut add = |at: &Place, arms: &[Arm]| {
        let known = starts.entry(at.at.clone()).or_default();
        for arm in arms {
            if let Some((start, _)) = arm.lines {
                known.insert(arm.path.clone(), start);
            }
        }
    };
    for line in lines {
        if let Some(Stop::Place { place, arms, .. }) = line.stop {
            add(place, arms);
        }
    }
    for one in untaken {
        add(&one.place, &one.arms);
    }
    starts
}

/// Each file a drawing names, by its shortest trailing part that no other file there shares.
fn short_names(lines: &[Drawn]) -> Vec<(Rc<str>, String)> {
    let mut files: Vec<Rc<str>> = Vec::new();
    let mut seen = rustc_hash::FxHashSet::default();
    for line in lines {
        let Drawn::Item(Item::Line(Line { stop: Some(stop), .. })) = line else { continue };
        match stop {
            Stop::Loaded { loaded, .. } => {
                for file in loaded {
                    if seen.insert(file.clone()) {
                        files.push(file.clone());
                    }
                }
            }
            Stop::Place { place, .. } => {
                if seen.insert(place.file.clone()) {
                    files.push(place.file.clone());
                }
            }
        }
    }
    // A trailing part shared by two files is counted once for each, so a file's own part is found in one lookup.
    let mut tails: FxHashMap<&str, usize> = FxHashMap::default();
    for file in &files {
        for (at, _) in file.match_indices('/') {
            *tails.entry(&file[at..]).or_default() += 1;
        }
    }
    files
        .iter()
        .map(|file| {
            let parts: Vec<&str> = file.split('/').collect();
            let mut take = 1;
            while take < parts.len() {
                let tail = format!("/{}", parts[parts.len() - take..].join("/"));
                // This file ends with the part too, so another does when more than one does.
                if tails.get(tail.as_str()).copied().unwrap_or(0) <= 1 {
                    break;
                }
                take += 1;
            }
            (file.clone(), parts[parts.len() - take..].join("/"))
        })
        .collect()
}

/// The files a drawing names, grouped by the directory their short names leave off.
fn files_in(names: &[(Rc<str>, String)]) -> Vec<String> {
    let mut directories: Vec<(String, Vec<&str>)> = Vec::new();
    for (file, name) in names {
        let directory = file[..file.len() - name.len()].strip_suffix('/').unwrap_or(&file[..file.len() - name.len()]);
        let directory = if directory.is_empty() { "." } else { directory };
        match directories.iter_mut().find(|(known, _)| known == directory) {
            Some((_, files)) => files.push(name),
            None => directories.push((directory.to_owned(), vec![name])),
        }
    }
    let width = directories.iter().map(|(directory, _)| directory.encode_utf16().count()).max().unwrap_or(0);
    directories
        .iter()
        .enumerate()
        .map(|(at, (directory, files))| format!("  {} {} {}", if at == 0 { "in" } else { "  " }, pad_end(&format!("{directory}:"), width + 1), files.join(", ")))
        .collect()
}

/// A string's `length` as JS counts it, in UTF-16 code units.
pub(crate) fn units(text: &str) -> usize {
    text.encode_utf16().count()
}

/// `padStart`, counted in UTF-16 code units as JS counts.
pub(crate) fn pad_start(text: &str, width: usize) -> String {
    format!("{}{text}", " ".repeat(width.saturating_sub(units(text))))
}

/// `padEnd`, counted in UTF-16 code units as JS counts.
pub(crate) fn pad_end(text: &str, width: usize) -> String {
    let length = text.encode_utf16().count();
    format!("{text}{}", " ".repeat(width.saturating_sub(length)))
}

fn place_text(place: &Place, entered: u64, names: &FxHashMap<&str, &str>) -> String {
    let file = names.get(&*place.file).copied().unwrap_or(&place.file);
    let where_ = line_range(place.lines);
    if where_.is_empty() {
        format!("{file}{}", count(entered))
    } else {
        format!("{}  {file}:{where_}{}", declaration(&place.name, &place.kind), count(entered))
    }
}

/// `×N` for a count over one; nothing for once.
fn count(times: u64) -> String {
    if times > 1 { format!(" ×{times}") } else { String::new() }
}

fn line_range(lines: Option<(u32, u32)>) -> String {
    match lines {
        None => String::new(),
        Some((start, end)) if start == end => start.to_string(),
        Some((start, end)) => format!("{start}-{end}"),
    }
}

fn declaration(name: &str, kind: &str) -> String {
    let named = if name.is_empty() { "(top level)" } else { name };
    if kind == "function" || kind == "module" { named.to_owned() } else { format!("{named}  {kind}") }
}

/// Runs of steps a package or a file lists before the rest are counted; a declaration lists every one.
const LISTED: usize = 6;

/// Steps in order, consecutive ones as a range: `steps 3-5, 9, 12-14`; with `passes`, a step inside a repeat carries
/// how many times it went round, `39×6`, and every step is listed.
fn step_list(steps: &[u64], passes: Option<&[u64]>) -> String {
    if steps.len() == 1 {
        return format!("step {}{}", steps[0], passes.map_or_else(String::new, |passes| count(passes[0]).trim().to_owned()));
    }
    let mut runs: Vec<(u64, u64, u64)> = Vec::new();
    for (at, step) in steps.iter().enumerate() {
        let times = passes.map_or(1, |passes| passes[at]);
        match runs.last_mut() {
            Some(last) if *step == last.1 + 1 && times == last.2 => last.1 = *step,
            _ => runs.push((*step, *step, times)),
        }
    }
    let shown = if passes.is_none() { &runs[..runs.len().min(LISTED)] } else { &runs[..] };
    let rest = steps.len() as u64 - shown.iter().map(|(from, to, _)| to - from + 1).sum::<u64>();
    let listed: Vec<String> = shown.iter().map(|(from, to, times)| {
        let range = if from == to { from.to_string() } else { format!("{from}-{to}") };
        format!("{range}{}", count(*times).trim())
    }).collect();
    format!("steps {}{}", listed.join(", "), if rest > 0 { format!(", and {rest} more steps") } else { String::new() })
}

const SHOWN: usize = 3;

fn named(names: &[String]) -> String {
    let shown = names[..names.len().min(SHOWN)].join(", ");
    if names.len() > SHOWN { format!("{shown}, and {} more", names.len() - SHOWN) } else { shown }
}

fn loaded(files: &[&str]) -> String {
    let named = files[..files.len().min(SHOWN)].join(", ");
    let more = if files.len() > SHOWN { format!(", and {} more", files.len() - SHOWN) } else { String::new() };
    format!("loaded {} {}: {named}{more}", files.len(), if files.len() == 1 { "file" } else { "files" })
}
