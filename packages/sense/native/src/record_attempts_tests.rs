use super::*;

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
    String::from_utf8(decompress(bytes, LIMIT).unwrap()).unwrap()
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
