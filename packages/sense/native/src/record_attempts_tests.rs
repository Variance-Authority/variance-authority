use super::*;
use crate::record_parts::Ran;

/// The shards' sections folded as `record_combine` folds them: each read against its own ids, `rows[name]`.
fn fold_attempts(shards: &[(&str, &[u8], &HashMap<String, String>)], rows: &HashMap<String, Vec<String>>, cases: Option<&[String]>, ran: &HashMap<String, Ran>) -> Result<Vec<u8>, String> {
    let unran = HashSet::new();
    let runs: Vec<Run> = shards
        .iter()
        .map(|(name, bytes, renames)| Run {
            name,
            held: Held::Section { bytes, ids: rows.get(*name).map(Vec::as_slice) },
            ran: ran.get(*name).map_or(&unran, |own| &own.cases).iter().map(String::as_str).collect(),
            renames: Some(renames),
        })
        .collect();
    match lay(Base::Carried, &runs, cases.unwrap_or_default(), Unreadable::Refused)? {
        Lay::Kept(bytes) => Ok(bytes),
        Lay::NotKept => Err("not kept".to_owned()),
        Lay::Past(why) => Err(why),
    }
}

/// `runs`, each a section over its own index and the cases it ran, laid over `prior` beside `index`; `None` when not kept.
fn lay_attempts(prior: Option<(&[u8], &[u8])>, runs: &[(Option<&[u8]>, &[u8], &[String])], index: &[u8]) -> Option<Vec<u8>> {
    let own: Vec<Vec<String>> = runs.iter().map(|(_, index, _)| cases_of(index).unwrap()).collect();
    let runs: Vec<Run> = runs
        .iter()
        .zip(&own)
        .map(|((section, _, ran), ids)| Run {
            name: "run",
            held: section.map_or(Held::None, |bytes| Held::Section { bytes, ids: Some(ids) }),
            ran: ran.iter().map(String::as_str).collect(),
            renames: None,
        })
        .collect();
    match lay(Base::Record(prior), &runs, &cases_of(index).unwrap(), Unreadable::NotKept).unwrap() {
        Lay::Kept(bytes) => Some(bytes),
        Lay::NotKept => None,
        Lay::Past(why) => panic!("{why}"),
    }
}

fn none() -> HashMap<String, String> {
    HashMap::new()
}

fn ids(names: &[&str]) -> Vec<String> {
    names.iter().map(|name| (*name).to_owned()).collect()
}

fn ran(shards: &[(&str, &[&str])]) -> HashMap<String, Ran> {
    shards.iter().map(|(name, ids)| ((*name).to_owned(), Ran { cases: ids.iter().map(|id| (*id).to_owned()).collect(), files: HashSet::new() })).collect()
}

/// A section as `attempts-record.ts` writes it, from its JSON text.
fn section(text: &str) -> Vec<u8> {
    compress(format!("{text}\n").as_bytes(), LAYOUT.levels.text).unwrap()
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8(decompress(bytes, bound(64)).unwrap()).unwrap()
}

#[test]
fn folds_attempts_from_the_shard_that_ran_each_case_in_any_order_at_each_case_row_of_the_folded_index() {
    // `one` ran `a` and retried it; `two` ran `b` once and carries its seed's rows of `a`, of `b` and of `c`, which nobody ran.
    let one = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed","duration":3,"message":"no","frame":"t.ts:4"},{"attempt":2,"ended":"passed","duration":1}]]}"#);
    let two = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed"}],[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"passed"}],[{"attempt":2,"ended":"passed"}]]}"#);
    let rows = HashMap::from([("one".to_owned(), ids(&["a"])), ("two".to_owned(), ids(&["a", "b", "c"]))]);
    let folded = ids(&["c", "x", "a", "b 2"]);
    let renamed = HashMap::from([("b".to_owned(), "b 2".to_owned())]);
    let who = ran(&[("one", &["a"]), ("two", &["b 2"])]);
    let forward = fold_attempts(&[("one", &one, &none()), ("two", &two, &renamed)], &rows, Some(&folded), &who).unwrap();
    let backward = fold_attempts(&[("two", &two, &renamed), ("one", &one, &none())], &rows, Some(&folded), &who).unwrap();
    assert_eq!(forward, backward);
    assert_eq!(
        text(&forward),
        "{\"version\":2,\"cases\":[[{\"attempt\":2,\"ended\":\"passed\"}],null,[{\"attempt\":1,\"ended\":\"failed\",\"duration\":3,\"message\":\"no\",\"frame\":\"t.ts:4\"},{\"attempt\":2,\"ended\":\"passed\",\"duration\":1}],[{\"attempt\":1,\"ended\":\"failed\"},{\"attempt\":2,\"ended\":\"passed\"}]]}\n"
    );
}

#[test]
fn a_shard_that_ran_a_case_once_retires_the_attempts_another_carried() {
    let carried = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"passed"}]]}"#);
    let ran_once = section(r#"{"version":2,"cases":[null]}"#);
    let rows = HashMap::from([("one".to_owned(), ids(&["a"])), ("two".to_owned(), ids(&["a"]))]);
    let who = ran(&[("one", &[]), ("two", &["a"])]);
    let folded = fold_attempts(&[("one", &carried, &none()), ("two", &ran_once, &none())], &rows, Some(&ids(&["a"])), &who).unwrap();
    assert_eq!(text(&folded), "{\"version\":2,\"cases\":[null]}\n");
}

#[test]
fn refuses_an_attempt_of_a_case_the_index_does_not_record_a_section_laid_over_another_index_and_one_it_does_not_read() {
    let gone = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed"}]]}"#);
    let rows = HashMap::from([("one".to_owned(), ids(&["gone"]))]);
    let message = fold_attempts(&[("one", &gone, &none())], &rows, Some(&ids(&["a"])), &HashMap::new()).err().unwrap();
    assert!(message.contains("one: its attempts section holds an attempt of `gone`, a case the combined index does not record"), "{message}");
    assert!(fold_attempts(&[("one", &gone, &none())], &rows, None, &HashMap::new()).is_err());
    let other = HashMap::from([("one".to_owned(), ids(&["a", "b"]))]);
    let message = fold_attempts(&[("one", &gone, &none())], &other, Some(&ids(&["a", "b"])), &HashMap::new()).err().unwrap();
    assert!(message.contains("one: its attempts section was laid over another case index"), "{message}");
    let unindexed = fold_attempts(&[("one", &gone, &none())], &HashMap::new(), Some(&ids(&["a"])), &HashMap::new()).err().unwrap();
    assert!(unindexed.contains("has no case index to read it against"), "{unindexed}");
    let held = HashMap::from([("one".to_owned(), ids(&["a"]))]);
    let unread = [
        section(r#"{"version":3,"cases":[null]}"#),
        section(r#"{"version":2,"cases":[[{"attempt":0,"ended":"passed"}]]}"#),
        section(r#"{"version":2,"cases":[[{"attempt":1}]]}"#),
        section(r#"{"version":1,"attempts":[]}"#),
        br#"{"version":1,"attempts":[]}"#.to_vec(),
    ];
    for bytes in unread {
        assert!(fold_attempts(&[("one", &bytes, &none())], &held, Some(&ids(&["a"])), &HashMap::new()).is_err(), "{bytes:?}");
    }
}

/// A case index naming only `cases`, in row order.
fn index(cases: &[&str]) -> Vec<u8> {
    use crate::journey_columns::Column;
    let (mut blob, mut offsets) = (Vec::new(), vec![0]);
    for case in cases {
        blob.extend_from_slice(case.as_bytes());
        offsets.push(blob.len() as u32);
    }
    let ids = (0..cases.len() as u32).collect();
    journey_columns::encode(
        vec![Column::Blob("strings.blob", blob, offsets.clone()), Column::Words("strings.off", offsets), Column::Words("tests.id", ids)],
        LAYOUT.cases.format,
    )
    .unwrap()
}

#[test]
fn reads_a_section_only_against_an_index_of_its_length_and_its_layout_as_kept() {
    let two = section(r#"{"version":2,"cases":[null,[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"passed"}]]}"#);
    assert_eq!(cases_of(&index(&["a", "b"])).unwrap(), ids(&["a", "b"]));
    assert!(kept(&two, Some(&index(&["a", "b"]))).is_some());
    assert!(kept(&two, Some(&index(&["a"]))).is_none());
    assert!(kept(&two, None).is_none());
    assert!(kept(&section(r#"{"version":1,"attempts":[]}"#), Some(&index(&["a", "b"]))).is_none());
    assert!(kept(b"not a section", Some(&index(&["a", "b"]))).is_none());
}

#[test]
fn keeps_an_attempts_assertion_count_where_one_was_laid_and_leaves_it_absent_in_a_section_laid_before_counts() {
    let rows = read_section(&section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"passed","assertions":0},{"attempt":2,"ended":"passed"}]]}"#), 1).unwrap();
    let counts: Vec<Option<u64>> = rows.iter().flatten().flatten().map(|row| row.assertions).collect();
    assert_eq!(counts, vec![Some(0), None]);
    assert_eq!(text(&encode(&rows).unwrap().unwrap()), "{\"version\":2,\"cases\":[[{\"attempt\":1,\"ended\":\"passed\",\"assertions\":0},{\"attempt\":2,\"ended\":\"passed\"}]]}\n");
}

#[test]
fn refuses_a_section_that_decodes_past_the_layout_bound_for_its_cases() {
    let message = "x".repeat(bound(1));
    let long = section(&format!(r#"{{"version":2,"cases":[[{{"attempt":1,"ended":"failed","message":"{message}"}}]]}}"#));
    assert_eq!(read_section(&long, 1).err(), Some("is not one this build reads"));
}

#[test]
fn lays_a_run_over_the_record_keeping_the_cases_it_did_not_run_and_dropping_those_the_index_no_longer_holds() {
    let prior = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"failed"},{"attempt":2,"ended":"passed"}],[{"attempt":1,"ended":"failed"}],[{"attempt":1,"ended":"failed"}]]}"#);
    let prior_index = index(&["a", "b", "gone"]);
    let fresh = section(r#"{"version":2,"cases":[null,[{"attempt":2,"ended":"passed"},{"attempt":1,"ended":"failed"}]]}"#);
    let fresh_index = index(&["b", "c"]);
    let ran = ids(&["b", "c"]);
    let laid = lay_attempts(Some((&prior, &prior_index)), &[(Some(&fresh), &fresh_index, &ran)], &index(&["a", "b", "c"])).unwrap();
    assert_eq!(
        text(&laid),
        "{\"version\":2,\"cases\":[[{\"attempt\":1,\"ended\":\"failed\"},{\"attempt\":2,\"ended\":\"passed\"}],null,[{\"attempt\":1,\"ended\":\"failed\"},{\"attempt\":2,\"ended\":\"passed\"}]]}\n"
    );
}

#[test]
fn lays_nothing_when_a_run_kept_no_attempts_or_the_record_it_leans_on_did_not() {
    let ran = ids(&["a"]);
    let one = index(&["a"]);
    let none = section(r#"{"version":2,"cases":[null]}"#);
    assert!(lay_attempts(None, &[(None, &one, &ran)], &one).is_none());
    assert!(lay_attempts(None, &[(Some(&none), &one, &ran)], &index(&["a", "b"])).is_none());
    let unread = section(r#"{"version":1,"attempts":[]}"#);
    assert!(lay_attempts(Some((&unread, &one)), &[], &one).is_none());
    assert!(lay_attempts(None, &[(Some(&unread), &one, &ran)], &one).is_none());
    assert_eq!(text(&lay_attempts(None, &[(Some(&none), &one, &ran)], &one).unwrap()), "{\"version\":2,\"cases\":[null]}\n");
    assert_eq!(text(&lay_attempts(Some((&none, &one)), &[(None, &one, &[])], &one).unwrap()), "{\"version\":2,\"cases\":[null]}\n");
}

#[test]
fn lays_a_runs_named_rows_over_the_index_and_none_past_what_the_record_keeps() {
    let row = |attempt: u64, message: &str| Laid { attempt, ended: "failed".to_owned(), duration: None, message: Some(message.to_owned()), frame: None, error: None, assertions: None };
    let ran = ids(&["a", "b"]);
    let run = |rows: Vec<Laid>| Run { name: "run", held: Held::Named(vec![("a".to_owned(), rows)]), ran: ran.iter().map(String::as_str).collect(), renames: None };
    let Lay::Kept(bytes) = lay(Base::Record(None), &[run(vec![row(2, "no"), row(1, "no")])], &ran, Unreadable::NotKept).unwrap() else { panic!("not kept") };
    assert_eq!(text(&bytes), "{\"version\":2,\"cases\":[[{\"attempt\":1,\"ended\":\"failed\",\"message\":\"no\"},{\"attempt\":2,\"ended\":\"failed\",\"message\":\"no\"}],null]}\n");
    let long = "x".repeat(bound(2));
    let Lay::Past(why) = lay(Base::Record(None), &[run(vec![row(1, &long)])], &ran, Unreadable::NotKept).unwrap() else { panic!("laid") };
    assert!(why.contains("past what the record keeps"), "{why}");
}

#[test]
fn refuses_a_runs_named_row_of_a_case_the_index_does_not_record() {
    let ran = ids(&["a"]);
    let gone = Laid { attempt: 1, ended: "failed".to_owned(), duration: None, message: None, frame: None, error: None, assertions: None };
    let run = Run { name: "run", held: Held::Named(vec![("gone".to_owned(), vec![gone])]), ran: ran.iter().map(String::as_str).collect(), renames: None };
    let message = lay(Base::Record(None), &[run], &ran, Unreadable::NotKept).err().unwrap();
    assert_eq!(message, "an attempt names a case the run did not record: gone");
}

#[test]
fn keeps_one_runs_whole_sequence_of_a_case_two_runs_ran_the_one_whose_text_sorts_first_whichever_came_first() {
    let one = section(r#"{"version":2,"cases":[[{"attempt":1,"ended":"passed"}]]}"#);
    let two = section(r#"{"version":2,"cases":[[{"attempt":2,"ended":"failed"},{"attempt":1,"ended":"timedOut"}]]}"#);
    let a = index(&["a"]);
    let ran = ids(&["a"]);
    let forward = lay_attempts(None, &[(Some(&one), &a, &ran), (Some(&two), &a, &ran)], &a).unwrap();
    let backward = lay_attempts(None, &[(Some(&two), &a, &ran), (Some(&one), &a, &ran)], &a).unwrap();
    assert_eq!(text(&forward), "{\"version\":2,\"cases\":[[{\"attempt\":1,\"ended\":\"passed\"}]]}\n");
    assert_eq!(forward, backward);
}
