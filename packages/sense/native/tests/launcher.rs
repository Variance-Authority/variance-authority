//! What the `variance` launcher says when it cannot hand a command to Node.

// compass: variance-authority.report.agent-surface

#![cfg(feature = "standalone-cli")]

use std::fs;
use std::process::{Command, Output};

/// A command no native reader answers, so the launcher forwards it.
const FORWARDED: &str = "a-command-only-node-answers";

/// The launcher copied beside nothing, or beside a `bin.js`, with a `PATH` that has no `node`.
fn run(with_companion: bool) -> (Output, std::path::PathBuf) {
    let dir = tempfile::tempdir().unwrap().keep().canonicalize().unwrap();
    let launcher = dir.join("variance");
    fs::copy(env!("CARGO_BIN_EXE_variance"), &launcher).unwrap();
    if with_companion {
        fs::write(dir.join("bin.js"), "").unwrap();
    }
    let out = Command::new(&launcher).arg(FORWARDED).env("PATH", dir.join("empty")).output().unwrap();
    (out, dir)
}

#[test]
fn a_missing_node_is_named_with_the_path_it_was_looked_for_on() {
    let (out, _dir) = run(true);
    let said = String::from_utf8_lossy(&out.stderr);
    assert_eq!(out.status.code(), Some(127), "{said}");
    assert!(said.contains("`node`") && said.contains("PATH"), "{said}");
}

#[test]
fn a_missing_companion_is_named_by_its_path() {
    let (out, dir) = run(false);
    let said = String::from_utf8_lossy(&out.stderr);
    assert_eq!(out.status.code(), Some(127), "{said}");
    assert!(said.contains(dir.join("bin.js").to_str().unwrap()), "{said}");
}
