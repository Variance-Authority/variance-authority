use super::{innermost, smallest_on, Holder, Ran, RanLayout, RanRegion};
use crate::record_layout::LAYOUT;
use crate::region_layout::{LaidRegion, RegionLayout};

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
    let (mut entered, mut unowned, mut passed_by, mut partly) = (0, 0, 0, 0);
    for module in 0..2_000 {
        let mut regions: Vec<(&str, u32, u32, bool)> = Vec::new();
        for _ in 0..module % 40 {
            let start = if below(20) == 0 { LAYOUT.coverage.no_line } else { 1 + below(40) };
            let kind = ["function", "branch", "resume", "module", "continuation"][below(5) as usize];
            // One in thirty-odd is written with its end before its start, and holds nothing.
            let lines = (start, start.saturating_add(below(30)).saturating_sub(1));
            // One in three is on the lines of the one before it, as a guard is on its function's.
            let (start, end) = regions.last().filter(|_| below(3) == 0).map_or(lines, |last| (last.1, last.2));
            regions.push((kind, start, end, below(5) > 0));
        }
        let ran: Vec<RanRegion> = regions
            .iter()
            .map(|(kind, start, end, source)| RanRegion {
                laid: LaidRegion::new(kind, *start, *end, *source),
                function: [None, Some("a"), Some("b")][below(3) as usize],
                entered: below(2) == 0,
            })
            .collect();
        let layout = RanLayout::of(&ran);
        let charged = RegionLayout::of(&ran.iter().map(|region| region.laid).collect::<Vec<_>>());
        for line in 0..=70 {
            let holds = |(kind, start, end, source): &(&str, u32, u32, bool)| {
                *start != LAYOUT.coverage.no_line && *kind != "module" && *source && *start <= line && line <= *end
            };
            let holding: Vec<usize> = (0..regions.len()).filter(|row| holds(&regions[*row])).collect();
            let held: Vec<_> = holding
                .iter()
                .map(|row| Holder { start: regions[*row].1, end: regions[*row].2, is_function: regions[*row].0 == "function", function: ran[*row].function })
                .collect();
            let inner: Vec<usize> = holding.iter().zip(by_pairs(&held)).filter_map(|(row, inner)| inner.then_some(*row)).collect();
            let widest = holding.iter().filter(|row| !ran[**row].entered).copied();
            let widest = widest.reduce(|best, row| if regions[row].2 - regions[row].1 > regions[best].2 - regions[best].1 { row } else { best });
            let ran_on: Vec<usize> = inner.iter().copied().filter(|row| ran[*row].entered).collect();
            let alike = |row: usize| ran_on.iter().all(|on| regions[*on].0 == "function" && regions[*on].1 == regions[row].1 && regions[*on].2 == regions[row].2);
            let expected = Ran {
                entered: ran_on.first().copied(),
                unowned: inner.iter().copied().find(|row| !ran_on.is_empty() && !ran[*row].entered && regions[*row].0 != "function" && alike(*row)),
                passed: widest,
                partly: ran_on.is_empty() && widest.is_some() && charged.charge_line(line).iter().any(|row| ran[*row].entered),
            };
            entered += usize::from(expected.entered.is_some());
            unowned += usize::from(expected.unowned.is_some());
            passed_by += usize::from(expected.passed.is_some());
            partly += usize::from(expected.partly);
            assert_eq!(layout.of_line(line), expected, "{regions:?} at {line}");
        }
    }
    assert!(entered > 30_000 && unowned > 500 && passed_by > 50_000 && partly > 5_000, "{entered} {unowned} {passed_by} {partly}");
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
fn a_region_that_ends_at_the_last_line_there_can_be_is_innermost() {
    let regions = [RanRegion { laid: LaidRegion::new("function", 7, u32::MAX, true), function: None, entered: true }];

    assert_eq!(RanLayout::of(&regions).of_line(u32::MAX).entered, Some(0));
}

/// Regions of every arrangement a small module can hold, against a scan of them per line.
#[test]
fn places_lines_as_a_scan_of_the_regions_does() {
    let mut below = numbers(11);
    let (mut shared, mut nested, mut unheld) = (0, 0, 0);
    for module in 0..2_000 {
        let regions: Vec<(&str, u32, u32, bool)> = (0..module % 20)
            .map(|_| {
                let start = below(30);
                (["module", "function", "branch"][below(3) as usize], start, start + below(12), below(8) > 0)
            })
            .collect();
        let laid: Vec<LaidRegion> = regions.iter().map(|(kind, start, end, source)| LaidRegion::new(kind, *start, *end, *source)).collect();
        // Not in order, and one of them twice.
        let lines: Vec<u32> = (0..12).map(|_| below(45)).chain([5, 5]).collect();
        for (line, found) in lines.iter().zip(smallest_on(&laid, &lines)) {
            let holds = |(kind, start, end, source): &(&str, u32, u32, bool)| *kind != "module" && *source && *start > 0 && start <= line && line <= end;
            let holding: Vec<usize> = (0..regions.len()).filter(|row| holds(&regions[*row])).collect();
            let within = |inner: usize, outer: usize| {
                let ((_, from, to, _), (_, start, end, _)) = (regions[inner], regions[outer]);
                start <= from && to <= end && (from, to) != (start, end)
            };
            let smallest: Vec<usize> = holding.iter().copied().filter(|row| !holding.iter().any(|other| within(*other, *row))).collect();
            shared += usize::from(smallest.len() > 1);
            nested += usize::from(smallest.len() < holding.len());
            unheld += usize::from(holding.is_empty());
            assert_eq!(found, smallest, "{regions:?} at {line}");
        }
    }
    assert!(shared > 1_000 && nested > 1_000 && unheld > 1_000, "{shared} {nested} {unheld}");
}
