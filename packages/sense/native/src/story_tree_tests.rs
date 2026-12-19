// compass: variance-authority.reach.story

use std::rc::Rc;

use super::*;

/// An arm of one step at `path`, over `start`–`end`, run `times`; never taken where `times` is 0.
fn arm(path: &str, start: u32, end: u32, times: u64) -> Arm {
    Arm { path: Rc::from(path), at: Rc::from(path), lines: Some((start, end)), times }
}

#[test]
fn the_arms_of_an_if_are_paired_what_sits_inside_one_is_drawn_under_it_and_the_code_after_a_loop_is_not() {
    let taken = [
        arm("for#0/body", 5, 20, 6),
        arm("for#0/body/if#0/then", 6, 8, 2),
        arm("for#0/body/if#0/else", 8, 10, 4),
        arm("for#0/body/if#0/then/if#0/then", 7, 7, 2),
        arm("for#0/after", 21, 22, 1),
    ];
    let never = [arm("for#0/body/if#0/then/if#0/else", 7, 7, 0), arm("while#0/body", 30, 31, 0)];
    assert_eq!(arm_tree(&taken, &never, None), ["for 5 ×6", "  if 6  then ×2  else ×4", "    in 6 then: if 7  then ×2  else ✗", "while 30 ✗"]);
}

#[test]
fn the_cases_of_a_switch_and_the_handlers_of_a_try_are_named_by_their_line_and_an_await_as_its_own() {
    let taken = [arm("switch#0/case#1", 12, 13, 3), arm("try#0/try", 20, 22, 1), arm("try#0/catch", 23, 24, 1), arm("await#0", 30, 30, 2)];
    let never = [arm("switch#0/default", 15, 16, 0), arm("try#0/finally", 25, 26, 0)];
    assert_eq!(arm_tree(&taken, &never, None), ["switch  case 12 ×3  default 15 ✗", "try  catch 23 ×1  finally 25 ✗", "await 30 ×2"]);
}

#[test]
fn an_arm_entered_at_an_earlier_step_is_marked_with_an_up_arrow_named_by_the_line_it_starts_on_there() {
    let taken = [arm("for#0/body/if#0/else", 8, 10, 1)];
    let never = [arm("for#0/body/if#0/then", 6, 8, 0)];
    let starts: FxHashMap<Rc<str>, u32> = [(Rc::from("for#0/body"), 5)].into_iter().collect();
    assert_eq!(arm_tree(&taken, &never, Some(&starts)), ["for 5 ↑", "  if 6  then ✗  else ×1"]);
}
