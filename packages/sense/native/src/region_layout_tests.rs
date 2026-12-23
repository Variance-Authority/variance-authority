use super::{LaidRegion, RegionLayout};
use crate::record_layout::LAYOUT;

/// Every module of three regions over a few lines, one of them without an origin,
/// against the regions read one at a time.
#[test]
fn finds_the_regions_of_a_range_as_a_scan_does() {
    const LINES: u32 = 6;
    let no_line = LAYOUT.coverage.no_line;
    let ranges: Vec<(u32, u32)> = (1..=LINES).flat_map(|start| (start..=LINES).map(move |end| (start, end))).collect();
    for one in &ranges {
        for two in &ranges {
            for three in &ranges {
                let spans = [*one, (no_line, no_line), *two, *three, (1, LINES)];
                let kinds = ["function", "branch", "branch", "resume", "module"];
                let regions = spans.iter().zip(kinds).map(|((start, end), kind)| LaidRegion::new(kind, *start, *end, true));
                let layout = RegionLayout::of(regions.collect());
                for (first, last) in &ranges {
                    let mut scanned: Vec<usize> =
                        (0..spans.len()).filter(|row| spans[*row].0 <= *last && spans[*row].1 >= *first && spans[*row].0 != no_line).collect();
                    scanned.sort_by_key(|row| spans[*row].0);
                    assert_eq!(layout.meeting(*first, *last), scanned, "{spans:?} at {first}-{last}");
                    let inside = (0..4).any(|row| spans[row].0 <= *first && spans[row].1 >= *last && spans[row].0 != no_line);
                    assert_eq!(layout.inside(*first, *last), inside, "{spans:?} at {first}-{last}");
                }
            }
        }
    }
}

/// A line only a region without source holds charges that region to a range, and
/// stops it; asked alone, the line charges nothing.
#[test]
fn a_line_without_source_stops_a_range() {
    let layout = RegionLayout::of(vec![
        LaidRegion::new("module", 1, 4, true),
        LaidRegion::new("branch", 5, 5, false),
        LaidRegion::new("function", 6, 8, true),
    ]);

    let charged = layout.charge_range(4, 7);
    assert_eq!((charged.rows, charged.held), (vec![0, 1], false));
    assert!(layout.charge_line(5).is_empty());
    assert!(layout.charge_line(0).is_empty());
    assert_eq!(layout.charge_line(7), vec![2]);
}

/// A region written with its end before its start holds its first line.
#[test]
fn a_region_that_ends_above_its_start_holds_its_first_line() {
    let layout = RegionLayout::of(vec![LaidRegion::new("branch", 5, 4, true)]);

    assert_eq!(layout.charge_line(5), vec![0]);
    assert!(layout.charge_line(4).is_empty());
}
