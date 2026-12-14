use super::*;
use crate::crossing_sets::SetPool;
use crate::journey_columns::Column;

/// A case index of one case and one module holding one region the case crossed,
/// its module bounds as `bounds` spells them.
fn index(bounds: Vec<u32>) -> Vec<u8> {
    let strings = ["a.test.ts > one", "a.test.ts", "src/a.ts", "run"];
    let (mut blob, mut offsets) = (Vec::new(), vec![0]);
    for text in strings {
        blob.extend_from_slice(text.as_bytes());
        offsets.push(blob.len() as u32);
    }
    let mut sets = SetPool::new(1);
    let crossed = sets.intern(&[0]);
    journey_columns::encode(
        vec![
            Column::Blob("strings.blob", blob, offsets.clone()),
            Column::Words("strings.off", offsets),
            Column::Words("tests.id", vec![0]),
            Column::Words("tests.file", vec![1]),
            Column::Words("modules.file", vec![2]),
            Column::Words("modules.blocks", bounds),
            Column::Words("blocks.calledSet", vec![crossed]),
            Column::Words("blocks.name", vec![3]),
            Column::Words("blocks.path", vec![3]),
            Column::Words("blocks.start", vec![1]),
            Column::Words("blocks.end", vec![2]),
            Column::Blob("sets.blob", sets.bytes().to_vec(), sets.offsets().to_vec()),
            Column::Words("sets.off", sets.offsets().to_vec()),
        ],
        LAYOUT.cases.format,
    )
    .unwrap()
}

#[test]
fn reads_the_region_a_module_holds() {
    let opened = open(&index(vec![0, 1])).unwrap().unwrap();
    let reads = opened.reads(&HashSet::from(["a.test.ts > one"])).unwrap();

    assert_eq!(reads["a.test.ts > one"].regions.len(), 1);
}

#[test]
fn refuses_an_index_whose_modules_leave_a_region_out() {
    assert_eq!(open(&index(vec![0, 0])).err(), Some("module columns disagree".to_owned()));
}

/// A readings section holding each case's runs as `(count, stopped)`.
fn section(cases: &[(&str, &[(u64, Option<bool>)])]) -> Vec<u8> {
    let bytes: Vec<(&str, Vec<u8>)> = cases
        .iter()
        .map(|(id, runs)| (*id, crate::case_readings::case_bytes(&runs.iter().map(|&(count, stopped)| Stored { count, stopped, regions: Some(Vec::new()), ..Stored::default() }).collect::<Vec<_>>())))
        .collect();
    write_readings(bytes, &HashMap::new())
}

#[test]
fn lists_the_cases_kept_both_passing_and_throwing_with_their_runs() {
    let kept = section(&[
        ("a.test.ts > both", &[(1, Some(false)), (2, Some(true))]),
        ("a.test.ts > passes", &[(3, Some(false))]),
        ("a.test.ts > unseen", &[(1, Some(true)), (1, None)]),
    ]);
    assert_eq!(ran_both_ways(&kept, 10, &HashSet::new()).unwrap(), (vec![("a.test.ts > both".to_owned(), 1, 2)], 1));
}

#[test]
fn lists_the_first_cases_by_id_and_counts_them_all_apart_from_those_skipped() {
    let both: &[(u64, Option<bool>)] = &[(1, Some(false)), (1, Some(true))];
    let kept = section(&[("c", both), ("a", both), ("b", both)]);
    assert_eq!(ran_both_ways(&kept, 1, &HashSet::from(["a"])).unwrap(), (vec![("b".to_owned(), 1, 1)], 2));
}

/// A run of the one case `index` holds, its retried attempts as `attempts` lays them.
fn ran<'a>(fresh: &'a [u8], attempts: Option<&'a [u8]>) -> Run<'a> {
    Run { fresh, announced: Announced::Cases(HashSet::from(["a.test.ts > one".to_owned()])), same: HashSet::new(), inputs: None, attempts }
}

#[test]
fn writes_no_reading_of_a_case_run_once() {
    let fresh = index(vec![0, 1]);
    let cases = HashSet::from(["a.test.ts > one".to_owned()]);
    assert_eq!(lay(None, None, Some(&fresh), &cases, Some(&ran(&fresh, None))).unwrap(), None);
}

#[test]
fn keeps_each_attempt_of_a_retried_case_with_the_last_first() {
    let fresh = index(vec![0, 1]);
    let attempts = section(&[("a.test.ts > one", &[(1, Some(false)), (1, Some(true))])]);
    let cases = HashSet::from(["a.test.ts > one".to_owned()]);
    let laid = lay(None, None, Some(&fresh), &cases, Some(&ran(&fresh, Some(&attempts)))).unwrap().unwrap();
    let readings = readings_of(&laid, Some(&fresh), "a.test.ts > one", |reading| (reading.count, reading.stopped)).unwrap();
    assert_eq!(readings, Some(vec![(1, Some(false)), (1, Some(true))]));
}
