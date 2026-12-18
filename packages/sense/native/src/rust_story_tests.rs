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

// An entry's line table names no column: the function is the one on its line by the name the executable gives it.
#[test]
fn an_entry_is_the_function_on_its_line_by_name_and_a_closure_the_one_it_was_not_written_in() {
    let (_root, places, file) = places();
    assert_eq!(named(&places, file, places.entered(file, 11, "toy::contains::h0123456789abcdef")).as_deref(), Some("contains"));
    assert_eq!(named(&places, file, places.entered(file, 15, "toy::contains::{closure#0}")).as_deref(), Some("contains/any.arg0"));
    // libtest's own closure around a test is written on the test's line, inside the test: no function of the file.
    assert_eq!(places.entered(file, 21, "toy::tests::at_8::{closure#0}"), None);
    assert_eq!(named(&places, file, places.entered(file, 21, "toy::tests::at_8")).as_deref(), Some("tests/at_8"));
    // `main`, which libtest generates on the crate's first line, is no function there.
    assert_eq!(places.entered(file, 1, "toy::main"), None);
}

#[test]
fn a_story_names_each_file_once_in_the_order_entered_and_its_family_by_the_first_function_below_the_test() {
    let (_root, places, file) = places();
    let ordinal = |name: &str, path: &str| {
        places.files[file].cut().unwrap().blocks.iter().position(|block| block.name == name && block.path == path).unwrap() as u32
    };
    let (test, grows, dedupe, round) = (ordinal("tests/at_8", "entry"), ordinal("tests/grows", "entry"), ordinal("dedupe", "entry"), ordinal("dedupe", "for#0/body"));
    // Guard 1 places nothing; the others place, as the tape numbers them from 1.
    let guards = vec![None, Some((file, test)), Some((file, grows)), Some((file, dedupe)), Some((file, round))];
    let bytes = places.story("/w/src/lib.rs", "tests::at_8", &guards, &[1, 2, 3, 4, 5, 1, 5]);
    let story = story_file::decode(&bytes).expect("a story");
    assert_eq!(story.rows, vec![(places.files[file].id().to_owned(), places.files[file].blocks())]);
    assert_eq!(story.visits, vec![test as i32, grows as i32, dedupe as i32, round as i32, round as i32]);
    assert_eq!(story.header["file"], "/w/src/lib.rs");
    assert_eq!(story.header["name"], "tests::at_8");
    assert_eq!(story.header["lines"], json!([[1, 20, 0]]));
}
