use super::*;
use crate::git_fixture::{git, repository};

const WORKSPACE: &[(&str, &[u8])] = &[
    ("package.json", br#"{"name":"root","private":true,"workspaces":["packages/*","tools/{x,y}"]}"#),
    ("packages/a/package.json", br#"{"name":"a"}"#),
    ("packages/b/package.json", br#"{"name":"b"}"#),
    ("packages/b/src/index.ts", b"export const b = 1;\n"),
    ("packages/c/deep/package.json", br#"{"name":"deep"}"#),
    ("tools/x/package.json", br#"{"name":"x"}"#),
    ("tools/y/package.json", br#"{"name":"y"}"#),
];

fn named(root: &Path) -> Vec<String> {
    let members = members(&Tracked::new(root)).unwrap();
    members.manifests.iter().map(|(_, manifest)| manifest["name"].as_str().unwrap().to_owned()).collect()
}

#[test]
fn a_member_list_reads_each_brace_alternative_in_order() {
    assert_eq!(braces("a/{b,c{d,e}}/f"), ["a/b/f", "a/cd/f", "a/ce/f"]);
    assert_eq!(braces("a/{b}/f"), ["a/{b}/f"]);
}

#[test]
fn a_sparse_checkout_lists_and_reads_the_members_it_leaves_out_as_a_full_checkout_does() {
    let root = repository("members-sparse", WORKSPACE);
    let full = named(&root);
    assert_eq!(full, ["root", "a", "b", "x", "y"]);
    git(&root, &["sparse-checkout", "set", "--cone", "packages/a"]);
    assert!(!root.join("packages/b/package.json").exists(), "the cone leaves packages/b out");
    assert_eq!(named(&root), full);
    git(&root, &["sparse-checkout", "set", "--cone", "--sparse-index", "packages/a"]);
    assert_eq!(named(&root), full);
}

#[test]
fn a_member_list_that_is_not_one_of_globs_is_refused_naming_the_file() {
    let root = repository("members-refused", &[("package.json", br#"{"workspaces":["a",7]}"#)]);
    let why = members(&Tracked::new(&root)).err().unwrap();
    assert!(why.contains("package.json lists 7 in `workspaces`, which is a number"), "{why}");
}

/// A full checkout follows a member directory that is a link, and a sparse
/// checkout that leaves the link out follows its blob's target the same way:
/// within the checkout, once per directory, and a link that loops, dangles or
/// climbs out of the checkout is no member, whether the target is on disk or
/// left out too. A link the cone keeps whose target it leaves out is followed
/// as well: the member is the target's, not the link's spelling.
#[cfg(unix)]
#[test]
fn a_sparse_checkout_follows_a_left_out_member_link_as_a_full_checkout_does() {
    let root = repository(
        "members-sparse-link",
        &[
            ("package.json", br#"{"name":"root","private":true,"workspaces":["packages/*"]}"#),
            ("actual/a/package.json", br#"{"name":"a"}"#),
            ("packages/b/package.json", br#"{"name":"b"}"#),
            ("tools/t/package.json", br#"{"name":"t"}"#),
        ],
    );
    for (link, target) in [("a", "../actual/a"), ("chain", "a"), ("loop", "loop"), ("gone", "../nothing"), ("out", "../../outside")] {
        std::os::unix::fs::symlink(target, root.join("packages").join(link)).unwrap();
    }
    crate::git_fixture::commit(&root);
    let full = named(&root);
    assert_eq!(full, ["root", "a", "b"]);
    for (cone, left_out) in [("actual", "packages/a"), ("tools", "packages/a"), ("packages", "actual/a")] {
        git(&root, &["sparse-checkout", "set", "--cone", cone]);
        assert!(std::fs::symlink_metadata(root.join(left_out)).is_err(), "the cone leaves {left_out} out");
        assert_eq!(named(&root), full, "cone {cone}");
        git(&root, &["sparse-checkout", "set", "--cone", "--sparse-index", cone]);
        assert_eq!(named(&root), full, "cone {cone}, sparse index");
        git(&root, &["sparse-checkout", "disable"]);
    }
}

/// An observed checkout notes what it read and listed, for the publish to ask
/// again; a look answered from what a sparse checkout leaves out is unknown.
#[test]
fn an_observed_checkout_notes_its_looks_and_a_left_out_answer_is_unknown() {
    let root = repository("members-observed", WORKSPACE);
    let looked = |checkout: &Tracked| {
        members(checkout).unwrap();
        let seen = checkout.take_observed();
        let at = |path: &str, look: &str| {
            seen.iter().find(|seen| seen.path == root.join(path).to_string_lossy() && seen.look == look).map(|seen| seen.answer.clone())
        };
        (at("packages/a/package.json", "read"), at("packages", "names"), at("packages/b/package.json", "unknown"))
    };
    let (read, names, unknown) = looked(&Tracked::observed(&root));
    assert_eq!(read.flatten().as_deref(), Some(r#"{"name":"a"}"#));
    let names = names.flatten().unwrap();
    let mut listed: Vec<&str> = names.split('\0').collect();
    listed.sort_unstable();
    assert_eq!(listed, ["a", "b", "c"]);
    assert!(unknown.is_none());
    assert!(Tracked::new(&root).take_observed().is_empty(), "a checkout not observed notes nothing");
    git(&root, &["sparse-checkout", "set", "--cone", "packages/a"]);
    let (_, _, unknown) = looked(&Tracked::observed(&root));
    assert!(unknown.is_some(), "a member read from git's blob cannot be asked of the disk again");
}
