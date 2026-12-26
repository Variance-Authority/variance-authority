use super::*;
use crate::source_query::tests::{open, tree_of};

fn walk(edges: &[(&str, &str, &str)], hand_on: impl Fn(&str) -> Moved) -> Vec<(String, Option<Moved>)> {
    let tree = RuntimeTree::new(open(&tree_of(&["a.ts", "b.ts", "c.ts", "d.ts"], edges, &[]), "/w"), &[]);
    let mut met = Vec::new();
    tree.carried("a.ts", vec![("x".into(), "x".into())], |file, moved| {
        met.push((file.to_owned(), moved.cloned()));
        hand_on(file)
    });
    met
}

fn names(met: &[(String, Option<Moved>)]) -> Vec<&str> {
    met.iter().map(|(file, _)| file.as_str()).collect()
}

#[test]
fn a_moved_name_goes_no_further_than_the_file_that_keeps_it() {
    let edges = [("b.ts", "a.ts", "imports"), ("c.ts", "b.ts", "imports")];
    assert_eq!(names(&walk(&edges, |_| Moved::new())), ["b.ts"]);
    let handed = walk(&edges, |file| if file == "b.ts" { vec![("y".into(), "x".into())] } else { Moved::new() });
    assert_eq!(names(&handed), ["b.ts", "c.ts"]);
    assert_eq!(handed[1].1, Some(vec![("y".into(), "x".into())]));
}

#[test]
fn a_cycle_asks_the_declaring_file_once_and_a_type_import_carries_nothing() {
    let edges = [("b.ts", "a.ts", "imports"), ("a.ts", "b.ts", "imports"), ("c.ts", "a.ts", "type")];
    assert_eq!(names(&walk(&edges, |_| vec![("x".into(), "x".into())])), ["b.ts", "a.ts"]);
}

#[test]
fn a_declared_reader_gets_the_whole_file() {
    assert_eq!(walk(&[("d.ts", "a.ts", "depends")], |_| Moved::new()), [("d.ts".to_owned(), None)]);
}
