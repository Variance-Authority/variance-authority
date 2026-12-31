//! The record rule against `builtFromBatch`'s branches.

use std::collections::HashSet;

use super::{built, Edge, Settling};
use crate::acquire::Outcome;
use crate::batch::Reached;
use crate::read::{Kind, Read, Request};

fn set(values: &[&str]) -> HashSet<String> {
    values.iter().map(|value| (*value).to_owned()).collect()
}

fn request(value: &str, kind: Kind) -> Request {
    Request { value: value.to_owned(), kind, bindings: Vec::new(), line: 1, republishes: false, guessed: false, item: false, binds: false, prefix: false, glob: false }
}

#[test]
fn an_unread_file_is_its_reason_alone() {
    let (builtins, code, directories) = (set(&[]), set(&[]), set(&[]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: true, directories: &directories };
    let read = Read { unknown: Some("a.ts could not be read: EMFILE".to_owned()), ..Read::default() };
    let held = built("a.ts", "git:x", &read, Outcome::Failed, &Reached::default(), &settling);
    assert_eq!(
        serde_json::to_string(&held.record).unwrap(),
        r#"{"file":"a.ts","unknown":"a.ts could not be read: EMFILE"}"#
    );
    assert!(held.witnesses.is_empty());
    assert!(held.targets.is_none());
}

#[test]
fn a_file_declined_by_its_bytes_names_the_bytes_it_declined() {
    let (builtins, code, directories) = (set(&[]), set(&[]), set(&[]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: true, directories: &directories };
    let read = Read { unknown: Some("too large".to_owned()), ..Read::default() };
    let held = built("a.ts", "git:x", &read, Outcome::Declined, &Reached::default(), &settling);
    assert_eq!(
        serde_json::to_string(&held.record).unwrap(),
        r#"{"file":"a.ts","digest":"git:x","unknown":"too large"}"#
    );
    assert!(held.witnesses.is_empty());
}

#[test]
fn a_read_file_settles_edges_packages_and_holes() {
    let (builtins, code, directories) = (set(&["fs"]), set(&[".ts"]), set(&["src"]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: true, directories: &directories };
    let read = Read {
        requests: vec![
            request("./b", Kind::Imports),
            request("./b", Kind::Type),
            request("./style.css", Kind::Imports),
            request("react/jsx-runtime", Kind::Imports),
            request("fs", Kind::Imports),
            request("./gone", Kind::Imports),
            request("data:x", Kind::Imports),
        ],
        ..Read::default()
    };
    let targets: Vec<String> =
        ["src/b.ts", "src/b.ts", "src/style.css", "", "", "", ""].iter().map(|value| (*value).to_owned()).collect();
    let held = built("src/a.ts", "git:x", &read, Outcome::Parsed, &Reached { first: targets, ..Reached::default() }, &settling);
    let record = &held.record;
    assert_eq!(record.digest.as_deref(), Some("git:x"));
    let edges = record.edges.as_ref().unwrap();
    assert_eq!(
        edges,
        &[
            Edge { to: "src/b.ts".into(), kind: "imports".into(), possible: false },
            Edge { to: "src/b.ts".into(), kind: "type".into(), possible: false },
            Edge { to: "src/style.css".into(), kind: "asset".into(), possible: false },
        ]
    );
    assert_eq!(record.packages.as_ref().unwrap(), &[Edge { to: "react".into(), kind: "imports".into(), possible: false }]);
    assert_eq!(record.unresolved.as_ref().unwrap(), &["./gone", "fs", "react/jsx-runtime"]);
    assert_eq!(
        record.unknown.as_deref(),
        Some("src/a.ts — 1 relative specifier(s) that resolve to nothing: ./gone")
    );
    assert_eq!(held.witnesses, ["src\0b", "src\0gone", "src\0package", "src\0style"]);
    assert_eq!(held.targets.as_ref().unwrap().len(), 7);
    assert_eq!(held.targets.as_ref().unwrap()[3], None);
}

/// A guess that lands is an edge, one that does not is silence,
/// and a language says by its own rule which miss is a hole.
#[test]
fn a_python_guess_that_misses_is_silent_and_a_dot_that_misses_is_a_hole() {
    let (builtins, code, directories) = (set(&[]), set(&[".py"]), set(&[]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: false, directories: &directories };
    let guessed = Request { guessed: true, ..request("pkg.answer.VERSION", Kind::Imports) };
    let read = Read {
        requests: vec![request("pkg", Kind::Imports), guessed, request(".gone", Kind::Imports), request("./also", Kind::Imports)],
        ..Read::default()
    };
    let first = ["src/pkg/__init__.py", "", "", ""].iter().map(|value| (*value).to_owned()).collect();
    let held = built("tests/a.py", "git:x", &read, Outcome::Parsed, &Reached { first, ..Reached::default() }, &settling);
    let record = &held.record;
    assert_eq!(record.edges.as_ref().unwrap(), &[Edge { to: "src/pkg/__init__.py".into(), kind: "imports".into(), possible: false }]);
    assert_eq!(record.unresolved.as_ref().unwrap(), &["./also", ".gone"]);
    assert_eq!(record.unknown.as_deref(), Some("tests/a.py — 2 relative specifier(s) that resolve to nothing: .gone, ./also"));
}

/// Every file a request reaches is an edge, the first its target.
#[test]
fn every_file_a_request_reaches_is_an_edge_and_the_first_is_its_target() {
    let (builtins, code, directories) = (set(&[]), set(&[".swift"]), set(&[]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: false, directories: &directories };
    let read = Read { requests: vec![request("Kit", Kind::Imports), request("Other", Kind::Imports)], ..Read::default() };
    let first = vec!["Sources/Kit/A.swift".to_owned(), "Sources/Other/C.swift".to_owned()];
    let more = vec![(0, "Sources/Kit/B.swift".to_owned())];
    let held = built("Sources/App/main.swift", "git:x", &read, Outcome::Parsed, &Reached { first, more, ..Reached::default() }, &settling);
    let to: Vec<&str> = held.record.edges.as_ref().unwrap().iter().map(|edge| edge.to.as_str()).collect();
    assert_eq!(to, ["Sources/Kit/A.swift", "Sources/Kit/B.swift", "Sources/Other/C.swift"]);
    assert_eq!(held.targets.as_ref().unwrap().len(), 2);
}

/// A pattern has no target, since it names no one file, and a file imported by
/// name too is imported, not merely possible.
#[test]
fn a_glob_gives_possible_edges_and_no_target() {
    let (builtins, code, directories) = (set(&[]), set(&[".ts"]), set(&[]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: false, directories: &directories };
    let glob = Request { glob: true, ..request("./parts/*.ts", Kind::Imports) };
    let read = Read { requests: vec![glob, request("./parts/b", Kind::Imports)], ..Read::default() };
    let first = vec!["src/parts/a.ts".to_owned(), "src/parts/b.ts".to_owned()];
    let more = vec![(0, "src/parts/b.ts".to_owned())];
    let held = built("src/registry.ts", "git:x", &read, Outcome::Parsed, &Reached { first, more, ..Reached::default() }, &settling);
    let edge = |to: &str, possible| Edge { to: to.into(), kind: "imports".into(), possible };
    assert_eq!(held.record.edges.unwrap(), [edge("src/parts/a.ts", true), edge("src/parts/b.ts", false)]);
    assert_eq!(held.targets.unwrap(), [None, Some("src/parts/b.ts".to_owned())]);
}

/// A component's request follows the rules of the block that wrote it, in the
/// names it watches and in the package it is recorded as asking for.
#[test]
fn a_components_script_asks_as_a_module_and_its_style_as_a_stylesheet() {
    let (builtins, code, directories) = (set(&[]), set(&[".ts"]), set(&["src/kit", "src/look"]));
    let settling = Settling { builtins: &builtins, code: &code, remembering: true, directories: &directories };
    let script = [("./price", "src/price.ts"), ("./kit", "src/kit/index.ts"), ("~@acme/kit/a", "")];
    let style = [("./theme", "src/_theme.scss"), ("./look", "src/look/_index.scss"), ("~@acme/look/a", "")];
    let held = |file: &str, asked: &[(&str, &str)], kind: Kind| {
        let read = Read { requests: asked.iter().map(|(value, _)| request(value, kind)).collect(), ..Read::default() };
        let first = asked.iter().map(|(_, target)| (*target).to_owned()).collect();
        built(file, "git:x", &read, Outcome::Parsed, &Reached { first, ..Reached::default() }, &settling)
    };
    let (module, sheet) = (held("src/a.ts", &script, Kind::Imports), held("src/a.scss", &style, Kind::Asset));

    let requests = [(&script, Kind::Imports), (&style, Kind::Asset)];
    let read = Read {
        requests: requests.iter().flat_map(|(asked, kind)| asked.iter().map(|(value, _)| request(value, *kind))).collect(),
        ..Read::default()
    };
    let first = requests.iter().flat_map(|(asked, _)| asked.iter().map(|(_, target)| (*target).to_owned())).collect();
    let component = built("src/a.vue", "git:x", &read, Outcome::Parsed, &Reached { first, ..Reached::default() }, &settling);

    let mut both = [module.witnesses, sheet.witnesses].concat();
    both.sort_unstable();
    both.dedup();
    assert_eq!(component.witnesses, both);
    assert!(!component.witnesses.contains(&"src\0_price".to_owned()), "{:?}", component.witnesses);
    assert!(!component.witnesses.contains(&"src/kit\0_index".to_owned()), "{:?}", component.witnesses);
    assert_eq!(
        component.record.packages.unwrap(),
        [
            Edge { to: "@acme/look".into(), kind: "asset".into(), possible: false },
            Edge { to: "~@acme".into(), kind: "imports".into(), possible: false },
        ]
    );
}
