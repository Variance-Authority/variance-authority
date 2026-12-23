use super::{innermost, Holder, RegionHolders};
use crate::record_layout::LAYOUT;
use crate::region_layout::LaidRegion;

/// Modules of up to forty regions, crossing, nested and side by side, against
/// the regions read one at a time.
#[test]
fn holds_a_line_as_a_scan_of_the_regions_does() {
    let mut seed = 7_u32;
    let mut below = |bound: u32| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 16) % bound
    };
    let mut held = 0;
    for module in 0..2_000 {
        let regions: Vec<(&str, u32, u32, bool)> = (0..module % 40)
            .map(|_| {
                let start = if below(20) == 0 { LAYOUT.coverage.no_line } else { 1 + below(40) };
                let kind = ["function", "branch", "resume", "module"][below(4) as usize];
                // One in thirty-odd is written with its end before its start, and holds nothing.
                (kind, start, (start.saturating_add(below(30))).saturating_sub(1), below(5) > 0)
            })
            .collect();
        let laid: Vec<_> = regions.iter().map(|(kind, start, end, source)| LaidRegion::new(kind, *start, *end, *source)).collect();
        let holders = RegionHolders::of(&laid);
        for line in 1..=70 {
            let holds = |(kind, start, end, source): &(&str, u32, u32, bool)| {
                *start != LAYOUT.coverage.no_line && *kind != "module" && *source && *start <= line && line <= *end
            };
            let holding: Vec<usize> = (0..regions.len()).filter(|row| holds(&regions[*row])).collect();
            held += holding.len();
            assert_eq!(holders.of_line(line), holding, "{regions:?} at {line}");
        }
    }
    assert!(held > 100_000, "{held}");
}

/// Regions of one line, many of them alike, against each compared with every other.
#[test]
fn finds_the_innermost_as_comparing_every_pair_does() {
    let mut seed = 11_u32;
    let mut below = |bound: u32| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 16) % bound
    };
    let (mut kept, mut left) = (0, 0);
    for count in 0..4_000 {
        let holding: Vec<Holder<Option<u32>>> = (0..count % 9)
            .map(|_| Holder { start: 10 - below(4), end: 10 + below(4), is_function: below(2) == 0, function: below(4).checked_sub(1) })
            .collect();
        let holds = |outer: &Holder<Option<u32>>, inner: &Holder<Option<u32>>| {
            let around = outer.start <= inner.start && inner.end <= outer.end;
            let wider = (outer.start, outer.end) != (inner.start, inner.end);
            around && (wider || (outer.is_function && !inner.is_function && outer.function == inner.function))
        };
        let expected: Vec<bool> = holding.iter().map(|outer| !holding.iter().any(|inner| holds(outer, inner))).collect();
        kept += expected.iter().filter(|inner| **inner).count();
        left += expected.iter().filter(|inner| !**inner).count();
        assert_eq!(innermost(&holding), expected);
    }
    assert!(kept > 1_000 && left > 1_000, "{kept} {left}");
}
