//! Who imports an entry, how often, and where its opening lists it are counted
//! off its sites: its own package's reads are not an audience, a package that
//! imports twice is named once, and an opening that publishes nothing is
//! passed over on the way to an entry's package.

use std::collections::HashMap;

use super::Rows;

fn u32s(values: &[u32]) -> Vec<u8> {
    values.iter().flat_map(|value| value.to_le_bytes()).collect()
}

/// `@acme/zero` with an empty opening, then `@acme/lib` with one opening of
/// `alike`, `alone`, `below`, `broad` and `often`, stored in name order.
fn rows() -> Rows {
    let strings = ["@acme/app", "@acme/lib", "@acme/web", "@acme/zero"];
    let mut off = vec![0];
    let mut blob = Vec::new();
    for string in strings { blob.extend(string.as_bytes()); off.push(blob.len() as u32); }
    let (app, lib, web) = (0, 1, 2);
    let columns: HashMap<String, Vec<u8>> = [
        ("strings.blob", blob), ("strings.off", u32s(&off)),
        ("pkg.name", u32s(&[3, lib])), ("pkg.openOff", u32s(&[0, 1, 2])),
        ("open.entryOff", u32s(&[0, 0, 5])),
        ("pub.name", u32s(&[0, 1, 2, 3, 4])),
        ("pub.sitesOff", u32s(&[0, 1, 3, 4, 7, 9])),
        ("use.by", u32s(&[app, lib, lib, app, app, web, app, app, app])),
    ].into_iter().map(|(key, bytes)| (key.to_owned(), bytes)).collect();
    Rows { columns: columns.into_iter().collect(), ..Rows::default() }
}

#[test]
fn an_entry_is_used_by_the_other_packages_its_sites_name_each_once_and_as_often_as_it_has_sites() {
    let rows = rows();
    let held: Vec<_> = (0..5).map(|row| rows.used_by(row).unwrap()).collect();
    assert_eq!(held, [
        (vec!["@acme/app"], 1),
        (vec![], 2),
        (vec!["@acme/app"], 1),
        (vec!["@acme/app", "@acme/web"], 3),
        (vec!["@acme/app"], 2),
    ]);
}

#[cfg(feature = "standalone-cli")]
#[test]
fn an_opening_lists_its_entries_by_audience_then_imports_then_name() {
    assert_eq!(rows().entries_of(1), Some(vec![3, 4, 0, 2, 1]));
    assert_eq!(rows().entries_of(0), Some(vec![]));
}

#[test]
fn the_figures_a_reader_of_one_segment_takes_are_the_joins_each_entry_and_opening_answers() {
    assert_eq!(super::figures(&rows()), Some(super::Figures {
        used_by_off: vec![0, 1, 1, 2, 4, 5],
        used_by: vec![0, 0, 0, 2, 0],
        uses: vec![1, 2, 1, 3, 2],
        ranked: vec![3, 4, 0, 2, 1],
    }));
}
