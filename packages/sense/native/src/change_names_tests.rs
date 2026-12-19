use super::raw_changes;
use crate::git::parse_oid;

const BASE: &str = "1111111111111111111111111111111111111111";
const NONE: &str = "0000000000000000000000000000000000000000";
const STAGED: &str = "2222222222222222222222222222222222222222";

fn raw(records: &[(String, &str)]) -> Vec<u8> {
    records.iter().flat_map(|(record, file)| format!("{record}\0{file}\0").into_bytes()).collect()
}

#[test]
fn a_file_git_did_not_hash_is_held_with_its_base_blob_to_hash_and_any_other_record_is_a_change() {
    let listed = raw(&[
        (format!(":100644 100644 {BASE} {NONE} M"), "src/touched.ts"),
        (format!(":100644 100644 {BASE} {STAGED} M"), "src/staged.ts"),
        (format!(":100644 000000 {BASE} {NONE} D"), "src/gone.ts"),
        (format!(":000000 100644 {NONE} {NONE} A"), "src/added.ts"),
        (format!(":100644 100755 {BASE} {NONE} M"), "src/mode.ts"),
        (format!(":120000 120000 {BASE} {NONE} M"), "src/link"),
    ]);

    let (changed, unhashed) = raw_changes(&listed);

    assert_eq!(changed, ["src/staged.ts", "src/gone.ts", "src/added.ts", "src/mode.ts", "src/link"]);
    assert_eq!(unhashed, [("src/touched.ts".to_owned(), parse_oid(BASE.as_bytes()).unwrap())]);
}

#[test]
fn a_name_with_a_line_break_stays_a_change_for_hash_object_cannot_take_it() {
    let listed = raw(&[(format!(":100644 100644 {BASE} {NONE} M"), "src/two\nlines.ts")]);

    assert_eq!(raw_changes(&listed), (vec!["src/two\nlines.ts".to_owned()], Vec::new()));
}

#[test]
fn a_name_opening_with_a_quote_stays_a_change_for_hash_object_would_unquote_it() {
    let listed = raw(&[(format!(":100644 100644 {BASE} {NONE} M"), "\"q.ts")]);

    assert_eq!(raw_changes(&listed), (vec!["\"q.ts".to_owned()], Vec::new()));
}
