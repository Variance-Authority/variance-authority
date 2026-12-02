//! Folding, the signature and the matcher: no line that holds a name folded,
//! or one edit off, is ruled out by its file's signature or missed by the matcher.

use super::{fold, nearest_end, probes, run, signature, Folded, BITS_PER_RUN};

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

#[test]
fn folding_keeps_letters_lowercased_digits_and_line_breaks_alone() {
    assert_eq!(fold(b"LoadUser(id);\nload_user_by_id-2 $x\r\n"), b"loaduserid\nloaduserbyid2x\n");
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
        let (bytes, lines) = source(&mut random);
        let signed = signature(&bytes);
        let row = random.below(lines.len());
        let line = &lines[row];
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
            let found = folded.lines(&bytes);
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
