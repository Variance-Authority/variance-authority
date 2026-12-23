//! Covering answers from a per-case record, in recorded coordinates.

// compass: variance-authority.reach

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;

use crate::journey_columns::FileFrame;
use crate::journey_read::Journey;
use crate::record_layout::LAYOUT;

#[path = "covering_view.rs"]
mod reading;
#[path = "covering_render.rs"]
mod render;
#[path = "covering_seen.rs"]
pub(crate) mod seen;
#[path = "covering_text.rs"]
mod text;

use reading::{Body, Range, Span, View, Witnesses};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Format {
    Text,
    Refs,
    Json,
}

pub(crate) struct Request<'a> {
    file: String,
    record: PathBuf,
    root: PathBuf,
    target: Option<Target<'a>>,
    format: Format,
    offset: usize,
    limit: usize,
    asked: Vec<&'a str>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(untagged)]
enum Target<'a> {
    Line { line: u32 },
    Lines { lines: Span },
    Function { function: &'a str },
}

impl Target<'_> {
    fn written(self) -> String {
        match self {
            Self::Line { line } => format!("line {line}"),
            Self::Lines { lines } => format!("lines {}-{}", lines.start_line, lines.end_line),
            Self::Function { function } => format!("function {function}"),
        }
    }
}

impl<'a> Request<'a> {
    pub(crate) fn parse(args: &[&'a str], cwd: &Path) -> Option<Self> {
        let mut flags = BTreeMap::new();
        let mut asked = Vec::new();
        let mut words = args.iter().copied();
        while let Some(flag) = words.next() {
            let (flag, value) = match flag.split_once('=') {
                Some(pair) => pair,
                None => (flag, words.next().filter(|value| !value.starts_with("--"))?),
            };
            if !matches!(
                flag,
                "--file"
                    | "--execution"
                    | "--suite"
                    | "--root"
                    | "--line"
                    | "--function"
                    | "--format"
                    | "--limit"
                    | "--offset"
            ) || value.is_empty()
                || flags.insert(flag, value).is_some()
            {
                return None;
            }
            if flag != "--offset" {
                asked.extend([flag, value]);
            }
        }
        let root = absolute(cwd, flags.get("--root").copied().unwrap_or("."))?;
        let file = absolute(&root, flags.get("--file")?)?;
        let file = file.strip_prefix(&root).ok()?.to_str()?.replace(std::path::MAIN_SEPARATOR, "/");
        let target = match (flags.get("--line"), flags.get("--function")) {
            (Some(_), Some(_)) => return None,
            (Some(line), None) => {
                let target = if let Some((first, last)) = line.split_once('-') {
                    let first = first.parse().ok()?;
                    let last = last.parse().ok()?;
                    if first == 0 || last < first {
                        return None;
                    }
                    if first == last {
                        Target::Line { line: first }
                    } else {
                        Target::Lines { lines: Span::new(first, last) }
                    }
                } else {
                    let line = line.parse().ok()?;
                    if line == 0 {
                        return None;
                    }
                    Target::Line { line }
                };
                Some(target)
            }
            (None, Some(function)) => Some(Target::Function { function }),
            (None, None) => None,
        };
        let format = match flags.get("--format").copied().unwrap_or("text") {
            "text" => Format::Text,
            "refs" => Format::Refs,
            "json" => Format::Json,
            _ => return None,
        };
        let record = match (flags.get("--execution"), flags.get("--suite")) {
            (Some(_), Some(_)) => return None,
            (Some(explicit), None) => absolute(cwd, explicit)?,
            (None, suite) if format == Format::Refs => local_record(&root, suite.copied())?,
            _ => return None,
        };
        if format != Format::Text && (flags.contains_key("--limit") || flags.contains_key("--offset")) {
            return None;
        }
        let limit = flags.get("--limit").copied().unwrap_or("10").parse().ok()?;
        let offset = flags.get("--offset").copied().unwrap_or("0").parse().ok()?;
        (limit > 0).then_some(Self { file, record, root, target, format, offset, limit, asked })
    }
}

fn absolute(root: &Path, value: &str) -> Option<PathBuf> {
    let mut held = PathBuf::new();
    for part in root.join(value).components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                held.pop();
            }
            _ => held.push(part.as_os_str()),
        }
    }
    held.is_absolute().then_some(held)
}

pub(crate) fn answer(request: Request<'_>) -> Option<(i32, String)> {
    let from = request.record.to_str()?;
    let mut record = FileFrame::open(&request.record).ok()??;
    let cases = record.frame(LAYOUT.coverage.part("index")).ok()?;
    // A case index nested in a coverage record: the record keeps the coverage rows beside it.
    let (mut cases, mut coverage) = if let Some(cases) = cases {
        if request.format != Format::Refs || !recorded_frame(&mut record, &request) {
            return None;
        }
        (cases, Some(record))
    } else {
        (record, None)
    };
    let nested = coverage.is_some();
    // A comment that leaves code out of the recording is evidence no renderer here speaks yet. A nested record may
    // still find the text of a file that is not on disk, so the caller reads that one.
    let leaves_out = match std::fs::read(request.root.join(&request.file)) {
        Ok(text) => crate::left_out::asks(&String::from_utf8_lossy(&text)),
        Err(_) => nested,
    };
    if leaves_out {
        return None;
    }
    if cases.version != LAYOUT.cases.format || !cases.columns.iter().any(|column| column.name == "blocks.calledSet") {
        return None;
    }
    if cases.columns.iter().any(|column| {
        crate::case_said::SECTIONS.contains(&column.name.as_str())
            || (request.format == Format::Json && column.name == LAYOUT.cases.times)
    }) {
        // Preserve the extra evidence until both renderers speak it.
        return None;
    }
    let journey = Journey::of(from, cases.whole().ok()?).ok()?;
    let Some(module) = journey.module_of(&request.file).ok()? else {
        // A test file is recorded by its cases: that refusal, like a nested record's, is the caller's to say.
        if nested || journey.test_file_names().ok()?.contains(&request.file.as_str()) {
            return None;
        }
        let count = journey.modules();
        let noun = if count == 1 { "file" } else { "files" };
        return Some((2, format!("`{}` is not in the index at `{from}`, which holds {count} {noun}, each named from the repository root. A file the run never loaded has no answer here, and that is a different statement from no test covering it.\n", request.file)));
    };
    let regions = journey.regions(module).ok()?;
    let kinds = regions.iter().map(|region| journey.text(region.kind)).collect::<Result<Vec<_>, _>>().ok()?;
    let cases = seen::Cases::of(&journey).ok()?;
    let mut view = cases.entered(&journey, &regions, &kinds);
    if cases.wants_reach(&view, request.target) {
        let tree = crate::published_index::runtime_tree(&request.root)?;
        let recorded = match coverage.as_mut() {
            Some(coverage) if view.has_loads(request.target) => {
                seen::Loaders::of(&crate::coverage_rows::CoverageRows::of_frame(coverage).ok()?, &request.file).ok()?
            }
            _ => seen::Loaders::default(),
        };
        cases.reached(&mut view, &tree, &request.file, recorded).ok()?;
    }
    let body = view.read(request.target).ok()??;
    let unheld = !request.root.join(&request.file).is_file();
    let output = match request.format {
        Format::Refs => render::refs(&request.file, &body, &view),
        Format::Json => render::json(&request.file, from, unheld, &body, &view)?,
        Format::Text => text::text(&request, unheld, &body, &view)?,
    };
    Some((0, output))
}

fn local_record(root: &Path, requested: Option<&str>) -> Option<PathBuf> {
    let index = crate::published_index::source_index(root)?;
    let layer = index.parent()?;
    let value = match std::fs::read(root.join("variance.config.json")) {
        Ok(bytes) => Some(serde_json::from_slice::<serde_json::Value>(&bytes).ok()?),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return None,
    };
    let suites = value.as_ref().and_then(|value| value.get("suites"));
    if let Some(suites) = suites {
        let suites = suites.as_object()?;
        let name = match requested {
            Some(name) => name,
            None if suites.len() == 1 => suites.keys().next()?,
            None => return None,
        };
        if !name.bytes().next()?.is_ascii_alphanumeric()
            || !name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        {
            return None;
        }
        let suite = suites.get(name)?;
        if !matches!(suite.get("kind")?.as_str()?, "unit" | "integration" | "e2e" | "visual" | "job")
            || !matches!(suite.get("carry").and_then(serde_json::Value::as_str), None | Some("actions-cache"))
        {
            return None;
        }
        Some(layer.join("suites").join(name).join("coverage.bin"))
    } else {
        requested.is_none().then(|| layer.join("coverage.bin"))
    }
}

fn recorded_frame(record: &mut FileFrame, request: &Request<'_>) -> bool {
    if !LAYOUT.coverage.readable(record.version) { return false }
    let texts = match crate::recorded_text::Texts::read(record, Some(&[request.file.as_str()])) {
        Err(_) => return false,
        // A case-only record has no probes or source digest to frame against.
        Ok(None) => return true,
        Ok(Some(texts)) => texts,
    };
    if !texts.follows() { return false }
    let Ok(text) = std::fs::read(request.root.join(&request.file)) else { return true };
    texts.holds(&request.file, &crate::digest::of_string(&String::from_utf8_lossy(&text))) != Some(false)
}
