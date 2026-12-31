use super::*;

fn names(names: &[&str]) -> Held {
    Held::Names(names.iter().map(|name| (*name).to_owned()).collect())
}

fn passes(rows: &[(&str, &str)]) -> EdgeUse {
    let own = |(imported, exported): &(&str, &str)| ((*imported).to_owned(), (*exported).to_owned());
    EdgeUse { imports: None, reexports: Some(rows.iter().map(own).collect()) }
}

fn binds(bound: &[&str]) -> EdgeUse {
    EdgeUse { imports: Some(bound.iter().map(|name| (*name).to_owned()).collect()), reexports: None }
}

#[test]
fn an_importer_is_entered_whole_when_it_binds_a_moved_name() {
    assert_eq!(arrives(&names(&["a"]), "imports", || binds(&["b", "a"])), Some(Held::Whole));
    assert_eq!(arrives(&names(&["a"]), "imports", || binds(&["b"])), None);
}

#[test]
fn an_importer_nothing_is_read_for_is_entered_whole() {
    for kind in ["imports", "reexports"] {
        assert_eq!(arrives(&names(&["a"]), kind, EdgeUse::default), Some(Held::Whole));
    }
}

#[test]
fn a_republisher_passes_on_what_it_names() {
    let through = |rows: &[(&str, &str)]| arrives(&names(&["a", "default"]), "reexports", || passes(rows));
    assert_eq!(through(&[("*", "*")]), Some(names(&["a"])));
    assert_eq!(through(&[("*", "all")]), Some(names(&["all"])));
    assert_eq!(through(&[("a", "b"), ("c", "d")]), Some(names(&["b"])));
    assert_eq!(through(&[("c", "d")]), None);
    assert_eq!(through(&[]), None);
}

#[test]
fn a_file_with_nothing_moved_carries_nothing_by_an_import_and_itself_by_a_declared_read() {
    assert_eq!(arrives(&names(&[]), "imports", EdgeUse::default), None);
    assert_eq!(arrives(&names(&[]), "depends", EdgeUse::default), Some(Held::Whole));
}

#[test]
fn names_that_arrive_twice_are_not_news() {
    let mut held = None;
    assert!(grew(&mut held, names(&["a"])));
    assert!(!grew(&mut held, names(&["a"])));
    assert!(grew(&mut held, names(&["b"])));
    assert!(grew(&mut held, Held::Whole));
    assert!(!grew(&mut held, names(&["c"])));
}
