use super::super::super::patch::changes;
use super::*;

fn patch(hunks: &str) -> String {
    format!("diff --git a/a.ts b/a.ts\nindex 1111111..2222222 100644\n--- a/a.ts\n+++ b/a.ts\n{hunks}")
}

fn told(record: &str, change: &str) -> Vec<(u32, u32)> {
    let (record, change) = (patch(record), patch(change));
    let (record, change) = (changes(&record).unwrap().remove(0), changes(&change).unwrap().remove(0));
    let at: Vec<_> = change.hunks.iter().map(|hunk| hunk.at).collect();
    in_record(Some(&record), &at, &change.ranges()).iter().map(place).collect()
}

#[test]
fn a_change_apart_from_the_mainlines_keeps_only_its_own_lines() {
    // Since the record line 2 and line 9 moved; the later change is line 9's.
    let both = "@@ -2 +2,2 @@\n-a\n+b\n+c\n@@ -9 +10 @@\n-d\n+e\n";
    assert_eq!(told(both, "@@ -10 +10 @@\n-d\n+e\n"), [(9, 9)]);
}

#[test]
fn a_line_both_changed_is_charged() {
    assert_eq!(told("@@ -2 +2 @@\n-a\n+c\n", "@@ -2 +2 @@\n-b\n+c\n"), [(2, 2)]);
}

#[test]
fn a_line_put_back_to_the_recorded_text_stands_where_it_was() {
    // The mainline's line 9 is all that is left of the change since the record.
    assert_eq!(told("@@ -9 +9 @@\n-d\n+e\n", "@@ -2,2 +2,2 @@\n-b\n-b\n+a\n+a\n"), [(2, 3)]);
}

#[test]
fn a_removal_since_the_mainline_opens_a_gap() {
    assert_eq!(told("@@ -9 +9 @@\n-d\n+e\n", "@@ -3 +2,0 @@\n-b\n"), [(2, 3)]);
    assert_eq!(told("@@ -9 +9 @@\n-d\n+e\n", "@@ -1 +0,0 @@\n-b\n"), [(1, 1)]);
}

#[test]
fn a_range_the_other_side_wrote_whole_is_left_to_it() {
    let range = |start, end| Range { start, end, text: None };
    assert_eq!(without(vec![range(1, 1), range(4, 6)], &[range(1, 2), range(5, 5)]), Some(vec![range(4, 6)]));
    assert_eq!(without(vec![range(1, 1)], &[range(1, 2)]), None);
    assert_eq!(without(Vec::new(), &[range(1, 2)]), Some(Vec::new()));
}
