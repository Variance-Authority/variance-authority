use super::*;

fn region(name: &str, path: &str) -> Region {
    Region { kind: Rc::from("function"), name: Rc::from(name), path: Rc::from(path), lines: None }
}

#[test]
fn two_declarations_of_one_name_are_numbered_and_their_regions_with_them() {
    let regions = [region("", "module"), region("total", "entry"), region("total", "if#0/then"), region("total", "entry"), region("total", "if#0/then"), region("total/inner", "entry")];
    let at: Vec<String> = coordinates_of("a.js", &regions).iter().map(|at| at.to_string()).collect();
    assert_eq!(at, ["a.js#module", "a.js#total/entry", "a.js#total/if#0/then", "a.js#total~2/entry", "a.js#total~2/if#0/then", "a.js#total~2/inner/entry"]);
    assert_eq!(drawers_of(&regions), [0, 1, 1, 3, 3, 5]);
}

#[test]
fn a_region_whose_declaration_comes_later_is_drawn_by_its_own_first_region() {
    let regions = [region("late", "if#0/then"), region("late", "if#0/else"), region("late", "entry")];
    assert_eq!(drawers_of(&regions), [0, 0, 2]);
}

#[test]
fn a_path_is_shown_from_the_root_where_it_is_absolute() {
    assert_eq!(in_checkout("/r", "/r/a/b.js"), "a/b.js");
    assert_eq!(in_checkout("/r/x", "/r/a.js"), "../a.js");
    assert_eq!(in_checkout("/r", "a.js"), "a.js");
    assert_eq!(in_checkout("/r", "/r"), "");
}

#[test]
fn strings_sort_by_code_unit() {
    let mut words = vec!["\u{1F600}", "\u{FF61}", "b", "B"];
    words.sort_by(|one, two| crate::order::code_unit(one, two));
    assert_eq!(words, ["B", "b", "\u{1F600}", "\u{FF61}"]);
}
