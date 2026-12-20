use super::components;

#[test]
fn nodes_that_reach_each_other_are_one_component_and_come_after_what_they_reach() {
    // 0 → 1 ⇄ 2 → 3, and 4 ⇄ 5 apart.
    let found = components(&[vec![1], vec![2], vec![1, 3], vec![], vec![5], vec![4]]);
    let sorted: Vec<Vec<usize>> = found.members.iter().cloned().map(|mut members| { members.sort_unstable(); members }).collect();
    assert_eq!(sorted, [vec![3], vec![1, 2], vec![0], vec![4, 5]]);
    assert_eq!(found.of, [2, 1, 1, 0, 3, 3]);
}
