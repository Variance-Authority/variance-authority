use super::*;

/// A case's bytes: `paths`, `sets`, and the value of each region it crossed.
fn visits(paths: &[&str], sets: &[&[u32]], values: &[((u32, u32), u64)]) -> Vec<u8> {
    let mut out = Vec::new();
    case_shard::put(&mut out, paths.len() as u64);
    for path in paths {
        case_shard::put(&mut out, path.len() as u64);
        out.extend(path.bytes());
    }
    case_shard::put(&mut out, sets.len() as u64);
    for set in sets {
        case_shard::put(&mut out, set.len() as u64);
        for (at, visit) in set.iter().enumerate() {
            case_shard::put(&mut out, u64::from(if at == 0 { *visit } else { visit - set[at - 1] }));
        }
    }
    out.extend(case_lines::encode(&values.iter().copied().collect()));
    out
}

/// The value of `region` in a case's bytes.
fn value(bytes: &[u8], region: (u32, u32)) -> u64 {
    let lines = case_lines::decode(&bytes[read(bytes).unwrap().unwrap().tail..]).unwrap().unwrap();
    case_lines::value_at(&lines, region.0, region.1).unwrap()
}

#[test]
fn reads_the_paths_and_sets_a_case_kept() {
    let kept = read(&visits(&["/", "/café"], &[&[0], &[0, 1]], &[((0, 0), 1)])).unwrap().unwrap();
    assert_eq!((kept.paths, kept.sets), (vec!["/".to_owned(), "/café".to_owned()], vec![vec![0], vec![0, 1]]));
    assert!(read(&[]).unwrap().is_none());
}

#[test]
fn refuses_a_set_of_a_visit_the_case_does_not_hold() {
    assert_eq!(read(&visits(&["/"], &[&[1]], &[])).err().unwrap(), "a case names a visit it does not hold");
}

/// The case two shards hold: each told its bytes, and the regions it crossed.
fn folded(shards: &[(&[u8], &[(u32, u32)])]) -> Vec<u8> {
    let mut fold = FoldedVisits::new(1);
    for (at, (bytes, _)) in shards.iter().enumerate() {
        fold.hold(0, (at, 0), bytes, &[], &[Ok(0), Ok(1)]).unwrap();
    }
    fold.share().unwrap();
    for (at, (_, crossed)) in shards.iter().enumerate() {
        for (row, block) in *crossed {
            fold.crossed(0, (at, 0), *row, *block);
        }
    }
    fold.finish().unwrap().0.remove(0)
}

#[test]
fn a_region_only_a_shard_without_paths_crossed_is_on_no_visit() {
    let page = visits(&["/a"], &[&[0]], &[((0, 0), 1)]);
    let joined = folded(&[(&page, &[(0, 0)]), (&[], &[(0, 0), (1, 0)])]);
    assert_eq!(read(&joined).unwrap().unwrap().paths, ["/a"]);
    assert_eq!((value(&joined, (0, 0)), value(&joined, (1, 0))), (1, 0));
}

#[test]
fn keeps_one_of_two_runs_visits_whole_whichever_came_first() {
    let one = visits(&["/a"], &[&[0]], &[((0, 0), 1)]);
    let other = visits(&["/b"], &[&[0]], &[((1, 0), 1)]);
    let forwards = folded(&[(&one, &[(0, 0)]), (&other, &[(1, 0)])]);
    assert_eq!(forwards, folded(&[(&other, &[(1, 0)]), (&one, &[(0, 0)])]));
    assert_eq!(read(&forwards).unwrap().unwrap().paths, ["/a"]);
    assert_eq!((value(&forwards, (0, 0)), value(&forwards, (1, 0))), (1, 0));
}

#[test]
fn a_case_one_shard_holds_keeps_the_bytes_it_had() {
    let one = visits(&["/a", "/b"], &[&[0], &[1]], &[((0, 0), 1), ((1, 0), 2)]);
    assert_eq!(folded(&[(&one, &[(0, 0), (1, 0)])]), one);
}
