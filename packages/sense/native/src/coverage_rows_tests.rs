use super::CoverageRows;
use crate::record_fixture::{block, module, spec, test, write, Block};

#[test]
fn refuses_a_record_holding_a_region_that_ends_above_its_start() {
    let of = |end: u32| write(&spec(vec![test("a.test.ts")], vec![module("src/a.ts", vec![Block { start: 5, end, ..block(0, &[0]) }])]));
    assert_eq!(CoverageRows::read(&of(5)).err(), None);
    assert_eq!(CoverageRows::read(&of(4)).err(), Some("a region ends above its start".to_owned()));
}
