//! The length of a story: an answer is kept under the limit by listing fewer lines said, by a coarser level, or by
//! cutting the files or packages it lists, and `--whole` alone goes past it.

// compass: variance-authority.reach.story

use super::*;
use crate::story_answer_fixtures::*;
use crate::story_fold::Step;

const LIMIT: usize = 5000;

/// The length JavaScript gives a string: its UTF-16 code units.
fn length(text: &str) -> usize {
    text.encode_utf16().count()
}

/// A route through `steps`, its files in the order first reached, with `said` said before the first step of both
/// parts.
fn limited(steps: Vec<Step<Stop>>, said: &[String]) -> Route {
    let mut files: Vec<String> = Vec::new();
    for each in &steps {
        if let Step::Token(Stop::Place { place, .. }) = each {
            if !files.iter().any(|file| **file == *place.file) {
                files.push(place.file.to_string());
            }
        }
    }
    let mut route = route(Vec::new(), steps, &files.iter().map(String::as_str).collect::<Vec<_>>(), 0);
    let said: Vec<Rc<str>> = said.iter().map(|line| Rc::from(line.as_str())).collect();
    route.opening_before = said.clone();
    route.opening_route = said;
    route
}

/// As long a line as a story keeps.
fn line(at: usize) -> String {
    format!("{:x<240}", format!("{at} "))
}

fn lines_said(count: usize) -> Vec<String> {
    (0..count).map(line).collect()
}

fn in_one_file(count: u32) -> Vec<Step<Stop>> {
    (0..count).map(|at| self::at("src/a.ts", &format!("part{at}"), at + 1, at + 1)).collect()
}

/// `count` steps, each a function `run` in a file of its own named by `file`.
fn each_in_own_file(count: usize, file: impl Fn(usize) -> String) -> Vec<Step<Stop>> {
    (0..count).map(|at| self::at(&file(at), "run", 1, 1)).collect()
}

#[test]
fn counts_the_header_and_the_key_so_fewer_lines_said_before_the_first_step_are_listed_and_the_route_stays() {
    let quiet = told(&limited(in_one_file(100), &[]), asked());
    assert!(quiet.contains("  key  step   one function"), "{quiet}");
    assert!(length(&quiet) < LIMIT);

    let said = told(&limited(in_one_file(100), &lines_said(5)), asked());
    assert!(length(&said) < LIMIT);
    assert!(said.contains("    » and 2 more lines\n"), "{said}");
    assert!(said.contains("  100  part99  "), "{said}");
}

#[test]
fn counts_the_key_so_a_route_that_fits_only_without_it_is_drawn_coarser() {
    let texts: Vec<String> = (0..14).map(|at| told(&limited(in_one_file(100 + at * 10), &[]), asked())).collect();
    assert!(texts.iter().map(|text| length(text)).max().unwrap() < LIMIT);
    assert!(!texts[0].contains("  drawn by "));
    assert!(texts[13].contains("  drawn by "));
}

#[test]
fn says_how_long_the_whole_answer_would_be_one_level_down() {
    let mut steps = in_one_file(100);
    steps.extend(in_one_file(100));
    let twice = limited(steps, &[]);
    let text = told(&twice, asked());
    let size: usize = text
        .split("by every step it would be ")
        .nth(1)
        .and_then(|rest| rest.split(" characters").next())
        .and_then(|digits| digits.parse().ok())
        .unwrap_or_else(|| panic!("no size in:\n{text}"));
    assert_eq!(size, length(&told(&twice, StoryAsked { whole: Some(true), ..asked() })));
}

#[test]
fn draws_the_steps_asked_for_with_around_whatever_was_said_before_the_first_step() {
    let handed: Vec<String> = (0..5).map(|at| format!("handed {}", line(at)).chars().take(240).collect()).collect();
    let said: Vec<String> = lines_said(5).into_iter().chain(handed).collect();
    let text = told(&limited(in_one_file(1000), &said), StoryAsked { around: Some(500.0), ..asked() });
    assert!(length(&text) < LIMIT);
    for at in [497, 500, 503] {
        let drawn = lines(&text).into_iter().any(|row| {
            let rest = row.trim_start_matches(' ');
            rest.len() < row.len() && rest.strip_prefix(&at.to_string()).and_then(|rest| rest.trim_start_matches(' ').strip_prefix(&format!("part{} ", at - 1))).is_some()
        });
        assert!(drawn, "no step {at} in:\n{text}");
    }
    let more = lines(&text).into_iter().any(|row| {
        row.strip_prefix("    » and ")
            .and_then(|rest| rest.strip_suffix(" more lines"))
            .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit()))
    });
    assert!(more, "{text}");
}

#[test]
fn cuts_the_files_when_no_level_fits_and_counts_those_it_left_out() {
    let text = told(&limited(each_in_own_file(400, |at| format!("src/feature/part{at}.ts")), &[]), asked());
    assert!(length(&text) < LIMIT);
    let shown = lines(&text).into_iter().filter(|row| row.starts_with("  src/feature/")).count();
    assert!(shown > 100, "{text}");
    assert!(text.contains(&format!("\n  … and {} more files\n", 400 - shown)), "{text}");
}

#[test]
fn cuts_the_packages_when_no_level_fits_and_counts_those_it_left_out() {
    let route = limited(each_in_own_file(200, |at| format!("packages/part{at}/index.ts")), &[]);
    let homes = (0..200).map(|at| (Rc::from(format!("packages/part{at}/index.ts")), Rc::from(format!("@acme/part{at}")))).collect();
    let text = told_with(&route, &asked(), &homes, None).unwrap();
    assert!(length(&text) < LIMIT);
    let shown = lines(&text).into_iter().filter(|row| row.starts_with("  @acme/")).count();
    assert!(shown > 50, "{text}");
    assert!(text.contains(&format!("\n  … and {} more packages\n", 200 - shown)), "{text}");
}

#[test]
fn keeps_the_only_file_when_the_name_of_the_test_is_as_long_as_the_limit_and_counts_none_left_out() {
    let name = "n".repeat(LIMIT);
    let mut route = limited(in_one_file(3), &[]);
    route.name = name.clone();
    let text = told(&route, asked());
    assert!(text.contains(&name));
    let only = lines(&text).into_iter().any(|row| {
        row.strip_prefix("  src/a.ts").is_some_and(|rest| rest.starts_with(' ') && rest.trim_start_matches(' ') == "steps 1-3")
    });
    assert!(only, "{text}");
    assert!(!text.contains("… and"), "{text}");
}

#[test]
fn says_the_test_ran_no_instrumented_code_when_its_route_has_no_step() {
    let text = told(&limited(Vec::new(), &[]), asked());
    assert!(text.contains("\n\n  the test ran no instrumented code\n"), "{text}");
}

#[test]
fn prints_every_step_with_whole_at_any_length_with_the_lines_said_before_the_first_one() {
    let text = told(&limited(in_one_file(400), &lines_said(5)), StoryAsked { whole: Some(true), ..asked() });
    assert!(length(&text) > LIMIT);
    assert!(text.contains("part399"));
    assert!(!text.contains("more"));
    assert!(text.contains(&format!("» {}\n", line(4))));
}
