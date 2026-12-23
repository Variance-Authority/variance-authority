use super::{LaidRegion, Open, RegionLayout};
use crate::record_layout::LAYOUT;

/// The rule read off every region that holds the line, narrowest first.
fn charged_by_a_scan(regions: &[(&str, u32, u32, bool)], line: u32) -> (Vec<usize>, bool) {
    let holding = |row: &usize| regions[*row].1 <= line && regions[*row].2 >= line;
    let (mut around, mut charged): (Vec<usize>, Vec<usize>) = (0..regions.len()).filter(holding).partition(|row| regions[*row].3);
    let span = |row: usize| regions[row].2 - regions[row].1;
    around.sort_by_key(|row| span(*row));
    let mut outwards = true;
    for group in around.chunk_by(|left, right| span(*left) == span(*right)) {
        let resumes = group.iter().all(|row| regions[*row].0 == "resume");
        let shares = resumes
            || group.iter().any(|row| match regions[*row] {
                ("function", start, end, _) => start == line || end == line,
                ("branch", start, _, _) => start == line,
                _ => false,
            });
        if outwards || shares {
            charged.extend(group);
        }
        outwards = shares;
    }
    (charged, !around.is_empty())
}

/// Every module of three regions over a few lines, one more without an origin,
/// against the regions read one at a time.
#[test]
fn charges_and_places_as_a_scan_of_the_regions_does() {
    const LINES: u32 = 5;
    let no_line = LAYOUT.coverage.no_line;
    let ranges: Vec<(u32, u32)> = (1..=LINES).flat_map(|start| (start..=LINES).map(move |end| (start, end))).collect();
    let kinds = [
        [("function", true), ("branch", true), ("branch", true)],
        [("resume", true), ("resume", true), ("continuation", true)],
        [("resume", true), ("function", true), ("branch", false)],
        [("module", true), ("continuation", true), ("branch", true)],
    ];
    for kinds in kinds {
        for spans in ranges.iter().flat_map(|one| ranges.iter().flat_map(|two| ranges.iter().map(|three| [*one, *two, *three]))) {
            let mut regions: Vec<_> = spans.iter().zip(kinds).map(|((start, end), (kind, source))| (kind, *start, *end, source)).collect();
            regions.insert(1, ("function", no_line, no_line, true));
            let layout = RegionLayout::of(regions.iter().map(|(kind, start, end, source)| LaidRegion::new(kind, *start, *end, *source)).collect());
            for line in 1..=LINES {
                let holds = |(kind, start, end, source): &(&str, u32, u32, bool)| *kind != "module" && *source && *start <= line && line <= *end;
                let holding: Vec<usize> = (0..regions.len()).filter(|row| holds(&regions[*row])).collect();
                assert_eq!(layout.holding(line), holding, "{regions:?} at {line}");
            }
            for (first, last) in &ranges {
                let (mut rows, mut held) = (Vec::new(), true);
                for line in *first..=*last {
                    let (charged, by_source) = charged_by_a_scan(&regions, line);
                    charged.iter().for_each(|row| if !rows.contains(row) { rows.push(*row) });
                    held = by_source;
                    if !held {
                        break;
                    }
                }
                let charged = layout.charge_range(*first, *last);
                assert_eq!((charged.rows, charged.held), (rows, held), "{regions:?} at {first}-{last}");
                let inside = regions.iter().any(|(kind, start, end, _)| *kind != "module" && start <= first && end >= last);
                assert_eq!(layout.inside(*first, *last), inside, "{regions:?} at {first}-{last}");
            }
        }
    }
}

/// Guards one after another in a body: each opens the rest of the body, so a line
/// late in it is held by every one. What the lines charge grows with the guards.
#[test]
fn regions_nested_in_one_another_are_not_charged_to_every_line() {
    let guards = 2_000;
    let regions = (0..guards).map(|guard| LaidRegion::new("continuation", guard + 1, guards, true));
    let layout = RegionLayout::of(regions.collect());

    assert_eq!(layout.charge_line(guards / 2), vec![guards as usize / 2 - 1]);
    assert!(layout.charged.len() <= 2 * guards as usize, "{} rows for {guards} regions", layout.charged.len());
}

/// Awaits side by side on one line are regions of one span, which a line asks
/// about once: asked per await, a generated line costs their square.
#[test]
fn awaits_of_one_line_are_asked_about_once() {
    let mut regions = vec![LaidRegion::new("function", 2, 8, true)];
    regions.extend((0..2_000).map(|_| LaidRegion::new("resume", 5, 5, true)));

    let mut open = Open::default();
    (0..regions.len()).for_each(|row| open.enter(row, &regions));
    assert_eq!(open.resumes.len(), 1);

    let layout = RegionLayout::of(regions);
    assert_eq!(layout.charge_line(3), vec![0]);
    assert_eq!(layout.charge_line(5), (0..=2_000).collect::<Vec<_>>());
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

/// Regions a line meets nowhere: before the first, between two, and past the last.
#[test]
fn a_line_outside_every_region_is_not_held() {
    let layout = RegionLayout::of(vec![LaidRegion::new("function", 2, 3, true), LaidRegion::new("function", 6, 6, true)]);

    for line in [1, 4, 5, 7] {
        let charged = layout.charge_range(line, line);
        assert_eq!((charged.rows, charged.held), (vec![], false), "line {line}");
    }
    assert!(!RegionLayout::of(vec![]).charge_range(1, 1).held);
}
