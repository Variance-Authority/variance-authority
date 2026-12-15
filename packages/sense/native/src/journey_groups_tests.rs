use super::*;
use crate::case_id::CaseIds;
use crate::journey_journal::{Test, FINISHED};
use crate::journey_compose::compose;
use crate::journey_compose::tests::{block as region, masks_of, masks_of_tests, module};

fn places(part: &JourneyPart) -> Vec<(&str, &str, u32)> {
    part.named.iter().map(|held| (held.kind.as_str(), held.function.as_deref().unwrap_or(""), held.line)).collect()
}

fn members(answer: &TestGroups) -> Vec<Vec<&str>> {
    answer.groups.iter().map(|group| group.names.iter().map(String::as_str).collect()).collect()
}

/// `f0`, `f1`, ... of one module, each function a line of its own, entered by the cases given.
fn functions(names: &[&str], file: impl Fn(usize) -> String, entered: &[&[u32]]) -> JourneyMasks {
    let mut blocks = vec![region("module", "", 1, entered.len() as u32)];
    blocks.extend((0..entered.len() as u32).map(|at| region("function", &format!("f{at}"), at + 1, at + 1)));
    let mut called: Vec<&[u32]> = vec![&[]];
    called.extend(entered);
    masks_of(names, file, &[module("src/f.ts", blocks)], &[&called])
}

#[test]
fn three_tests_of_one_setup_are_one_shared_part_and_three_parting_points() {
    let modules = [
        module("src/cart.ts", vec![region("module", "", 1, 30), region("function", "add", 1, 9), region("branch", "add", 3, 4), region("function", "remove", 11, 19), region("function", "clear", 21, 30)]),
        module("src/setup.ts", vec![region("module", "", 1, 9), region("function", "setup", 1, 9), region("branch", "setup", 2, 3)]),
    ];
    let entered: [&[&[u32]]; 2] = [&[&[], &[0], &[0], &[1], &[2]], &[&[], &[0, 1, 2], &[0, 1, 2]]];
    let mut masks = masks_of(&["adds", "removes", "clears"], |_| "cart.test.ts".to_owned(), &modules, &entered);
    let answer = grouped(&mut masks, "cart.test.ts").unwrap();
    assert_eq!((answer.cases, answer.tests, answer.idle, answer.folder, answer.grouped), (3, 3, 0, false, 3));
    // A branch of a function in the part is told by the function.
    let shared = answer.shared.as_ref().unwrap();
    assert_eq!((shared.regions, shared.places, places(shared)), (2, 1, vec![("function", "setup", 1)]));
    assert_eq!(members(&answer), vec![vec!["adds"], vec!["removes"], vec!["clears"]]);
    assert_eq!(
        answer.groups.iter().map(|group| (group.regions, group.beyond.regions, places(&group.beyond), group.without.regions)).collect::<Vec<_>>(),
        vec![(4, 2, vec![("function", "add", 1)], 0), (3, 1, vec![("function", "remove", 11)], 0), (3, 1, vec![("function", "clear", 21)], 0)]
    );
}

#[test]
fn a_group_is_the_same_regions_and_one_region_more_is_another() {
    // `one` and `two` run f0 and f1; `three` runs f0 alone; `four` runs f0, f1 and f2; `five` runs nothing.
    let mut masks = functions(&["two", "one", "three", "four", "five"], |_| "a.test.ts".to_owned(), &[&[0, 1, 2, 3], &[0, 1, 3], &[3]]);
    let answer = grouped(&mut masks, "a.test.ts").unwrap();
    assert_eq!((answer.tests, answer.idle, answer.grouped), (5, 1, 3));
    assert_eq!(members(&answer), vec![vec!["one", "two"], vec!["three"], vec!["four"]]);
    // Most of the four that ran code entered f0 and f1, so `three` parts by what it leaves out.
    assert_eq!(answer.shared.as_ref().unwrap().regions, 2);
    assert_eq!(answer.groups.iter().map(|group| (group.beyond.regions, places(&group.without))).collect::<Vec<_>>(), vec![(0, vec![]), (0, vec![("function", "f1", 2)]), (1, vec![])]);
}

#[test]
fn a_branch_of_a_shared_function_is_a_parting_point_of_its_own() {
    let modules = [module("src/a.ts", vec![region("module", "", 1, 9), region("function", "a", 1, 9), region("branch", "a", 3, 4)])];
    let mut masks = masks_of(&["plain", "branched"], |_| "a.test.ts".to_owned(), &modules, &[&[&[], &[0, 1], &[1]]]);
    let answer = grouped(&mut masks, "a.test.ts").unwrap();
    assert_eq!(answer.groups.iter().map(|group| places(&group.beyond)).collect::<Vec<_>>(), vec![vec![], vec![("branch", "a", 3)]]);
}

/// The cases of `a.test.ts` by project and title, each with the id a recording gives it.
fn titled(cases: &[(Option<&str>, &str)], entered: &[&[u32]]) -> JourneyMasks {
    let mut ids = CaseIds::default();
    let tests: Vec<Test> = cases
        .iter()
        .map(|&(project, name)| Test {
            id: ids.next("a.test.ts", name, project).unwrap(),
            file: "a.test.ts".to_owned(),
            name: name.to_owned(),
            project: project.map(str::to_owned),
            runner: None,
            settled: FINISHED,
            heard: None,
        })
        .collect();
    let blocks = (0..entered.len() as u32).map(|at| region("function", &format!("f{at}"), at + 1, at + 1)).collect();
    masks_of_tests(&tests, &[module("src/f.ts", blocks)], &[entered])
}

#[test]
fn a_test_two_projects_ran_is_one_test() {
    // `pays` ran f0 in three projects, and `refunds` ran f1 in one: neither is most of the two tests.
    let mut masks = titled(&[(Some("dom"), "pays"), (Some("edge"), "pays"), (Some("node"), "pays"), (Some("node"), "refunds")], &[&[0, 1, 2], &[3]]);
    let answer = grouped(&mut masks, "a.test.ts").unwrap();
    assert_eq!((answer.cases, answer.tests, answer.shared.as_ref().unwrap().regions), (4, 2, 0));
    assert_eq!(members(&answer), vec![vec!["pays"], vec!["refunds"]]);
    assert_eq!(answer.groups.iter().map(|group| group.tests).collect::<Vec<_>>(), vec![1, 1]);
}

#[test]
fn a_test_one_project_ran_code_for_is_not_idle() {
    let mut masks = titled(&[(Some("dom"), "pays"), (Some("node"), "pays"), (Some("node"), "waits")], &[&[0]]);
    for path in ["a.test.ts", "."] {
        let answer = grouped(&mut masks, path).unwrap();
        assert_eq!((answer.tests, answer.idle), (2, 1));
    }
}

#[test]
fn tests_that_share_a_title_are_each_a_test() {
    let mut masks = titled(&[(Some("dom"), "adds"), (Some("dom"), "adds"), (Some("dom"), "adds"), (Some("node"), "adds")], &[&[0, 1, 2, 3]]);
    let answer = grouped(&mut masks, "a.test.ts").unwrap();
    assert_eq!((answer.cases, answer.tests, answer.groups[0].tests), (4, 3, 3));
    assert_eq!(members(&answer), vec![vec!["adds", "adds#1", "adds#2"]]);
    // A name the groups print chooses that test.
    let asked = |masks: &mut JourneyMasks, name| compose(masks, "a.test.ts", Some(name)).unwrap().test.unwrap().case;
    assert_eq!((asked(&mut masks, "adds"), asked(&mut masks, "adds#1"), asked(&mut masks, "adds#2")), (0, 1, 2));
    let folder = grouped(&mut masks, ".").unwrap();
    assert_eq!((folder.tests, folder.files[0].tests, folder.files[0].largest), (3, 3, 3));
}

#[test]
fn a_folder_is_its_files_largest_group_first() {
    // Cases 0-1 in a.test.ts differ, 2-4 in b.test.ts are alike, 5 is elsewhere, and 6 in a.test.ts ran nothing.
    let file = |case: usize| ["t/a.test.ts", "t/a.test.ts", "t/b.test.ts", "t/b.test.ts", "t/b.test.ts", "tt/c.test.ts", "t/a.test.ts"][case].to_owned();
    let mut masks = functions(&["a", "b", "c", "d", "e", "f", "g"], file, &[&[0, 2, 3, 4, 5], &[1]]);
    let rows = |answer: &TestGroups| answer.files.iter().map(|held| (held.file.clone(), held.tests, held.groups, held.largest)).collect::<Vec<_>>();
    let answer = grouped(&mut masks, "t").unwrap();
    assert!(answer.folder && answer.groups.is_empty() && answer.shared.is_none());
    assert_eq!((answer.tests, answer.idle, answer.declared), (6, 1, 2));
    assert_eq!(rows(&answer), vec![("t/b.test.ts".to_owned(), 3, 1, 3), ("t/a.test.ts".to_owned(), 3, 2, 1)]);
    // The same regions in two files are two groups: `c.test.ts` ran what `b.test.ts` did.
    assert_eq!(grouped(&mut masks, ".").unwrap().declared, 3);
    assert_eq!(grouped(&mut masks, "u").unwrap().not_recorded.unwrap(), "The recording holds no test declared in u.");
}

#[test]
fn what_is_past_the_limit_is_counted() {
    let names: Vec<String> = (0..100).map(|at| format!("case {at:03}")).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    // Twenty tests alike, and eighty that each run a function of their own.
    let own: Vec<Vec<u32>> = std::iter::once((0..100).collect()).chain((20..100).map(|case| vec![case])).collect();
    let own: Vec<&[u32]> = own.iter().map(Vec::as_slice).collect();
    let answer = grouped(&mut functions(&names, |_| "a.test.ts".to_owned(), &own), "a.test.ts").unwrap();
    assert_eq!((answer.tests, answer.grouped, answer.groups.len()), (100, 81, LISTED));
    assert_eq!((answer.groups[0].tests, answer.groups[0].names.len()), (20, LISTED));
    let many = grouped(&mut functions(&names, |case| format!("t/{case:03}.test.ts"), &own), "t").unwrap();
    assert_eq!((many.declared, many.files.len()), (100, LISTED));
}
