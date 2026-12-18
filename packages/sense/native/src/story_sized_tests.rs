use rustc_hash::FxHashMap;

use super::{sized, Unsized};

/// No region written inside another.
fn sized_alone(stories: &[FxHashMap<u32, u64>]) -> Result<super::Sized<u32>, Unsized> {
    sized(stories, |_| Vec::new())
}

/// One story a size: the work `regions` do at `n`, by region.
fn family(sizes: &[f64], regions: &[fn(f64) -> f64]) -> Vec<FxHashMap<u32, u64>> {
    sizes.iter().map(|n| regions.iter().enumerate().map(|(region, work)| (region as u32, work(*n).round().max(1.0) as u64)).collect()).collect()
}

/// Forty regions that walk the input once, at their own constant, as a family's loops do.
fn walks() -> Vec<fn(f64) -> f64> {
    vec![
        |n| n,
        |n| 2.0 * n,
        |n| 3.0 * n,
        |n| 5.0 * n,
        |n| 7.0 * n,
        |n| 11.0 * n,
        |n| 13.0 * n,
        |n| 17.0 * n,
        |n| 19.0 * n,
        |n| 23.0 * n,
        |n| 29.0 * n,
        |n| 31.0 * n,
    ]
}

const SIZES: [f64; 3] = [60.0, 125.0, 250.0];

#[test]
fn a_region_doing_the_square_of_what_the_family_walks_is_grown() {
    let mut regions = walks();
    let square = regions.len() as u32;
    regions.push(|n| n * n);
    let found = sized_alone(&family(&SIZES, &regions)).unwrap();
    assert_eq!(found.grown.iter().map(|grown| grown.region).collect::<Vec<_>>(), vec![square]);
    assert!((found.grown[0].slope - 2.0).abs() < 0.05, "{}", found.grown[0].slope);
}

#[test]
fn the_sizes_are_the_family_s_own_up_to_a_constant() {
    let found = sized_alone(&family(&SIZES, &walks())).unwrap();
    for (size, n) in found.sizes.iter().zip(SIZES) {
        assert!((size / found.sizes[0] - n / SIZES[0]).abs() < 0.02, "{:?}", found.sizes);
    }
}

#[test]
fn linear_n_log_n_and_constant_work_is_not_grown() {
    let mut regions = walks();
    regions.push(|n| n * n.ln());
    regions.push(|_| 40.0);
    regions.push(|n| 3.0 * n + 500.0);
    assert!(sized_alone(&family(&SIZES, &regions)).unwrap().grown.is_empty());
}

#[test]
fn a_steep_region_off_the_line_is_not_grown() {
    let mut regions = walks();
    let spike = regions.len() as u32;
    regions.push(|n| if n > 200.0 { 256.0 } else { 1.0 });
    let found = sized_alone(&family(&SIZES, &regions)).unwrap();
    assert!(!found.grown.iter().any(|grown| grown.region == spike));
}

#[test]
fn a_region_missing_from_one_story_is_not_compared() {
    let mut regions = walks();
    regions.push(|n| n * n);
    let mut stories = family(&SIZES, &regions);
    stories[1].remove(&(regions.len() as u32 - 1));
    assert!(sized_alone(&stories).unwrap().grown.is_empty());
}

#[test]
fn a_family_of_two_stories_has_no_size() {
    assert!(matches!(sized_alone(&family(&SIZES[..2], &walks())), Err(Unsized::Few)));
}

#[test]
fn a_family_whose_input_spans_less_than_four_times_has_no_size() {
    assert!(matches!(sized_alone(&family(&[100.0, 120.0, 150.0], &walks())), Err(Unsized::Narrow)));
}

#[test]
fn a_family_whose_regions_share_no_growth_has_no_size() {
    let stories = family(&SIZES, &[|n| n, |n| n * n, |_| 9.0]);
    assert!(matches!(sized_alone(&stories), Err(Unsized::Unshared)));
}

#[test]
fn quadratic_regions_that_outnumber_the_walks_are_grown_against_the_walks() {
    // Two loops over the input, the second with a loop inside it, and the inner loop's body and the branch in it.
    let regions: Vec<fn(f64) -> f64> = vec![|n| n, |n| n, |n| n * n, |n| 12.0 * n * n / 14.0, |n| n * n / 7.0, |_| 1.0];
    let inside = |region: u32| match region {
        2 => vec![1, 5],
        3 | 4 => vec![2, 1, 5],
        0 | 1 => vec![5],
        _ => Vec::new(),
    };
    let found = sized(&family(&[14.0, 42.0, 126.0], &regions), inside).unwrap();
    let mut grown: Vec<u32> = found.grown.iter().map(|grown| grown.region).collect();
    grown.sort_unstable();
    assert_eq!(grown, vec![2, 3, 4], "{found:?}");
    assert!((found.sizes[2] / found.sizes[0] - 9.0).abs() < 0.1, "{:?}", found.sizes);
}

#[test]
fn two_growths_no_region_lines_up_with_the_other_leave_the_size_undecided() {
    // Two inputs, varied apart: one walked twice, the other twice, and neither the square of the other.
    let stories: Vec<FxHashMap<u32, u64>> = [(10u64, 100u64), (40, 120), (160, 3000)]
        .iter()
        .map(|(one, other)| [(0, *one), (1, 2 * one), (2, *other), (3, 3 * other)].into_iter().collect())
        .collect();
    assert!(matches!(sized_alone(&stories), Err(Unsized::Unshared)));
}

#[test]
fn two_growths_shared_alike_one_the_square_of_the_other_take_the_slower_in_either_order() {
    // Two walks and two square regions, none inside another, written in both orders.
    let walks_first: Vec<fn(f64) -> f64> = vec![|n| n, |n| 2.0 * n, |n| n * n, |n| 3.0 * n * n];
    let squares_first: Vec<fn(f64) -> f64> = vec![|n| n * n, |n| 3.0 * n * n, |n| n, |n| 2.0 * n];
    for (regions, squares) in [(walks_first, vec![2, 3]), (squares_first, vec![0, 1])] {
        let found = sized_alone(&family(&[16.0, 64.0, 256.0], &regions)).unwrap();
        let mut grown: Vec<u32> = found.grown.iter().map(|grown| grown.region).collect();
        grown.sort_unstable();
        assert_eq!(grown, squares, "{found:?}");
    }
}
