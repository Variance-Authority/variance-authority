use super::*;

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
    // `seen.push` in the body, the `for` itself outside it.
    assert_eq!(places.inside(file, 5, 13), Some(Place::Inside { file, function: dedupe, body: Some(round) }));
    assert_eq!(places.inside(file, 3, 9), Some(Place::Inside { file, function: dedupe, body: None }));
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
    let (header, visits) = places.told("/w/src/lib.rs", "tests::at_8", &guards, &[1, 2, 3, 4, 5, 6, 7, 8, 5, 6, 7, 8, 9, 5], Some((2, 21)));
    assert_eq!(header["rows"], json!([[places.files[file].id(), places.files[file].blocks()]]));
    assert_eq!(visits, [test, grows, dedupe, round, contains, round, contains].map(|ordinal| ordinal as i32).to_vec());
    assert_eq!(header["file"], "/w/src/lib.rs");
    assert_eq!(header["name"], "tests::at_8");
    assert_eq!(header["lines"], json!([[0, 21, 0]]));
    // Without the test's entry the story names no family.
    assert_eq!(places.told("/w/src/lib.rs", "tests::at_8", &guards, &[3, 4], None).0.get("lines"), None);
}

// A `loop` goes back to the top of its body with no block outside it between: a round is going back to the block it was first gone into by.
#[test]
fn a_round_that_comes_back_without_leaving_the_body_is_the_block_it_was_first_gone_into_by() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let body = Place::Inside { file, function: dedupe, body: Some(round) };
    let guards = vec![Place::Entry(file, dedupe), body, body];
    let (_, visits) = places.told("/w/src/lib.rs", "t", &guards, &[1, 2, 3, 2, 3, 2], None);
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
    let (_, visits) = places.told("/w/src/lib.rs", "t", &guards, &[1, 2, 3, 1, 2, 5, 4, 2], None);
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
    // A closure with no block after its entry, on a line with two, is no function it can name.
    assert_eq!(places.entered(file, 1, "{closure#1}", symbol, None), None);
}

#[test]
fn a_tape_ends_with_how_many_hits_its_limit_left_off_or_is_lost() {
    let words = |words: &[u32]| words.iter().flat_map(|word| word.to_le_bytes()).collect::<Vec<u8>>();
    assert_eq!(ended(&words(&[3, 4, 0, 5, 0])), (vec![3, 4], Some(5)));
    assert_eq!(ended(&words(&[3, 4])), (vec![3, 4], None));
}

// libtest names a test by its path inside its crate, and the crate's symbols prefix that path with the crate's name.
#[test]
fn a_test_is_entered_by_the_function_its_crate_and_path_name() {
    let named = [(1, "grows::other::tests::at_8", 30), (2, "grows::tests::at_8", 21), (3, "grows::math::adds", 40)];
    assert_eq!(own_entry(&named, "grows", "tests::at_8"), Some((2, 21)));
    // A function of the same path's end is no test of that name.
    assert_eq!(own_entry(&named, "grows", "adds"), None);
}

// A `for` binds its item in a block outside its body, and a branch at the body's top makes each round start where
// that branch went: a round is a move into the body from the block it was first gone into from.
#[test]
fn a_round_that_takes_another_branch_into_the_body_is_one_more() {
    let (_root, places, file) = places();
    let (dedupe, round) = (ordinal(&places, file, "dedupe", "entry"), ordinal(&places, file, "dedupe", "for#0/body"));
    let (outside, inside) = (Place::Inside { file, function: dedupe, body: None }, Place::Inside { file, function: dedupe, body: Some(round) });
    // The entry, the iterator's `next`, the item's binding, then one branch of the body or the other.
    let guards = vec![Place::Entry(file, dedupe), outside, outside, inside, inside];
    let (_, visits) = places.told("/w/src/lib.rs", "t", &guards, &[1, 2, 3, 4, 2, 3, 5, 2, 3, 4, 2, 3, 5, 2], None);
    assert_eq!(visits, [dedupe, round, round, round, round].map(|ordinal| ordinal as i32).to_vec());
}
