// compass: variance-authority.reach.story
//! Every known row read from real stories, as the marks see it: a run is one activation's callee visits in call
//! order, and a point is one story's calls and visits a run. Each row's class was settled by a measurement outside
//! the stories (issues 2728 to 2732, and the timings that cleared the false rows), never by these rules.

use super::{growing, quadratic, sized, steep, unproven};

fn steps(first: u64, step: u64, count: u64) -> Vec<u64> {
    (0..count).map(|ordinal| first + step * ordinal).collect()
}

fn each(calls_and_visits_per_call: &[(f64, f64)]) -> Vec<(f64, f64)> {
    calls_and_visits_per_call.iter().map(|(calls, per)| (*calls, calls * per)).collect()
}

#[test]
fn every_run_whose_calls_walk_what_the_calls_before_them_built_is_growing() {
    let rows: [(&str, Vec<u64>); 5] = [
        ("jsdom HTMLCollectionImpl/_update, append then length", steps(25, 15, 40)),
        ("jsdom NodeListImpl/_update, append then length", steps(13, 4, 40)),
        ("labelOf -> labelOf/inside", vec![2, 4, 6, 6, 4, 6, 6, 6, 8, 8]),
        ("candidates -> candidates/add (2731)", vec![2, 4, 5, 6, 7, 8, 9, 10]),
        ("candidates -> candidates/add (2731)", vec![4, 5, 2, 6, 6, 7, 8, 9, 10]),
    ];
    for (row, run) in rows {
        assert!(growing(&run), "{row}");
    }
}

#[test]
fn no_run_whose_cost_is_flat_steps_up_once_or_follows_its_data_is_growing() {
    let rows: [(&str, Vec<u64>); 8] = [
        ("runner -> guardText: one arm starts", vec![2, 2, 2, 2, 2, 9, 9, 9]),
        ("valuesOverIndex -> CaseLinesBuilder/add: a flush starts", vec![2, 2, 2, 6, 6, 6, 6, 6]),
        ("encodeJournal -> gaps: each gap its own size", vec![1, 1, 1, 1, 1, 1, 6, 1, 1, 6, 6, 11, 11, 6]),
        ("runner -> rawRecord: sections of their own size", vec![13, 651, 11, 9, 11, 9, 11, 11, 11, 11, 11, 9, 9, 11, 11, 11, 11, 96, 521, 181, 11, 137]),
        ("sessionsAgainst -> lineOfStart: a binary search", vec![8, 8, 8, 8, 8, 10, 8, 8, 10, 8, 10, 10]),
        ("held -> held/put: each put walks every region, not those before it", vec![73, 70, 75, 76, 67, 78, 77, 72, 81, 80, 73, 70, 75, 76, 67, 78, 77, 72, 81, 80]),
        ("extents -> openWords/at: amortised", vec![12; 64]),
        ("jsdom Element/append at one depth", vec![283; 20]),
    ];
    for (row, run) in rows {
        assert!(!growing(&run), "{row}");
    }
}

#[test]
fn every_real_row_the_stories_hold_at_one_size_a_test_is_unproven_and_none_is_quadratic() {
    let rows: [(&str, Vec<(f64, f64)>); 4] = [
        (
            "held -> held/put (2732)",
            vec![(19.5, 1460.5), (7.0, 205.0), (8.0, 236.0), (14.0, 754.0), (8.0, 236.0), (8.0, 232.0), (8.0, 233.0), (8.0, 236.0), (20.0, 1498.0), (19.3, 1448.0), (8.0, 236.0)],
        ),
        ("landCases -> layCases (2728)", vec![(1.0, 31.0), (1.0, 37.0), (1.0, 30.0), (2.0, 124.0), (2.0, 110.0), (2.0, 237.0), (2.0, 103.0)]),
        ("sessionsAgainst -> sourceLines (2730)", vec![(1.0, 156.0), (1.0, 290.0), (2.0, 616.0), (2.0, 618.0)]),
        ("sessionsAgainst -> lineOfStart (2730)", vec![(6.0, 30.0), (8.0, 60.0), (12.0, 104.0), (12.0, 104.0)]),
    ];
    for (row, points) in rows {
        assert!(unproven(&points), "{row}");
        assert!(points.iter().all(|point| !quadratic(&[*point])), "{row}");
    }
}

#[test]
fn a_row_whose_calls_stay_flat_or_whose_calls_cost_less_at_more_calls_is_neither_unproven_nor_quadratic() {
    let rows: [(&str, Vec<(f64, f64)>); 6] = [
        ("extents -> openWords/at", vec![(3750.0, 15000.0), (4000.0, 16000.0), (4096.0, 49152.0), (4096.0, 49152.0)]),
        ("setColumns -> named", vec![(4.0, 8.0), (4.0, 22.0), (4.0, 28.0), (4.0, 34.0), (4.0, 70.3)]),
        ("dtl getImplicitAriaRoles -> jsdom parseSelectors, rows 10 to 80", each(&[(57.7, 212.0), (57.8, 110.6), (57.8, 59.2), (57.8, 33.2)])),
        ("dtl printChildren -> printChildren/map.arg0", each(&[(1.2, 19.7), (1.2, 19.9), (1.2, 20.0)])),
        ("jsdom getLabelAssociations -> nextAfterSubtree", each(&[(2.0, 12.6), (2.0, 12.8), (2.1, 13.0)])),
        ("jsdom getResolvedValue -> getComputedValue", each(&[(1.0, 197.1), (1.0, 210.0), (1.0, 223.5)])),
    ];
    for (row, points) in rows {
        assert!(!unproven(&points), "{row}");
        assert!(!quadratic(&points), "{row}");
    }
}

#[test]
fn one_test_at_four_sizes_whose_calls_each_cost_more_is_quadratic() {
    // jsdom HTMLCollectionImpl/_update across `appends n`, n = 10 to 80; the runner calls it, so the row itself is
    // only growing, and the family is what a caller in code would be marked by.
    assert!(quadratic(&[(10.0, 925.0), (20.0, 3350.0), (40.0, 12700.0), (80.0, 49400.0)]));
    assert!(!quadratic(&[(10.0, 2832.0), (20.0, 5660.0), (40.0, 11320.0), (80.0, 22640.0)]));
}

#[test]
fn a_row_of_many_stories_each_its_own_size_is_not_quadratic_and_its_pooled_costs_lead_nowhere() {
    // encodeJournal -> gaps: every story of the row, one family each but the two parametrised ones; a gap costs what it
    // spans, whatever the count.
    let mut families: Vec<Vec<(f64, f64)>> = vec![
        vec![(315.8, 16108.2), (128.6, 6656.6), (315.8, 16108.2)],
        vec![(315.8, 16108.2), (315.8, 16108.2)],
        vec![(317.0, 16356.0), (127.3, 6605.7), (317.0, 16356.0)],
        vec![(1.0, 1.0), (1.0, 1.0)],
        vec![(1.0, 1.0), (1.0, 1.0)],
    ];
    let alone = [(1.0, 4.3), (1.25, 5.0), (2.0, 22.0), (1.0, 3.5), (23.8, 114.9), (19.55, 74.8), (2.0, 7.0), (3.0, 3.0), (2.0, 2.0), (1.0, 8.5), (2.0, 2.0), (500.0, 500.0), (1.0, 11.0)];
    families.extend(alone.iter().map(|point| vec![*point]));
    families.extend((0..34).map(|_| vec![(1.0, 1.0)]));
    let all: Vec<(f64, f64)> = families.concat();
    assert!(families.iter().all(|family| !quadratic(family)));
    assert!(!unproven(&all));
}

#[test]
fn a_family_whose_rows_are_different_inputs_is_not_quadratic_though_its_points_are_steep() {
    // The shape of the Berry trial's shell-parser rows (peg$parseCommand -> peg$parseArgument and four more): one
    // `it.each` over different commands, linear when each is scaled alone (slopes 0.92 to 1.17 up to 8,000). Rebuilt
    // from that shape, not read from the stories: each row's arguments cost what its own strings hold.
    let family = each(&[(2.0, 30.0), (3.0, 10.0), (5.0, 45.0), (8.0, 20.0), (10.0, 90.0)]);
    assert!(sized(&family) && steep(&family), "the slope alone would mark it");
    assert!(!quadratic(&family));
    assert!(!unproven(&family));
}

#[test]
fn a_row_whose_calls_stay_near_two_a_run_while_its_input_grows_is_neither_quadratic_nor_unproven() {
    // The Berry trial's Manifest/exportTo -> sortMap: 2 to 2.3 calls each run, each dearer only because the root
    // manifest it sorts is larger. Calls do not multiply, whatever each costs.
    let family = each(&[(2.0, 100.0), (2.1, 400.0), (2.3, 1600.0)]);
    assert!(steep(&family));
    assert!(!quadratic(&family));
    assert!(!unproven(&family));
    assert!(!growing(&[100, 120]));
}
