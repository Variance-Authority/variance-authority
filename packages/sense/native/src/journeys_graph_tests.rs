use std::path::Path;
use std::process::Command;

use super::*;

fn git(at: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .args(["-c", "user.email=test@example.test", "-c", "user.name=Test", "-c", "commit.gpgsign=false"])
        .args(args)
        .current_dir(at)
        .output()
        .unwrap();
    assert!(output.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&output.stderr));
    String::from_utf8(output.stdout).unwrap().trim().to_owned()
}

fn graph(files: &[(&str, &str)]) -> Graph {
    let mut graph = Graph {
        files: Vec::new(),
        ids: HashMap::new(),
        parsed: Vec::new(),
        specs: Vec::new(),
        targets: Vec::new(),
        calls_from: Vec::new(),
        fell_back: 0,
        unread: 0,
        first_unread: None,
    };
    for (file, text) in files {
        let id = graph.intern(file);
        graph.parsed[id as usize] = parse(file, text);
    }
    for id in 0..files.len() {
        let parsed = graph.parsed[id].as_ref().unwrap();
        let mut specs: Vec<String> = parsed.imports.values().map(|import| import.spec.clone()).collect();
        specs.extend(parsed.star.iter().cloned());
        specs.extend(parsed.exports.values().filter_map(|export| match export {
            Export::From { spec, .. } => Some(spec.clone()),
            Export::Local(_) => None,
        }));
        let map = specs
            .into_iter()
            .map(|spec| {
                let to = graph.ids.get(&format!("{}.ts", spec.trim_start_matches("./"))).copied();
                (spec, to)
            })
            .collect();
        graph.specs[id] = map;
    }
    graph
}

#[test]
fn an_import_is_followed_through_a_barrel_to_its_declaration() {
    let graph = graph(&[
        ("a.ts", "import { run } from './barrel';\nimport * as ns from './barrel';\nimport { value } from './c';\nrun();\nns.run();\nvalue();\nother.run();\nmissing();\n"),
        ("barrel.ts", "export * from './b';\n"),
        ("b.ts", "export function run() {}\n"),
        ("c.ts", "export const value = make();\n"),
    ]);
    let parsed = graph.parsed(0).unwrap();
    let targets: Vec<Target> = parsed.calls.iter().map(|call| graph.target_of(0, call.from, &call.callee, call.callback)).collect();
    assert!(matches!(targets[0], Target::Fn { file: 2, func: 0, how: How::Import }));
    assert!(matches!(targets[1], Target::Fn { file: 2, func: 0, how: How::Namespace }));
    assert!(matches!(&targets[2], Target::NotFunction { file: 3, local } if local == "value"));
    assert!(matches!(targets[3], Target::Member));
    assert!(matches!(targets[4], Target::Free));
}

#[test]
fn an_export_star_fan_out_routes_a_name_only_to_the_file_that_declares_it() {
    let graph = graph(&[
        ("a.ts", "import { second, nowhere } from './barrel';\nsecond();\nnowhere();\n"),
        ("barrel.ts", "export * from './b';\nexport * from './c';\n"),
        ("b.ts", "export function first() {}\n"),
        ("c.ts", "export function second() {}\n"),
    ]);
    let parsed = graph.parsed(0).unwrap();
    let targets: Vec<Target> = parsed.calls.iter().map(|call| graph.target_of(0, call.from, &call.callee, call.callback)).collect();
    assert!(matches!(targets[0], Target::Fn { file: 3, func: 0, how: How::Import }));
    assert!(!matches!(targets[1], Target::Fn { .. } | Target::NotFunction { .. }), "a name no star target declares reaches no file");
}

#[test]
fn a_name_two_stars_answer_and_a_default_behind_a_star_reach_no_declaration() {
    let graph = graph(&[
        ("a.ts", "import made, { twice, once } from './barrel';\ntwice();\nmade();\nonce();\n"),
        ("barrel.ts", "export * from './b';\nexport * from './c';\n"),
        ("b.ts", "export function twice() {}\nexport default function made() {}\n"),
        ("c.ts", "export function twice() {}\nexport function once() {}\n"),
    ]);
    let parsed = graph.parsed(0).unwrap();
    let targets: Vec<Target> = parsed.calls.iter().map(|call| graph.target_of(0, call.from, &call.callee, call.callback)).collect();
    assert!(matches!(targets[0], Target::External), "two stars that reach different declarations leave the name ambiguous: {:?}", targets[0]);
    assert!(matches!(targets[1], Target::External), "no star passes `default`: {:?}", targets[1]);
    assert!(matches!(targets[2], Target::Fn { file: 3, func: 1, how: How::Import }), "one star answers alone: {:?}", targets[2]);
}

#[test]
fn a_name_behind_a_star_to_no_file_of_the_checkout_reaches_no_declaration() {
    let graph = graph(&[
        ("a.ts", "import { run, own } from './barrel';\nrun();\nown();\n"),
        ("barrel.ts", "export * from 'package';\nexport * from './b';\nexport { own } from './b';\n"),
        ("b.ts", "export function run() {}\nexport function own() {}\n"),
    ]);
    let parsed = graph.parsed(0).unwrap();
    let targets: Vec<Target> = parsed.calls.iter().map(|call| graph.target_of(0, call.from, &call.callee, call.callback)).collect();
    assert!(matches!(targets[0], Target::External), "a star the checkout cannot read may export the name too: {:?}", targets[0]);
    assert!(matches!(targets[1], Target::Fn { file: 2, func: 1, how: How::Import }), "a named `export … from` decides before the stars: {:?}", targets[1]);
}

#[test]
fn a_local_name_resolves_to_the_declaration_whose_scope_holds_the_call() {
    let graph = graph(&[("a.ts", "function f() {}\nfunction g() {\n  function f() {}\n  f();\n}\nf();\n")]);
    let parsed = graph.parsed(0).unwrap();
    let inner = parsed.calls.iter().find(|call| call.from == Some(1)).unwrap();
    let outer = parsed.calls.iter().find(|call| call.from.is_none()).unwrap();
    assert!(matches!(graph.target_of(0, inner.from, &inner.callee, None), Target::Fn { func: 2, .. }));
    assert!(matches!(graph.target_of(0, outer.from, &outer.callee, None), Target::Fn { func: 0, .. }));
}

#[test]
fn a_file_moved_since_the_commit_is_read_under_the_path_the_commit_had() {
    let root = std::env::temp_dir().join(format!("sense-journeys-moved-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    let text: String = (1..=50).map(|line| format!("export function f{line}() {{}}\n")).collect();
    std::fs::write(root.join("a.ts"), &text).unwrap();
    std::fs::write(root.join("notes.md"), "one\n").unwrap();
    git(&root, &["init", "--quiet"]);
    git(&root, &["add", "-A"]);
    git(&root, &["commit", "--quiet", "-m", "a"]);
    let recorded = git(&root, &["rev-parse", "HEAD"]);
    git(&root, &["mv", "a.ts", "b.ts"]);
    std::fs::write(root.join("notes.md"), "two\n").unwrap();
    git(&root, &["commit", "--quiet", "-am", "b"]);

    let then = text_at(root.to_str().unwrap(), &recorded).unwrap();
    assert_eq!(then.get("a.ts"), Some(&Some(text)));
    assert_eq!(then.get("b.ts"), Some(&None));
    assert!(!then.contains_key("notes.md"), "only source files are read from the commit");

    let missing = text_at(root.to_str().unwrap(), "0123456789abcdef0123456789abcdef01234567").unwrap_err();
    assert_eq!(
        missing,
        "commit 0123456789ab is not in this checkout's object store. \
         Fetch it with `git fetch origin 0123456789abcdef0123456789abcdef01234567`, or check out every commit: \
         `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`"
    );
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn a_file_the_commit_does_not_hold_is_absent_though_it_is_on_disk_and_unchanged() {
    let root = std::env::temp_dir().join(format!("sense-journeys-untracked-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    std::fs::write(root.join("main.ts"), "import { help } from './helper';\nhelp();\n").unwrap();
    git(&root, &["init", "--quiet"]);
    git(&root, &["add", "-A"]);
    git(&root, &["commit", "--quiet", "-m", "a"]);
    let recorded = git(&root, &["rev-parse", "HEAD"]);
    // Written after the commit and never added: git's diff does not list it.
    std::fs::write(root.join("helper.ts"), "export function help() {}\n").unwrap();
    std::fs::create_dir_all(root.join("fresh")).unwrap();
    std::fs::write(root.join("fresh/deep.ts"), "export function deep() {}\n").unwrap();
    std::fs::write(root.join(".gitignore"), "built/\n").unwrap();
    std::fs::create_dir_all(root.join("built")).unwrap();
    std::fs::write(root.join("built/out.ts"), "export function out() {}\n").unwrap();

    let then = text_at(root.to_str().unwrap(), &recorded).unwrap();
    assert_eq!(then.get("helper.ts"), Some(&None), "a file the commit never held is not read from disk");
    assert_eq!(then.get("fresh/deep.ts"), Some(&None), "nor is one in a directory the commit never held");
    assert_eq!(then.get("built/out.ts"), Some(&None), "nor is one git ignores");
    assert_eq!(then.get("main.ts"), None, "a file the commit holds unchanged is read from disk");
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn a_pointer_git_lfs_hands_back_unsmudged_is_refused_rather_than_read() {
    if !Command::new("git").args(["lfs", "version"]).output().is_ok_and(|out| out.status.success()) {
        return;
    }
    let root = std::env::temp_dir().join(format!("sense-journeys-lfs-excluded-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    git(&root, &["init", "--quiet"]);
    git(&root, &["lfs", "install", "--local"]);
    git(&root, &["lfs", "track", "b.ts"]);
    std::fs::write(root.join("b.ts"), "export function b() {}\n").unwrap();
    git(&root, &["add", "-A"]);
    git(&root, &["commit", "--quiet", "-m", "b"]);
    let recorded = git(&root, &["rev-parse", "HEAD"]);
    std::fs::remove_dir_all(root.join(".git/lfs/objects")).unwrap();
    // With the path left out of what git-lfs fetches, `git lfs smudge` succeeds
    // and writes the pointer it was handed.
    git(&root, &["config", "lfs.fetchexclude", "b.ts"]);
    std::fs::write(root.join("b.ts"), "export function c() {}\n").unwrap();

    let refused = text_at(root.to_str().unwrap(), &recorded).unwrap_err();
    assert!(refused.contains(&format!("b.ts at {recorded} is a git-LFS pointer")), "the pointer is named, never read as source: {refused}");
    assert!(refused.contains("gave the pointer back"), "the refusal says git-lfs did not give the content: {refused}");
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn a_file_git_holds_as_an_lfs_pointer_is_read_as_its_content_or_not_at_all() {
    let root = std::env::temp_dir().join(format!("sense-journeys-lfs-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    // A pointer to an object no LFS store holds, committed as the blob itself:
    // what a repository whose `.gitattributes` sends `.ts` to LFS holds in git.
    let pointer = "version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 22\n";
    std::fs::write(root.join("a.ts"), pointer).unwrap();
    git(&root, &["init", "--quiet"]);
    git(&root, &["add", "-A"]);
    git(&root, &["commit", "--quiet", "-m", "a"]);
    let recorded = git(&root, &["rev-parse", "HEAD"]);
    std::fs::write(root.join("a.ts"), "export function a() {}\n").unwrap();

    let refused = text_at(root.to_str().unwrap(), &recorded).unwrap_err();
    assert!(refused.contains(&format!("a.ts at {recorded} is a git-LFS pointer")), "the pointer is named, never read as source: {refused}");
    assert!(
        refused.contains(&format!("Run `git lfs install --local`, and `git lfs fetch origin {recorded}`")),
        "the refusal says how to give git-lfs the content: {refused}"
    );

    // Where git-lfs is installed and holds the object, the text is its content.
    if Command::new("git").args(["lfs", "version"]).output().is_ok_and(|out| out.status.success()) {
        git(&root, &["lfs", "install", "--local"]);
        git(&root, &["lfs", "track", "b.ts"]);
        std::fs::write(root.join("b.ts"), "export function b() {}\n").unwrap();
        git(&root, &["add", "-A"]);
        git(&root, &["commit", "--quiet", "-m", "b"]);
        let tracked = git(&root, &["rev-parse", "HEAD"]);
        assert!(git(&root, &["cat-file", "-p", "HEAD:b.ts"]).starts_with("version https://git-lfs"));
        std::fs::write(root.join("b.ts"), "export function c() {}\n").unwrap();
        let then = text_at(root.to_str().unwrap(), &tracked).unwrap();
        assert_eq!(then.get("b.ts"), Some(&Some("export function b() {}\n".to_owned())));
    }
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn a_file_checked_out_as_an_lfs_pointer_fails_the_read_rather_than_parsing_as_empty() {
    let root = std::env::temp_dir().join(format!("sense-journeys-lfs-disk-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let root = std::fs::canonicalize(root).unwrap();
    // What a checkout made without git-lfs holds on disk: the pointer itself.
    let pointer = "version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 22\n";
    std::fs::write(root.join("a.ts"), pointer).unwrap();
    std::fs::write(root.join("b.ts"), "export function b() {}\n").unwrap();
    let root = root.to_str().unwrap();
    let left_out = crate::git_store::LeftOutLazily::new(std::path::Path::new(root));

    let refused = on_disk(&left_out, "a.ts").unwrap_err();
    assert!(refused.starts_with("a.ts is a git-LFS pointer, not its content"), "the pointer is named, never parsed: {refused}");
    assert!(refused.contains("`git lfs install --local` and `git lfs pull`"), "the refusal says how to give git-lfs the content: {refused}");
    assert_eq!(on_disk(&left_out, "b.ts"), Ok(OnDisk::Text("export function b() {}\n".to_owned())));
    assert_eq!(on_disk(&left_out, "gone.ts"), Ok(OnDisk::Absent), "a file the checkout does not hold is no text");
    std::fs::remove_dir_all(root).unwrap();
}

/// A clone of a five-file history made with `--filter=<filter>`, holding only
/// what its checkout needed, so the five texts at the first commit are on the
/// server alone. The server's `upload-pack` appends a line to `requests` for
/// every request it answers; with `refuse_first`, it refuses the first one made
/// after the clone.
#[cfg(unix)]
fn partial_clone(name: &str, filter: &str, refuse_first: bool) -> (std::path::PathBuf, String, std::path::PathBuf, String) {
    use std::os::unix::fs::PermissionsExt;
    let base = std::env::temp_dir().join(format!("sense-journeys-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&base);
    let (source, clone) = (base.join("source"), base.join("clone"));
    std::fs::create_dir_all(&source).unwrap();
    let base = std::fs::canonicalize(base).unwrap();
    let text = |at: usize, then: bool| format!("export const at{at} = {};\n", if then { at + 1 } else { (at + 1) * 10 });
    for at in 0..5 {
        std::fs::write(source.join(format!("f{at}.ts")), text(at, true)).unwrap();
    }
    git(&source, &["init", "--quiet"]);
    git(&source, &["config", "uploadpack.allowFilter", "true"]);
    git(&source, &["config", "uploadpack.allowAnySHA1InWant", "true"]);
    git(&source, &["add", "-A"]);
    git(&source, &["commit", "--quiet", "-m", "then"]);
    let then = git(&source, &["rev-parse", "HEAD"]);
    for at in 0..5 {
        std::fs::write(source.join(format!("f{at}.ts")), text(at, false)).unwrap();
    }
    git(&source, &["commit", "--quiet", "-am", "now"]);

    let requests = base.join("requests");
    let serve = base.join("serve");
    let refuse = if refuse_first { "[ \"$(wc -l < \"$log\")\" -eq 1 ] && exit 1\n" } else { "" };
    let script = format!("#!/bin/sh\nlog='{}'\necho request >> \"$log\"\n{refuse}exec git upload-pack \"$@\"\n", requests.display());
    std::fs::write(&serve, script).unwrap();
    std::fs::set_permissions(&serve, std::fs::Permissions::from_mode(0o755)).unwrap();
    let url = format!("file://{}", base.join("source").display());
    git(&base, &["clone", "--quiet", &format!("--filter={filter}"), &url, clone.to_str().unwrap()]);
    git(&clone, &["config", "remote.origin.uploadpack", serve.to_str().unwrap()]);
    std::fs::write(&requests, "").unwrap();
    let expected = (0..5).map(|at| text(at, true)).collect::<Vec<_>>().join("");
    (clone, then, requests, expected)
}

#[cfg(unix)]
fn read_in_order(texts: &Then) -> String {
    (0..5).map(|at| texts.get(&format!("f{at}.ts")).cloned().flatten().unwrap_or_default()).collect()
}

#[cfg(unix)]
#[test]
fn a_partial_clone_fetches_the_texts_at_the_commit_in_one_request() {
    let (clone, then, requests, expected) = partial_clone("prefetch", "blob:none", false);
    let texts = text_at(clone.to_str().unwrap(), &then).unwrap();
    assert_eq!(read_in_order(&texts), expected);
    assert_eq!(std::fs::read_to_string(&requests).unwrap().lines().count(), 1, "one request for five blobs");
    std::fs::remove_dir_all(clone.parent().unwrap()).unwrap();
}

#[cfg(unix)]
#[test]
fn a_refused_prefetch_still_reads_every_text_one_request_at_a_time() {
    let (clone, then, requests, expected) = partial_clone("refused", "blob:none", true);
    let texts = text_at(clone.to_str().unwrap(), &then).unwrap();
    assert_eq!(read_in_order(&texts), expected, "a failed prefetch is not a missing text");
    assert_eq!(std::fs::read_to_string(&requests).unwrap().lines().count(), 6, "the refused request, then one per blob");
    std::fs::remove_dir_all(clone.parent().unwrap()).unwrap();
}

#[cfg(unix)]
#[test]
fn a_treeless_clone_fetches_the_trees_and_then_the_texts_in_two_requests() {
    let (clone, then, requests, expected) = partial_clone("treeless", "tree:0", false);
    let texts = text_at(clone.to_str().unwrap(), &then).unwrap();
    assert_eq!(read_in_order(&texts), expected);
    assert_eq!(std::fs::read_to_string(&requests).unwrap().lines().count(), 2, "one request for the trees, one for the blobs");
    std::fs::remove_dir_all(clone.parent().unwrap()).unwrap();
}

/// A promisor remote that answers nothing: every request after the clone is
/// refused, so a text the clone lacks cannot be read at all.
#[cfg(unix)]
#[test]
fn a_text_no_remote_will_serve_fails_the_read_with_gits_own_reason() {
    let (clone, then, _, _) = partial_clone("unserved", "blob:none", false);
    let serve = clone.parent().unwrap().join("serve");
    std::fs::write(&serve, "#!/bin/sh\necho 'the server is gone' >&2\nexit 1\n").unwrap();
    let why = text_at(clone.to_str().unwrap(), &then).expect_err("a text git could not fetch is neither absent nor the working tree's");
    assert!(why.starts_with("git could not read the files changed since commit "), "{why}");
    assert!(why.contains("the server is gone"), "git's own reason is carried: {why}");
    std::fs::remove_dir_all(clone.parent().unwrap()).unwrap();
}
