use super::places::*;
use super::told::*;
use super::*;
use serde_json::json;

const LIB: &str = "pub fn dedupe(items: &[u32]) -> Vec<u32> {
    let mut seen = Vec::new();
    for item in items {
        if !contains(&seen, *item) {
            seen.push(*item);
        }
    }
    seen
}

fn contains(
    seen: &[u32],
    item: u32,
) -> bool {
    seen.iter().any(|each| *each == item)
}

#[cfg(test)]
mod tests {
    fn grows(n: u32) { super::dedupe(&(0..n).collect::<Vec<_>>()); }
    #[test] fn at_8() { grows(8) }
}
";

fn places() -> (tempfile::TempDir, Places, usize) {
    let root = tempfile::tempdir().expect("a directory");
    std::fs::write(root.path().join("lib.rs"), LIB).expect("written");
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let file = places.file(&root.path().join("lib.rs")).expect("read");
    (root, places, file)
}

fn named(places: &Places, file: usize, ordinal: Option<u32>) -> Option<String> {
    ordinal.map(|ordinal| places.files[file].cut().unwrap().blocks[ordinal as usize].name.clone())
}

#[test]
fn the_table_reads_each_image_its_path_and_each_guard_with_its_entry_flag() {
    let mut bytes = Vec::new();
    for word in [0x1000u64, 2, 4] {
        bytes.extend(word.to_le_bytes());
    }
    // The path, padded to 8 bytes.
    bytes.extend(b"/a/b\0\0\0\0");
    for word in [0x1010u64, 1, 0x1020, 0] {
        bytes.extend(word.to_le_bytes());
    }
    let images = parse(&bytes).expect("parses");
    assert_eq!(images.len(), 1);
    assert_eq!(images[0].base, 0x1000);
    assert_eq!(images[0].path, PathBuf::from("/a/b"));
    assert_eq!(images[0].guards, vec![(0x1010, true), (0x1020, false)]);
    assert!(parse(&bytes[..30]).is_none());
}

// An entry's line table names no column: the function is the one on its line by the name the debug information gives it.
#[test]
fn an_entry_is_the_function_on_its_line_by_name_and_a_closure_the_one_it_was_not_written_in() {
    let (_root, places, file) = places();
    let entered = |line, own, symbol| named(&places, file, places.entered(file, line, own, symbol, None));
    assert_eq!(entered(11, "contains", "toy::contains::h0123456789abcdef").as_deref(), Some("contains"));
    assert_eq!(entered(15, "{closure#0}", "toy::contains::{{closure}}::h0123456789abcdef").as_deref(), Some("contains/any.arg0"));
    // libtest's own closure around a test is written on the test's line, inside the test: no function of the file.
    assert_eq!(entered(21, "{closure#0}", "toy::tests::at_8::{{closure}}"), None);
    assert_eq!(entered(21, "at_8", "toy::tests::at_8").as_deref(), Some("tests/at_8"));
    // `main`, which libtest generates on the crate's first line, is no function there.
    assert_eq!(entered(1, "main", "toy::main"), None);
}

fn ordinal(places: &Places, file: usize, name: &str, path: &str) -> u32 {
    places.files[file].cut().unwrap().blocks.iter().position(|block| block.name == name && block.path == path).unwrap() as u32
}

#[test]
fn a_block_is_placed_in_its_function_and_the_innermost_loop_body_of_that_function() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    // `seen.push` in the body, and the block that binds `item`, which runs once a round; the `for` itself outside it.
    assert_eq!(places.inside(file, 5, 13), Some(Place::Inside { file, function: dedupe, body: Some(round) }));
    assert_eq!(places.inside(file, 3, 9), Some(Place::Inside { file, function: dedupe, body: Some(round) }));
    assert_eq!(places.inside(file, 3, 5), Some(Place::Inside { file, function: dedupe, body: None }));
    assert_eq!(places.inside(file, 3, 17), Some(Place::Inside { file, function: dedupe, body: None }));
    let closure = ordinal(&places, file, "contains/any.arg0", "entry");
    assert_eq!(places.inside(file, 15, 28), Some(Place::Inside { file, function: closure, body: None }));
}

#[test]
fn a_story_names_each_file_once_in_the_order_entered_and_its_family_by_the_line_its_test_is_entered_at() {
    let (_root, places, file) = places();
    let (test, grows, dedupe, round) = (
        ordinal(&places, file, "tests/at_8", "entry"),
        ordinal(&places, file, "tests/grows", "entry"),
        ordinal(&places, file, "dedupe", "entry"),
        ordinal(&places, file, "dedupe", "for#0/body"),
    );
    let contains = ordinal(&places, file, "contains", "entry");
    let (outside, body) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    // Guard 1 places nothing; the others place, as the tape numbers them from 1. The `if` around `contains` branches,
    // so the body goes on after the call in a block of its own, and its branch is one more.
    let guards = vec![Place::Nowhere, Place::Entry(file, test), Place::Entry(file, grows), Place::Entry(file, dedupe), outside, body, Place::Entry(file, contains), body, body];
    // Two rounds through the `for`, a call to `contains` in each, the second taking the branch after it.
    // The test is guard 2, entered at line 21 after nothing the story keeps.
    let (header, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "tests::at_8", &guards, &[1, 2, 3, 4, 5, 6, 7, 8, 5, 6, 7, 8, 9, 5], Some((2, file, 21)));
    assert_eq!(header["rows"], json!([[places.files[file].id(), places.files[file].blocks()]]));
    assert_eq!(visits, [test, grows, dedupe, round, contains, round, contains].map(|ordinal| ordinal as i32).to_vec());
    assert_eq!(header["file"], "/w/src/lib.rs");
    assert_eq!(header["name"], "tests::at_8");
    assert_eq!(header["lines"], json!([[0, 21, 0]]));
    assert_eq!(header["body"], json!(crate::story_regions::path_of(places.files[file].id())));
    // Without the test's entry the story names no family.
    assert_eq!(told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "tests::at_8", &guards, &[3, 4], None).0.get("lines"), None);
}

// A crate's tests all tell of its root, and each is entered at a line of the file that holds it, as the line tables
// name both: two tests of different files entered at one line are two families, as two `it` bodies of different files
// are. A test a macro writes may enter at a guard no function of the cut holds; its file is still the line tables'.
#[test]
fn tests_of_different_files_entered_at_one_line_are_two_families() {
    let (root, mut places, file) = places();
    std::fs::write(root.path().join("other.rs"), LIB).expect("written");
    let other = places.file(&root.path().join("other.rs")).expect("read");
    let files: Vec<(&str, u32)> = places.files.iter().map(|file| (file.id(), file.blocks())).collect();
    let family = |at: usize| crate::story_regions::family(&told(&files, "/w/src/lib.rs", "tests::at_8", &[Place::Nowhere, Place::Nowhere], &[2], Some((2, at, 21))).0);
    let (one, two) = (family(file).expect("a family"), family(other).expect("a family"));
    assert_eq!((one.2, two.2), (21, 21));
    assert_ne!(one, two, "one line of two files read as one test body");
}

// A `loop` goes back to the top of its body with no block outside it between: a round is going back to the block it was first gone into by.
#[test]
fn a_round_that_comes_back_without_leaving_the_body_is_the_block_it_was_first_gone_into_by() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let body = Place::Inside { file, function: dedupe, body: Some(round) };
    let guards = vec![Place::Entry(file, dedupe), body, body];
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 3, 2, 3, 2], None);
    assert_eq!(visits, [dedupe, round, round, round].map(|ordinal| ordinal as i32).to_vec());
}

// A recursive call inside a body returns to it in a block that is not the one the body is gone into by: no round.
#[test]
fn a_call_that_returns_into_a_body_is_no_round_of_it() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, head, after) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) }, Place::Inside { file, function: dedupe, body: Some(round) });
    let guards = vec![Place::Entry(file, dedupe), outside, head, after, outside];
    // One round, a call to itself that runs none and leaves by the block after its `for`, and the rest of the round after it returns.
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 3, 1, 2, 5, 4, 2], None);
    assert_eq!(visits, [dedupe, round, dedupe].map(|ordinal| ordinal as i32).to_vec());
}

const CHAIN: &str = "pub fn twice(items: &[u32]) -> usize { items.iter().map(|x| x + 1).filter(|x| *x > 2).count() }\n";

// An entry names its line and no column: two closures on one line are told apart by the block that follows the entry.
#[test]
fn an_entry_is_the_function_its_next_block_is_in() {
    let root = tempfile::tempdir().expect("a directory");
    std::fs::write(root.path().join("chain.rs"), CHAIN).expect("written");
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let file = places.file(&root.path().join("chain.rs")).expect("read");
    let filter = ordinal(&places, file, "twice/filter.arg0", "entry");
    let next = Place::Inside { file, function: filter, body: None };
    let symbol = "chain::twice::{{closure}}";
    assert_eq!(named(&places, file, places.entered(file, 1, "{closure#1}", symbol, Some(next))).as_deref(), Some("twice/filter.arg0"));
    // A closure with no block after its entry, on a line with two, is the one its number names.
    assert_eq!(named(&places, file, places.entered(file, 1, "{closure#1}", symbol, None)).as_deref(), Some("twice/filter.arg0"));
}

#[test]
fn a_tape_ends_with_how_many_hits_its_limit_left_off_and_its_threads_crossed_or_is_lost() {
    let words = |words: &[u32]| words.iter().flat_map(|word| word.to_le_bytes()).collect::<Vec<u8>>();
    assert_eq!(ended(&words(&[3, 4, 0, 5, 0, 7, 0])), (vec![3, 4], Some((5, 7))));
    assert_eq!(ended(&words(&[3, 4])), (vec![3, 4], None));
}

// libtest names a test by its path inside its crate, and the crate's symbols prefix that path with the crate's name.
#[test]
fn a_test_is_entered_by_the_function_its_crate_and_path_name() {
    let named = [(1, "grows::other::tests::at_8", 0, 30), (2, "grows::tests::at_8", 1, 21), (3, "grows::math::adds", 0, 40)];
    assert_eq!(own_entry(&named, "grows", "tests::at_8"), Some((2, 1, 21)));
    // A function of the same path's end is no test of that name.
    assert_eq!(own_entry(&named, "grows", "adds"), None);
}

// A branch at the body's top makes each round start where that branch went: a round is a move into the body from the
// block it was first gone into from.
#[test]
fn a_round_that_takes_another_branch_into_the_body_is_one_more() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, inside) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    // The entry, the iterator's `next`, the block before the branch, then one branch of the body or the other.
    let guards = vec![Place::Entry(file, dedupe), outside, outside, inside, inside];
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 3, 4, 2, 3, 5, 2, 3, 4, 2, 3, 5, 2], None);
    assert_eq!(visits, [dedupe, round, round, round, round].map(|ordinal| ordinal as i32).to_vec());
}

// A generic function's copies are one function with guards of their own: each call's rounds are gone into from its
// own copy's block.
#[test]
fn a_call_of_another_copy_of_a_function_counts_its_rounds_from_its_own_blocks() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, inside) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    // Two copies: the entry, the iterator's `next` and the body of each.
    let guards = vec![Place::Entry(file, dedupe), outside, inside, Place::Entry(file, dedupe), outside, inside];
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 3, 2, 3, 2, 4, 5, 6, 5, 6, 5], None);
    assert_eq!(visits, [dedupe, round, round, dedupe, round, round].map(|ordinal| ordinal as i32).to_vec());
}

// A call the body makes before its first block runs blocks of another function: the block before a body's is the one
// its own function ran last, whatever it called.
#[test]
fn a_round_is_gone_into_from_its_own_function_whatever_the_round_called_first() {
    let (_root, places, file) = places();
    let (dedupe, round, contains) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"), ordinal(&places, file, "contains", "entry"));
    let (outside, inside, callee) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) }, Place::Inside { file, function: contains, body: None });
    let guards = vec![Place::Entry(file, dedupe), outside, inside, Place::Entry(file, contains), callee];
    // Three rounds: the first calls nothing, the second `contains` once, the third twice.
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 3, 2, 4, 5, 3, 2, 4, 5, 4, 5, 3, 2], None);
    assert_eq!(visits, [dedupe, round, contains, round, contains, contains, round].map(|ordinal| ordinal as i32).to_vec());
}

// rustc puts a closure's overflow check just past its last character, outside it: the block is the closure's, as the
// entry it follows in the table says, and the entry is the closure on its line by name.
#[test]
fn a_block_past_its_closure_is_the_closures_and_its_entry_is_the_closure_on_the_line() {
    let (_root, places, file) = places();
    let (contains, closure) = (ordinal(&places, file, "contains", "entry"), ordinal(&places, file, "contains/any.arg0", "entry"));
    let past = Place::Inside { file, function: contains, body: None };
    let symbol = "toy::contains::{{closure}}::h0123456789abcdef";
    assert_eq!(named(&places, file, places.entered(file, 15, "{closure#0}", symbol, Some(past))).as_deref(), Some("contains/any.arg0"));
    let mut placed = vec![Place::Entry(file, contains), past, Place::Entry(file, closure), past, past];
    owned(&mut placed, &[true, false, true, false, false], &[true, true, true, true, false]);
    // The closure's own block is its; one rustc wrote another function into keeps the place its line gives it.
    assert_eq!(placed, vec![Place::Entry(file, contains), past, Place::Entry(file, closure), Place::Inside { file, function: closure, body: None }, past]);
}

// Each thread's hits follow a word with its number: its order is read apart from the others', and follows theirs.
#[test]
fn each_threads_hits_are_told_apart_one_thread_after_another() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, inside) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    let guards = vec![Place::Entry(file, dedupe), outside, inside];
    // Two threads each enter `dedupe` and go round once, the second starting before the first goes round.
    let tape = [THREAD, 1, THREAD | 1, 1, THREAD, 2, 3, THREAD | 1, 2, 3, 2];
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &tape, None);
    assert_eq!(visits, [dedupe, round, dedupe, round].map(|ordinal| ordinal as i32).to_vec());
}

// The line tables name a binding inside the pattern, as `keep` in `&keep`: anywhere in the pattern is the body's.
#[test]
fn a_block_anywhere_in_a_for_pattern_is_the_bodys() {
    let root = tempfile::tempdir().expect("a directory");
    std::fs::write(root.path().join("flag.rs"), "fn f(v: &[bool]) { for &keep in v { if !keep { continue; } } }\n").expect("written");
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let file = places.file(&root.path().join("flag.rs")).expect("read");
    let (f, round) = (ordinal(&places, file, "f", "entry"), ordinal(&places, file, "f", "for#0/body"));
    assert_eq!(places.inside(file, 1, 26), Some(Place::Inside { file, function: f, body: Some(round) }));
    assert_eq!(places.inside(file, 1, 34), Some(Place::Inside { file, function: f, body: None }));
}

// rustc numbers a function's closures in the order they are written, `{closure#N}`, under the function or
// closure they are written in: the number names the closure on a line of several, though no block of its own follows.
#[test]
fn a_closure_is_the_one_its_number_names_under_the_function_it_is_written_in() {
    let root = tempfile::tempdir().expect("a directory");
    let source = "fn f(v: &[u32]) -> usize {\n    v.iter().map(|x| x + 1).filter(|x| *x > 1).count()\n}\nfn g(v: &[u32]) -> usize {\n    v.iter().filter(|x| v.iter().any(|y| y == *x)).count()\n}\n";
    std::fs::write(root.path().join("c.rs"), source).expect("written");
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let file = places.file(&root.path().join("c.rs")).expect("read");
    // The debug information names the closure by its number; a legacy symbol says only how deep it is.
    let entered = |line, own, symbol| named(&places, file, places.entered(file, line, own, symbol, None));
    assert_eq!(entered(2, "{closure#0}", "c::f::{{closure}}").as_deref(), Some("f/map.arg0"));
    assert_eq!(entered(2, "{closure#1}", "c::f::{{closure}}").as_deref(), Some("f/filter.arg0"));
    assert_eq!(entered(5, "{closure#0}", "c::g::{{closure}}").as_deref(), Some("g/filter.arg0"));
    assert_eq!(entered(5, "{closure#0}", "c::g::{{closure}}::{{closure}}").as_deref(), Some("g/filter.arg0/any.arg0"));
}

// A `while let` binds its pattern once a round, as a `for` does.
#[test]
fn a_block_in_a_while_let_pattern_is_the_bodys() {
    let root = tempfile::tempdir().expect("a directory");
    std::fs::write(root.path().join("w.rs"), "fn f(mut v: Vec<u32>) { while let Some(x) = v.pop() { drop(x); } }\n").expect("written");
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let file = places.file(&root.path().join("w.rs")).expect("read");
    let (f, round) = (ordinal(&places, file, "f", "entry"), ordinal(&places, file, "f", "while#0/body"));
    assert_eq!(places.inside(file, 1, 40), Some(Place::Inside { file, function: f, body: Some(round) }));
    assert_eq!(places.inside(file, 1, 47), Some(Place::Inside { file, function: f, body: None }));
}

// A hit on a guard the table does not hold, or in an image it could not read, is work the story cannot tell.
#[test]
fn a_hit_the_table_cannot_place_is_untaped() {
    let (_root, places, file) = places();
    let entry = Place::Entry(file, ordinal(&places, file, "dedupe", "entry"));
    let (header, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &[Place::Nowhere, entry, Place::Unread], &[1, 2, 3, 9], None);
    assert_eq!((header["untaped"].clone(), visits.len()), (json!(2), 1));
}

// A `loop` has no block of its own before each round: its first round is gone into from wherever the call came from,
// and the rest come back from its body. Each call learns its own first round.
#[test]
fn a_call_that_goes_into_a_loop_from_another_block_counts_its_first_round() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, inside) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    // The entry, one branch before the loop or the other, then the body's two blocks.
    let guards = vec![Place::Entry(file, dedupe), outside, outside, inside, inside];
    let (_, visits) = told(&places.files.iter().map(|file| (file.id(), file.blocks())).collect::<Vec<_>>(), "/w/src/lib.rs", "t", &guards, &[1, 2, 4, 5, 4, 5, 1, 3, 4, 5, 4, 5], None);
    assert_eq!(visits, [dedupe, round, round, dedupe, round, round].map(|ordinal| ordinal as i32).to_vec());
}

// A build without debug information names no line for any guard: its guards are unread, not outside the checkout,
// so the story is not taken for whole.
#[test]
fn an_image_without_debug_information_leaves_its_guards_unread() {
    let root = tempfile::tempdir().expect("a directory");
    std::fs::write(root.path().join("main.rs"), "fn main() { println!(\"{}\", std::env::args().count()); }\n").expect("written");
    let binary = root.path().join("main");
    let built = std::process::Command::new(std::env::var("RUSTC").unwrap_or_else(|_| "rustc".into()))
        .args(["-C", "debuginfo=0", "-C", "strip=debuginfo", "-o"])
        .arg(&binary)
        .arg(root.path().join("main.rs"))
        .status()
        .expect("rustc ran");
    assert!(built.success());
    let mut places = Places { root: root.path().to_owned(), files: Vec::new(), read: HashMap::new(), images: HashMap::new() };
    let image = Image { base: 0, path: binary, guards: vec![(0x1000, true), (0x1008, false)] };
    assert_eq!(places.image(&image).places, vec![Place::Unread, Place::Unread]);
}
