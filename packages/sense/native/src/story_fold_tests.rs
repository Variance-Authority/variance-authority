use super::*;

/// A route in one line: `a (b c)` is `a`, then `b c` again and again.
fn drawn(steps: &[Step<(String, u64)>]) -> String {
    steps.iter().map(|step| match step { Step::Token((at, _)) => at.clone(), Step::Repeat(body, _) => format!("({})", drawn(body)) }).collect::<Vec<_>>().join(" ")
}

fn shapes_of(route: &[String]) -> Vec<u32> {
    let mut ids: FxHashMap<&str, u32> = FxHashMap::default();
    route.iter().map(|at| { let next = ids.len() as u32; *ids.entry(at).or_insert(next) }).collect()
}

fn added_up(kept: (String, u64), folded: (String, u64)) -> (String, u64) {
    (kept.0, kept.1 + folded.1)
}

fn folded(route: &[String]) -> (Vec<Step<(String, u64)>>, usize) {
    fold_counted(route.iter().map(|at| (at.clone(), 1)).collect(), shapes_of(route), &added_up)
}

fn fold(route: &str) -> String {
    drawn(&folded(&route.split(' ').map(str::to_owned).collect::<Vec<_>>()).0)
}

#[test]
fn a_folded_route_draws_each_loop_once_inside_out_and_keeps_different_passes_apart() {
    assert_eq!(fold("a b c b c b c d"), "a (b c) d");
    assert_eq!(fold("a b c c c b c b c c d"), "a (b (c)) d");
    assert_eq!(fold("a b c a b d"), "a b c a b d");
    assert_eq!(fold("a b c"), "a b c");
    assert_eq!(fold("a a b a a a b"), "((a) b)");
    let body = (0..=PERIOD).map(|at| format!("s{at}")).collect::<Vec<_>>().join(" ");
    assert_eq!(fold(&format!("{body} {body}")), format!("{body} {body}"));
}

#[test]
fn a_fold_counts_how_many_times_each_loop_went_round_in_all_and_adds_the_passes() {
    let route: Vec<String> = "a a b a a a b".split(' ').map(str::to_owned).collect();
    let token = |at: &str, times| Step::Token((at.to_owned(), times));
    assert_eq!(folded(&route).0, vec![Step::Repeat(vec![Step::Repeat(vec![token("a", 5)], 5), token("b", 2)], 2)]);
}

#[test]
fn a_fold_folds_tokens_by_the_shape_the_caller_gives_and_the_first_stands_for_the_rest() {
    let steps = fold_steps(vec![("a", 1), ("a", 2)], vec![0, 0], &|kept, _| kept);
    assert_eq!(steps, vec![Step::Repeat(vec![Step::Token(("a", 1))], 2)]);
}

/// The rule as the module states it, pass by pass: every repeat one step long across the whole route, then two, and so
/// on, starting again from one whenever anything folded.
fn folded_pass_by_pass(route: &[String]) -> Vec<Step<(String, u64)>> {
    fn shape(step: &Step<(String, u64)>) -> String {
        match step {
            Step::Token((at, _)) => at.clone(),
            Step::Repeat(body, _) if body.len() == 1 => shape(&body[0]),
            Step::Repeat(body, _) => format!("({})", body.iter().map(shape).collect::<Vec<_>>().join(" ")),
        }
    }
    let mut steps: Vec<Step<(String, u64)>> = route.iter().map(|at| Step::Token((at.clone(), 1))).collect();
    let mut period = 1;
    while period <= PERIOD {
        let shapes: Vec<String> = steps.iter().map(shape).collect();
        let mut out = Vec::new();
        let mut at = 0;
        while at < steps.len() {
            let pass = |times: usize| shapes[at + times * period..(at + (times + 1) * period).min(shapes.len())].join("|");
            let mut times = 1;
            while at + (times + 1) * period <= steps.len() && pass(times) == pass(0) {
                times += 1;
            }
            if times < 2 {
                out.push(steps[at].clone());
                at += 1;
                continue;
            }
            let mut body: Vec<_> = steps[at..at + period].to_vec();
            for pass in 1..times {
                body = body.into_iter().enumerate().map(|(offset, step)| added(step, steps[at + pass * period + offset].clone(), &added_up)).collect();
            }
            out.push(if body.len() == 1 && matches!(body[0], Step::Repeat(..)) { body.pop().unwrap() } else { Step::Repeat(body, times as u64) });
            at += times * period;
        }
        if out.len() == steps.len() {
            period += 1;
            continue;
        }
        steps = out;
        period = 1;
    }
    steps
}

fn random(seed: u64) -> impl FnMut(u64) -> usize {
    let mut state = seed;
    move |bound| {
        state = (state * 1103515245 + 12345) % 2147483648;
        (state % bound) as usize
    }
}

fn route_of(seed: u64, length: usize) -> Vec<String> {
    let mut next = random(seed);
    let mut route = Vec::new();
    while route.len() < length {
        let body: Vec<String> = (0..1 + next(4)).map(|_| "abcde"[next(5)..].chars().next().unwrap().to_string()).collect();
        for _ in 0..1 + next(4) {
            route.extend(body.iter().cloned());
        }
    }
    route
}

fn loops_apart(seed: u64) -> Vec<String> {
    let mut next = random(seed);
    let mut route = Vec::new();
    let blocks = 1 + next(4);
    for _ in 0..blocks {
        let inner: Vec<String> = (0..3 + next(5)).map(|_| "abcdef"[next(6)..].chars().next().unwrap().to_string()).collect();
        for _ in 0..2 + next(3) {
            for _ in 0..2 + next(3) {
                route.extend(inner.iter().cloned());
            }
            route.push("x".to_owned());
        }
        for _ in 0..next(3) {
            route.push("abcdefx"[next(7)..].chars().next().unwrap().to_string());
        }
    }
    route
}

fn nested_loops(rows: usize) -> Vec<String> {
    let mut route = Vec::new();
    for body in 2..=33 {
        for row in 0..rows {
            route.extend((1..body).map(|at| format!("s{body}.{at}")));
            route.extend((0..=row % 3).map(|_| format!("t{body}")));
        }
    }
    route
}

#[test]
fn a_fold_draws_every_route_as_the_rule_does_pass_by_pass() {
    for seed in 1..=300 {
        let route = route_of(seed, 40 + (seed as usize % 120));
        assert_eq!(folded(&route).0, folded_pass_by_pass(&route), "{}", route.join(" "));
    }
    let apart: Vec<String> = "abcabcqdefdefydefdefyghighi".chars().map(String::from).collect();
    assert_eq!(folded(&apart).0, folded_pass_by_pass(&apart));
    for seed in 1..=300 {
        let route = loops_apart(seed);
        assert_eq!(folded(&route).0, folded_pass_by_pass(&route), "{}", route.join(" "));
    }
    let nested = nested_loops(12);
    assert_eq!(folded(&nested).0, folded_pass_by_pass(&nested));
}

#[test]
fn a_fold_compares_each_step_a_bounded_number_of_times_however_many_loops_fold_in_turn() {
    let route = nested_loops(500);
    let (_, compared) = folded(&route);
    assert!((compared as f64) / (route.len() as f64) < (PERIOD + 8) as f64, "{compared}");
}
