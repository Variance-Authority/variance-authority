use super::*;

/// An edit as what became of each old line and gap, so an answer is counted and not derived.
struct Text {
    /// Per old line, the new line it is; `None` where the edit removed it.
    now: Vec<Option<i64>>,
    /// Per new line, the old line it was; `None` where the edit wrote it.
    was: Vec<Option<i64>>,
    hunks: Vec<Hunk>,
}

/// A step of a fixed generator, so a failure names its seed.
fn next(state: &mut u64, below: u64) -> i64 {
    *state = state.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
    ((*state >> 33) % below) as i64
}

fn text(seed: u64) -> Text {
    let mut state = seed;
    let (mut now, mut was, mut hunks) = (Vec::new(), Vec::new(), Vec::new());
    for _ in 0..next(&mut state, 6) {
        for _ in 0..1 + next(&mut state, 3) {
            was.push(Some(now.len() as i64 + 1));
            now.push(Some(was.len() as i64));
        }
        let (old_count, new_count) = (next(&mut state, 4), next(&mut state, 4));
        if old_count + new_count == 0 {
            continue;
        }
        let start = |held: usize, count: i64| held as i64 + i64::from(count > 0);
        hunks.push(Hunk { old_start: start(now.len(), old_count), old_count, new_start: start(was.len(), new_count), new_count });
        now.extend((0..old_count).map(|_| None));
        was.extend((0..new_count).map(|_| None));
    }
    was.push(Some(now.len() as i64 + 1));
    now.push(Some(was.len() as i64));
    Text { now, was, hunks }
}

#[test]
fn places_a_range_nothing_touched_at_its_own_lines_and_marks_every_other_one() {
    for seed in 0..2000 {
        let Text { now, was, hunks } = text(seed);
        let map: LineMap = hunks.iter().copied().collect();
        for start in 1..=now.len() {
            for end in start..=now.len() {
                let kept = &now[start - 1..end];
                let whole = kept.iter().all(Option::is_some) && kept[kept.len() - 1].unwrap() - kept[0].unwrap() == (end - start) as i64;
                let placed = map.place(start as i64, end as i64);
                let named = format!("seed {seed}, {start}..={end} over {hunks:?}");
                if whole {
                    assert_eq!(placed, Some((kept[0].unwrap(), kept[kept.len() - 1].unwrap(), false)), "{named}");
                    continue;
                }
                let over = hunks.iter().find(|hunk| hunk.old_count > 0 && hunk.old_start <= start as i64 && hunk.old_last() >= end as i64);
                if over.is_some_and(|hunk| hunk.new_count == 0) {
                    assert_eq!(placed, None, "{named}");
                    continue;
                }
                let (first, last, moved) = placed.unwrap();
                assert!(moved && first <= last, "{named}");
                // Every line the range kept is inside, and a kept first or last line is the edge.
                assert!(kept.iter().flatten().all(|line| (first..=last).contains(line)), "{named}");
                assert!(kept[0].is_none_or(|line| line == first), "{named}");
                assert!(kept[kept.len() - 1].is_none_or(|line| line == last), "{named}");
                // An edge the edit rewrote is where the hunk over it wrote.
                assert!(kept[0].is_some() || first == was.len() as i64 || hunks.iter().any(|hunk| first == hunk.span().0 + 1), "{named}");
            }
        }
    }
}

#[test]
fn reads_a_new_line_back_to_the_old_one_it_was() {
    for seed in 0..2000 {
        let Text { was, hunks, .. } = text(seed);
        let map: LineMap = hunks.iter().copied().collect();
        for (at, was) in was.iter().enumerate() {
            assert_eq!(map.back(at as i64 + 1), *was, "seed {seed}, line {} over {hunks:?}", at + 1);
        }
    }
}

#[test]
fn meets_a_hunk_that_shares_a_new_line_and_a_removal_at_its_edge() {
    let hunk = |new_start, new_count| Hunk { old_start: new_start, old_count: 1, new_start, new_count };
    let map: LineMap = [hunk(3, 2), hunk(8, 0), hunk(12, 5)].into_iter().collect();
    let met = |new_start, new_count| map.meets(&hunk(new_start, new_count));
    assert!(met(4, 1) && met(1, 3) && met(14, 1) && met(1, 40));
    // Lines 5 to 7 lie between the hunks, and line 8 ends where the removal stands.
    assert!(!met(5, 3) && !met(1, 2) && !met(17, 2));
    assert!(met(8, 1) && met(9, 1) && met(8, 0));
    // A removal stands at the edge of what was written beside it.
    assert!(met(2, 0) && met(4, 0) && !met(1, 0) && !met(6, 0));
}

#[test]
fn an_edit_that_changed_nothing_leaves_every_line() {
    assert_eq!(LineMap::UNCHANGED.place(4, 9), Some((4, 9, false)));
    assert_eq!(LineMap::UNCHANGED.back(7), Some(7));
}

#[test]
fn says_one_hunk_wrote_a_range_only_when_it_wrote_every_line_of_it() {
    for seed in 0..2000 {
        let Text { was, hunks, .. } = text(seed);
        let map: LineMap = hunks.iter().copied().collect();
        for start in 1..=was.len() {
            for end in start..=was.len() {
                // An unchanged line stands between any two hunks, so a range with none is one hunk's.
                assert_eq!(map.wrote(start as i64, end as i64), was[start - 1..end].iter().all(Option::is_none), "seed {seed}, {start}..={end} over {hunks:?}");
            }
        }
    }
}

#[test]
fn names_the_gap_each_removal_in_a_range_left() {
    let hunk = |old_start, old_count, new_start, new_count| Hunk { old_start, old_count, new_start, new_count };
    let map: LineMap = [hunk(3, 2, 2, 0), hunk(8, 1, 6, 1), hunk(12, 0, 11, 2), hunk(15, 1, 15, 0)].into_iter().collect();
    assert_eq!(map.gaps(1, 20), [2, 15]);
    assert_eq!(map.gaps(4, 4), [2]);
    assert!(map.gaps(5, 14).is_empty());
}
