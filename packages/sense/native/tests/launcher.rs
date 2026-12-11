//! What the `variance` launcher says when it cannot hand a command to Node.

// compass: variance-authority.report.agent-surface

#![cfg(feature = "standalone-cli")]

use std::fs;
use std::process::Command;

/// A command no native reader answers, so the launcher forwards it.
const FORWARDED: &str = "a-command-only-node-answers";

#[test]
fn a_missing_node_is_named_with_path() {
    let dir = tempfile::tempdir().unwrap();
    let launcher = dir.path().join("variance");
    fs::copy(env!("CARGO_BIN_EXE_variance"), &launcher).unwrap();
    fs::write(dir.path().join("bin.js"), "").unwrap();
    let out = Command::new(&launcher).arg(FORWARDED).env("PATH", dir.path().join("empty")).output().unwrap();
    let said = String::from_utf8_lossy(&out.stderr);
    assert_eq!(out.status.code(), Some(127), "{said}");
    assert!(said.contains("`node`") && said.contains("PATH"), "{said}");
}
