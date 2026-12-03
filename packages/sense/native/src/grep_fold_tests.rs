//! The name asked and the matcher: no line that holds a name folded, or one
//! edit off, is ruled out by its file's signature or missed by the matcher, and
//! no other line is found.

use grep_searcher::{sinks::Bytes, Searcher};

use super::{nearest_end, Folded};
use crate::grep_signatures::{fold, probes, run, signature, BITS_PER_RUN};

/// A deterministic generator, so a failure names its seed and repeats.
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn below(&mut self, bound: usize) -> usize {
        (self.next() % bound as u64) as usize
    }

    fn letter(&mut self) -> u8 {
        b'a' + self.below(26) as u8
    }
}

/// An identifier of a few words, in one of the notations code writes them in.
fn identifier(random: &mut Random) -> String {
    let words: Vec<String> = (0..1 + random.below(4)).map(|_| (0..2 + random.below(7)).map(|_| random.letter() as char).collect()).collect();
    match random.below(4) {
        0 => words.join("_"),
        1 => words.iter().map(|word| word.to_uppercase()).collect::<Vec<_>>().join("_"),
        2 => words.join("-"),
        _ => words
            .iter()
            .enumerate()
            .map(|(at, word)| if at == 0 { word.clone() } else { word[..1].to_uppercase() + &word[1..] })
            .collect(),
    }
}

/// `text` with one edit at a random place: a letter changed, dropped, added, or two beside each other swapped.
fn edited(random: &mut Random, text: &[u8]) -> Vec<u8> {
    let mut out = text.to_vec();
    let at = random.below(text.len());
    match random.below(4) {
        0 => out[at] = random.letter(),
        1 => {
            out.remove(at);
        }
        2 => out.insert(random.below(text.len() + 1), random.letter()),
        _ if at + 1 < text.len() => out.swap(at, at + 1),
        _ => out[at] = random.letter(),
    }
    out
}

/// A file of lines of identifiers and punctuation, and its lines folded.
fn source(random: &mut Random) -> (Vec<u8>, Vec<Vec<u8>>) {
    let lines: Vec<String> = (0..1 + random.below(30))
        .map(|_| (0..1 + random.below(6)).map(|_| identifier(random)).collect::<Vec<_>>().join(["(", " = ", ".", ", ", " "][random.below(5)]))
        .collect();
    let text = lines.join("\n");
    let folded = lines.iter().map(|line| fold(line.as_bytes())).collect();
    (text.into_bytes(), folded)
}

/// The lines ripgrep's searcher finds with the matcher, numbered from one,
/// each with whether it holds the name only an edit off.
fn lines(folded: &Folded, bytes: &[u8]) -> Vec<(u64, bool)> {
    let mut found = Vec::new();
    let sink = Bytes(|number, line| {
        found.push((number, folded.edited(line)));
        Ok(true)
    });
    Searcher::new().search_slice(folded, bytes, sink).unwrap();
    found
}

#[test]
fn a_name_folds_through_every_notation_and_a_pattern_is_not_one() {
    for query in ["loaduser", "LoadUser", "load_user", "LOAD-USER", "load user"] {
        assert!(Folded::of(query).is_some(), "{query}");
    }
    for query in ["load.*user", "^load", "load$", "(load)", "a|b", "", " _- "] {
        assert!(Folded::of(query).is_none(), "{query}");
    }
}

#[test]
fn a_name_held_folded_or_one_edit_off_is_never_ruled_out_or_missed() {
    let mut asked = [0usize; 2];
    for seed in 1..=400u64 {
        let mut random = Random(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let (bytes, folded_lines) = source(&mut random);
        let signed = signature(&bytes);
        let row = random.below(folded_lines.len());
        let line = &folded_lines[row];
        if line.len() < 5 {
            continue;
        }
        let length = 5 + random.below((line.len() - 5).min(10) + 1);
        let start = random.below(line.len() - length + 1);
        let held = &line[start..start + length];
        let changed = edited(&mut random, held);
        for (query, edits) in [(held.to_vec(), 0), (changed, 1)] {
            let text = String::from_utf8(query).unwrap();
            let Some(folded) = Folded::of(&text) else { continue };
            // One edit off a word under five letters is not asked for.
            if edits == 1 && text.len() < 5 {
                continue;
            }
            assert!(folded.passes(&signed), "seed {seed}: the signature ruled out `{text}`, held on line {}", row + 1);
            let found = lines(&folded, &bytes);
            assert!(found.iter().any(|(number, _)| *number as usize == row + 1), "seed {seed}: `{text}` missed on line {}: {found:?}", row + 1);
            asked[edits] += 1;
        }
    }
    assert!(asked[0] > 200 && asked[1] > 200, "too few names asked to say anything: {asked:?}");
}

/// A signature as its definition reads: each distinct run of each folded line, set by its probes.
fn by_definition(bytes: &[u8]) -> Vec<u32> {
    let mut runs: Vec<u32> = fold(bytes).split(|&byte| byte == b'\n').flat_map(|line| line.windows(3).map(run).collect::<Vec<_>>()).collect();
    runs.sort_unstable();
    runs.dedup();
    let mut words = vec![0u32; (runs.len() * BITS_PER_RUN).div_ceil(32)];
    let bits = words.len() * 32;
    for bit in runs.into_iter().flat_map(|key| probes(key, bits)) {
        words[bit / 32] |= 1 << (bit % 32);
    }
    words
}

#[test]
fn a_signature_holds_each_run_of_each_line_once_and_none_across_a_break() {
    assert!(signature(b"lo\nad\n").is_empty(), "no line holds three letters");
    assert_eq!(signature(b"Load-User\r\n"), by_definition(b"loaduser"));
    for seed in 1..=200u64 {
        let mut random = Random(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let (bytes, _) = source(&mut random);
        assert_eq!(signature(&bytes), by_definition(&bytes), "seed {seed}");
    }
}

#[test]
fn a_signature_rules_out_a_name_its_file_cannot_hold() {
    let signed = signature(b"export const saveOrder = 1;\n");
    assert!(!Folded::of("loaduser").unwrap().passes(&signed));
    assert!(Folded::of("saveorder").unwrap().passes(&signed));
    assert!(Folded::of("saev_order").unwrap().passes(&signed), "a swap is one edit");
    assert!(!Folded::of("loaduser").unwrap().passes(&signature(b"")), "an empty file holds no name");
}

#[test]
fn a_word_one_edit_off_needs_all_but_four_of_its_runs_beside_a_whole_half() {
    let half = signature(b"const loadus = 1;\n");
    assert!(Folded::of("loadus").unwrap().passes(&half), "the half is held");
    assert!(!Folded::of("loaduserbyid").unwrap().passes(&half), "one edit spoils four runs at most, and the half holds four of ten");
    assert!(Folded::of("loaduserbyid").unwrap().passes(&signature(b"loadUsrById(id);\n")), "a dropped letter keeps the rest");
}

#[test]
fn a_name_asks_something_of_a_signature_only_where_one_can_rule_it_out() {
    for query in ["loaduser", "load", "loadusr", "ab loaduser"] {
        let folded = Folded::of(query).unwrap();
        assert!(folded.asks(), "{query}");
        assert!(!folded.passes(&signature(b"")), "{query}: an empty file rules it out");
    }
    for query in ["files", "loadus", "ab", "ab cd"] {
        let folded = Folded::of(query).unwrap();
        assert!(!folded.asks(), "{query}");
        assert!(folded.passes(&signature(b"")), "{query}: no file rules it out");
    }
}

/// The fewest edits — a change, a drop, an add, a swap of neighbours — that turn `word` into a part of `text` ending at `end`.
fn naive(word: &[u8], text: &[u8], end: usize) -> usize {
    (0..=end).map(|start| distance(word, &text[start..end])).min().unwrap()
}

/// Optimal string alignment distance, by the table.
fn distance(left: &[u8], right: &[u8]) -> usize {
    let mut table = vec![vec![0usize; right.len() + 1]; left.len() + 1];
    for (i, row) in table.iter_mut().enumerate() {
        row[0] = i;
    }
    for j in 0..=right.len() {
        table[0][j] = j;
    }
    for i in 1..=left.len() {
        for j in 1..=right.len() {
            let cost = usize::from(left[i - 1] != right[j - 1]);
            let mut best = (table[i - 1][j] + 1).min(table[i][j - 1] + 1).min(table[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && left[i - 1] == right[j - 2] && left[i - 2] == right[j - 1] {
                best = best.min(table[i - 2][j - 2] + 1);
            }
            table[i][j] = best;
        }
    }
    table[left.len()][right.len()]
}

#[test]
fn the_nearest_end_is_the_first_a_table_of_every_start_finds() {
    for seed in 1..=2_000u64 {
        let mut random = Random(seed.wrapping_mul(0xbf58_476d_1ce4_e5b9) | 1);
        let alphabet = 2 + random.below(3);
        let pick = |count: usize, random: &mut Random| -> Vec<u8> { (0..count).map(|_| b'a' + random.below(alphabet) as u8).collect() };
        let word = pick(1 + random.below(7), &mut random);
        let text = pick(random.below(14), &mut random);
        for edits in 0..=1 {
            let expected = (0..=text.len()).find(|&end| naive(&word, &text, end) <= edits);
            assert_eq!(nearest_end(&word, &text, edits), expected, "seed {seed}: {word:?} in {text:?} within {edits}");
        }
    }
}

#[test]
fn a_letter_outside_ascii_breaks_a_name_and_never_joins_its_neighbours() {
    let find = |query: &str, text: &[u8]| lines(&Folded::of(query).unwrap(), text);
    assert_eq!(find("abcd", "const abécd = 1;\n".as_bytes()), [], "a word under five letters is matched whole");
    assert_eq!(find("nave", "const naïve = 2;\n".as_bytes()), []);
    assert_eq!(find("wxyzwxyz", "const q = wxyz中wxyz;\n".as_bytes()), [(1, true)], "the letters around it are a letter apart");
    assert_eq!(find("wxyzwxyz", "const q = wxyz_wxyz;\n".as_bytes()), [(1, false)]);
    assert!(Folded::of("naïve").is_none(), "a name holding a letter outside ASCII is no name folded");
    let signed = signature("const q = wxyz中wxyz;\n".as_bytes());
    assert!(Folded::of("wxyzwxyz").unwrap().passes(&signed));
    assert!(!Folded::of("zwxy").unwrap().passes(&signature("wxyz中wxyz\n".as_bytes())), "no run spans the break");
}

#[test]
fn the_matcher_finds_every_line_of_a_text_longer_than_its_first_block() {
    let mut text = Vec::new();
    for at in 1..=3_000 {
        text.extend_from_slice(if at % 1_000 == 0 { b"loadUser(id);\n" } else { b"const other = 1;\n" });
    }
    text.extend_from_slice(b"load_usr(id)");
    let found = lines(&Folded::of("loaduser").unwrap(), &text);
    assert_eq!(found, [(1_000, false), (2_000, false), (3_000, false), (3_001, true)]);
}

/// Whether a folded line holds the words in order, each within its edits, by trying every part of it.
fn holds_in_order(words: &[(Vec<u8>, usize)], line: &[u8], from: usize) -> bool {
    let Some(((word, edits), rest)) = words.split_first() else { return true };
    (from..=line.len()).any(|start| (start..=line.len()).any(|end| distance(word, &line[start..end]) <= *edits && holds_in_order(rest, line, end)))
}

#[test]
fn a_name_of_several_words_is_found_on_exactly_the_lines_that_hold_it() {
    let mut asked = 0;
    for (alphabet, seeds) in [(&b"abcde"[..], 3_000u64), (&b"abcdefghijklmnopqrstuvwxyz0123456789"[..], 1_500)] {
        for seed in 1..=seeds {
            let mut random = Random(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
            let letter = |random: &mut Random| alphabet[random.below(alphabet.len())];
            let mut text = Vec::new();
            let count = 1 + random.below(4);
            for at in 0..count {
                for _ in 0..random.below(40) {
                    match random.below(12) {
                        0..7 => text.push(letter(&mut random)),
                        7 => text.push(b'_'),
                        8 => text.push(letter(&mut random).to_ascii_uppercase()),
                        9 => text.push(b' '),
                        10 => text.extend_from_slice("é".as_bytes()),
                        _ => text.push(letter(&mut random)),
                    }
                }
                if at + 1 < count {
                    text.extend_from_slice(if random.below(3) == 0 { b"\r\n" } else { b"\n" });
                }
            }
            let folded_lines: Vec<Vec<u8>> = fold(&text).split(|&byte| byte == b'\n').map(<[u8]>::to_vec).collect();
            let mut query = String::new();
            for at in 0..1 + random.below(3) {
                if at > 0 {
                    query.push(' ');
                }
                let length = 2 + random.below(14);
                let line = &folded_lines[random.below(folded_lines.len())];
                let mut word: Vec<u8> = if line.len() >= length && random.below(3) != 0 {
                    let start = random.below(line.len() - length + 1);
                    line[start..start + length].iter().map(|&byte| if byte == b' ' { b'_' } else { byte }).collect()
                } else {
                    (0..length).map(|_| letter(&mut random)).collect()
                };
                match random.below(5) {
                    0 if word.len() > 1 => {
                        let at = random.below(word.len() - 1);
                        word.swap(at, at + 1);
                    }
                    1 => {
                        let at = random.below(word.len());
                        word[at] = letter(&mut random);
                    }
                    2 if word.len() > 1 => {
                        word.remove(random.below(word.len()));
                    }
                    3 => word.insert(random.below(word.len() + 1), letter(&mut random)),
                    _ => {}
                }
                if random.below(4) == 0 && word.len() > 2 {
                    word.insert(1 + random.below(word.len() - 1), b'_');
                }
                query.push_str(std::str::from_utf8(&word).unwrap());
            }
            let Some(folded) = Folded::of(&query) else { continue };
            let words: Vec<(Vec<u8>, usize)> = query.split(' ').map(|word| fold(word.as_bytes())).filter(|word| !word.is_empty()).map(|word| (word.clone(), usize::from(word.len() >= super::LOOSE_FROM))).collect();
            let truth: Vec<u64> = (1..).zip(&folded_lines).filter(|(_, line)| holds_in_order(&words, line, 0)).map(|(number, _)| number).collect();
            let found: Vec<u64> = lines(&folded, &text).into_iter().map(|(number, _)| number).collect();
            let shown = String::from_utf8_lossy(&text);
            assert_eq!(found, truth, "seed {seed}: `{query}` in {shown:?}");
            if !truth.is_empty() {
                asked += 1;
                assert!(folded.passes(&signature(&text)), "seed {seed}: the signature ruled out `{query}` in {shown:?}");
            }
        }
    }
    assert!(asked > 400, "too few names held to say anything: {asked}");
}

#[test]
fn a_line_of_many_anchors_is_matched_whole_and_every_line_holding_the_name_is_found() {
    // Each `load` of the crowd is an anchor of `loaduser` asked one letter off, and no name starts at one.
    let crowded = "load ".repeat(2_000);
    let text = format!("{crowded}\n{crowded}load_usr(id)\nloadUser(id); {crowded}\n{crowded}\nx = loadUser;\n");
    assert_eq!(lines(&Folded::of("loaduser").unwrap(), text.as_bytes()), [(2, true), (3, false), (5, false)]);
}
