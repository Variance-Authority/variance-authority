use super::{innermost, Holder, RanRegion, RegionHolders};
use crate::record_layout::LAYOUT;
use crate::region_layout::LaidRegion;

fn numbers(mut seed: u32) -> impl FnMut(u32) -> u32 {
    move |bound| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 16) % bound
    }
}

/// The rule `innermost` answers by, read of every pair.
fn by_pairs<Function: PartialEq>(holding: &[Holder<Function>]) -> Vec<bool> {
    let holds = |outer: &Holder<Function>, inner: &Holder<Function>| {
        let around = outer.start <= inner.start && inner.end <= outer.end;
        let wider = (outer.start, outer.end) != (inner.start, inner.end);
        around && (wider || (outer.is_function && !inner.is_function && outer.function == inner.function))
    };
    holding.iter().map(|outer| !holding.iter().any(|inner| holds(outer, inner))).collect()
}

/// Modules of up to forty regions, crossing, nested and side by side, against
/// the regions read one at a time and compared pair by pair.
#[test]
fn answers_a_line_as_a_scan_of_the_regions_does() {
    let mut below = numbers(7);
    let (mut inner, mut passed_by) = (0, 0);
    for module in 0..2_000 {
        let regions: Vec<(&str, u32, u32, bool)> = (0..module % 40)
            .map(|_| {
                let start = if below(20) == 0 { LAYOUT.coverage.no_line } else { 1 + below(40) };
                let kind = ["function", "branch", "resume", "module"][below(4) as usize];
                // One in thirty-odd is written with its end before its start, and holds nothing.
                (kind, start, (start.saturating_add(below(30))).saturating_sub(1), below(5) > 0)
            })
            .collect();
        let ran: Vec<RanRegion> = regions
            .iter()
            .map(|(kind, start, end, source)| RanRegion {
                laid: LaidRegion::new(kind, *start, *end, *source),
                function: [None, Some("a"), Some("b")][below(3) as usize],
                entered: below(2) == 0,
            })
            .collect();
        let holders = RegionHolders::of(&ran);
        for line in 0..=70 {
            let holds = |(kind, start, end, source): &(&str, u32, u32, bool)| {
                *start != LAYOUT.coverage.no_line && *kind != "module" && *source && *start <= line && line <= *end
            };
            let holding: Vec<usize> = (0..regions.len()).filter(|row| holds(&regions[*row])).collect();
            let held: Vec<_> = holding
                .iter()
                .map(|row| Holder { start: regions[*row].1, end: regions[*row].2, is_function: regions[*row].0 == "function", function: ran[*row].function })
                .collect();
            let expected: Vec<usize> = holding.iter().zip(by_pairs(&held)).filter_map(|(row, inner)| inner.then_some(*row)).collect();
            let widest = holding.iter().filter(|row| !ran[**row].entered).copied();
            let widest = widest.reduce(|best, row| if regions[row].2 - regions[row].1 > regions[best].2 - regions[best].1 { row } else { best });
            inner += expected.len();
            passed_by += usize::from(widest.is_some());
            assert_eq!(holders.of_line(line), (expected.as_slice(), widest), "{regions:?} at {line}");
        }
    }
    assert!(inner > 50_000 && passed_by > 50_000, "{inner} {passed_by}");
}

/// Regions of one line, many of them alike, against each compared with every other.
#[test]
fn finds_the_innermost_as_comparing_every_pair_does() {
    let mut below = numbers(11);
    let (mut kept, mut left) = (0, 0);
    for count in 0..4_000 {
        let holding: Vec<Holder<Option<u32>>> = (0..count % 9)
            .map(|_| Holder { start: 10 - below(4), end: 10 + below(4), is_function: below(2) == 0, function: below(4).checked_sub(1) })
            .collect();
        let expected = by_pairs(&holding);
        kept += expected.iter().filter(|inner| **inner).count();
        left += expected.iter().filter(|inner| !**inner).count();
        assert_eq!(innermost(&holding), expected);
    }
    assert!(kept > 1_000 && left > 1_000, "{kept} {left}");
}

#[test]
fn regions_nested_in_one_another_are_not_kept_for_every_line() {
    let regions: Vec<RanRegion> = (1..=1_000)
        .map(|line| RanRegion { laid: LaidRegion::new("continuation", line, 1_000, true), function: None, entered: false })
        .collect();
    let holders = RegionHolders::of(&regions);

    assert_eq!(holders.of_line(500), (&[499][..], Some(0)));
    assert_eq!(holders.innermost.len(), 1_000);
}
