//! A file is spelled the same in every checkout of one repository where it lies inside the checkout, and keeps its
//! path where it is git's own or lies outside.

use std::path::Path;

use super::checkout_spelling;

#[test]
fn a_path_inside_the_checkout_is_spelled_relative_to_it_and_one_in_git_or_outside_keeps_its_path() {
    let root = Path::new("/work/checkout");

    assert_eq!(checkout_spelling(Path::new("/work/checkout/src/a.ts"), &[root]), "src/a.ts");
    assert_eq!(checkout_spelling(Path::new("/work/checkout/.git/config"), &[root]), "/work/checkout/.git/config");
    assert_eq!(checkout_spelling(Path::new("/work/checkout/.github/ci.yml"), &[root]), ".github/ci.yml", "only `.git` itself is git's");
    assert_eq!(checkout_spelling(Path::new("/home/me/.gitconfig"), &[root]), "/home/me/.gitconfig");
    assert_eq!(checkout_spelling(Path::new("/work/checkout"), &[root]), "", "the root itself is the empty path");
}

#[test]
fn the_first_root_a_path_lies_under_spells_it() {
    let (real, linked) = (Path::new("/private/work"), Path::new("/work"));

    assert_eq!(checkout_spelling(Path::new("/private/work/a.ts"), &[real, linked]), "a.ts");
    assert_eq!(checkout_spelling(Path::new("/work/b.ts"), &[real, linked]), "b.ts");
    assert_eq!(checkout_spelling(Path::new("/elsewhere/c.ts"), &[real, linked]), "/elsewhere/c.ts");
}
