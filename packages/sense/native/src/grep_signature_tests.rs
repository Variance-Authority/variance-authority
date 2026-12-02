use super::{folded_identifiers, Asked, Signature};

/// A fixed pseudo-random stream, the same on every run.
struct Stream(u64);

impl Stream {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn word(&mut self, letters: usize) -> String {
        (0..letters).map(|_| (b'a' + (self.next() % 26) as u8) as char).collect()
    }

    /// A file of `names` random identifiers, written in mixed notations.
    fn file(&mut self, names: usize) -> String {
        let mut text = String::new();
        for _ in 0..names {
            let first = { let letters = 3 + (self.next() % 6) as usize; self.word(letters) };
            let second = { let letters = 3 + (self.next() % 6) as usize; self.word(letters) };
            let name = match self.next() % 3 {
                0 => format!("{first}_{second}"),
                1 => format!("{first}{}{}", second[..1].to_uppercase(), &second[1..]),
                _ => format!("{}-{}", first.to_uppercase(), second.to_uppercase()),
            };
            text.push_str(&format!("const {name} = call({first});\n"));
        }
        text
    }
}

#[test]
fn folds_every_notation_of_a_name_to_one_spelling() {
    let folded: Vec<Vec<u8>> = folded_identifiers(b"LoadUser(id) ?? load_user_by_id + LOAD-USER; $x").collect();
    assert_eq!(folded, [&b"loaduser"[..], b"id", b"loaduserbyid", b"loaduser", b"x"]);
}

#[test]
fn passes_a_file_that_writes_the_name_in_any_notation() {
    let file = "export function page() {\n  return LoadUser(id) ?? load_user_by_id(id);\n}\n";
    let signature = Signature::of(file.as_bytes());
    assert!(Asked::new("loaduser", 0).passes(&signature));
    assert!(Asked::new("load user", 0).passes(&signature));
    assert!(Asked::new("loaduserbyid", 0).passes(&signature));
}

#[test]
fn passes_a_file_one_character_off_only_when_one_edit_is_asked() {
    let signature = Signature::of(b"const loadUsr = (key) => fetch(key);\n");
    assert!(Asked::new("loaduser", 1).passes(&signature));
    assert!(!Asked::new("loaduser", 0).passes(&signature));
}

#[test]
fn never_drops_a_file_that_holds_the_query_exactly_or_one_edit_off() {
    let mut stream = Stream(0x5eed);
    for _ in 0..300 {
        let mut file = stream.file(200);
        let query = { let letters = 6 + (stream.next() % 8) as usize; stream.word(letters) };
        let at = (stream.next() as usize) % query.len();
        let swap = if &query[at..=at] == "q" { "z" } else { "q" };
        let written = match stream.next() % 4 {
            0 => query.clone(),
            1 => format!("{}{}", &query[..at], &query[at + 1..]),
            2 => format!("{}x{}", &query[..at], &query[at..]),
            _ => format!("{}{swap}{}", &query[..at], &query[at + 1..]),
        };
        file.push_str(&format!("let {written}Value = 1;\n"));
        let signature = Signature::of(file.as_bytes());
        assert!(Asked::new(&query, 1).passes(&signature), "{query} written as {written}");
        if written == query {
            assert!(Asked::new(&query, 0).passes(&signature), "{query}");
        }
    }
}

#[test]
fn drops_most_files_that_do_not_hold_the_query() {
    let mut stream = Stream(0xfa1e);
    let (mut passed, mut asked) = (0, 0);
    for _ in 0..500 {
        let signature = Signature::of(stream.file(200).as_bytes());
        let query = stream.word(10);
        asked += 1;
        passed += usize::from(Asked::new(&query, 0).passes(&signature));
    }
    assert!(passed * 20 < asked, "{passed} of {asked} files passed a query none holds");
}

#[test]
fn passes_every_file_for_a_query_too_short_to_hold_a_run() {
    assert!(Asked::new("id", 0).passes(&Signature::of(b"nothing here")));
}

#[test]
fn counts_a_run_the_query_repeats_once() {
    // `abcabcabc` repeats `abc`; one edit off it still passes.
    let signature = Signature::of(b"const abcabXabc = 1;\n");
    assert!(Asked::new("abcabcabc", 1).passes(&signature));
}

/// Signature bytes over the files named one per line in `SIGNATURE_FILES`, from the repository root.
#[test]
#[ignore = "a measurement, run by hand"]
fn measures_signature_bytes() {
    let Ok(list) = std::env::var("SIGNATURE_FILES") else { return };
    let (mut files, mut text, mut bytes) = (0usize, 0usize, 0usize);
    for path in std::fs::read_to_string(list).unwrap().lines() {
        let Ok(read) = std::fs::read(path) else { continue };
        files += 1;
        text += read.len();
        bytes += Signature::of(&read).0.len() * 8;
    }
    eprintln!("{files} files, {text} bytes of text, {bytes} bytes of signature");
}
