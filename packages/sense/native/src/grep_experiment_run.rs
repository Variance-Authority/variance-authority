// compass: variance-authority.report.agent-surface

//! The grep filter experiment's filters, matchers and measures. Run by hand:
//! `GREP_EXPERIMENT=<root> cargo test --release grep_experiment -- --ignored --nocapture`.

use std::collections::{hash_map::DefaultHasher, HashSet};
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::time::{Duration, Instant};

use rayon::prelude::*;

use super::{corpus, fold, holds, words_of, File, Query};

/// Two probe positions for one key, from one mixed hash (the protocol's `tri8` hash).
fn probes(key: u64, bits: usize) -> [usize; 2] {
    let mut hash = key.wrapping_add(0x9e37_79b9_7f4a_7c15);
    hash = (hash ^ (hash >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    hash = (hash ^ (hash >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    hash ^= hash >> 31;
    let (first, step) = (hash as u32 as usize, (hash >> 32) as usize | 1);
    [first % bits, first.wrapping_add(step) % bits]
}

struct Bloom(Vec<u64>);

impl Bloom {
    fn sized(keys: usize, bits_per_key: usize) -> Self {
        Bloom(vec![0; (keys * bits_per_key).div_ceil(64).max(1).next_power_of_two()])
    }
    fn insert(&mut self, key: u64) {
        let bits = self.0.len() * 64;
        for p in probes(key, bits) { self.0[p / 64] |= 1 << (p % 64) }
    }
    fn holds(&self, key: u64) -> bool {
        let bits = self.0.len() * 64;
        probes(key, bits).iter().all(|&p| self.0[p / 64] & (1 << (p % 64)) != 0)
    }
}

fn gram(run: &[u8]) -> u64 {
    u64::from(run[0]) << 16 | u64::from(run[1]) << 8 | u64::from(run[2])
}

/// The distinct trigrams along each folded line.
fn grams(folded: &[u8]) -> Vec<u64> {
    let mut grams: Vec<u64> = folded.split(|&b| b == b'\n').flat_map(|line| line.windows(3).map(gram)).collect();
    grams.sort_unstable();
    grams.dedup();
    grams
}

fn word_key(word: &[u8]) -> u64 {
    let mut hasher = DefaultHasher::new();
    word.hash(&mut hasher);
    hasher.finish()
}

/// The whole folded identifiers and their words in `text`.
fn whole_words(text: &[u8]) -> Vec<u64> {
    let mut keys = HashSet::new();
    for identifier in text.split(|b| !(b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'$'))).filter(|i| !i.is_empty()) {
        let folded: Vec<u8> = identifier.iter().filter(|b| b.is_ascii_alphanumeric()).map(u8::to_ascii_lowercase).collect();
        if folded.is_empty() { continue }
        keys.insert(word_key(&folded));
        for word in words_of(identifier) { keys.insert(word_key(word.as_bytes())); }
    }
    keys.into_iter().collect()
}

#[derive(Clone, Copy, PartialEq)]
enum Model { None, Tri8, Tri4, TriFixed, TriDir, Words }

const MODELS: [(Model, &str); 6] = [(Model::None, "none"), (Model::Tri8, "tri8"), (Model::Tri4, "tri4"), (Model::TriFixed, "tri-fixed"), (Model::TriDir, "tri-dir"), (Model::Words, "words")];

/// A built filter: one Bloom per file, or per directory.
struct Filter { model: Model, blooms: Vec<Bloom> }

fn build(model: Model, files: &[File], dirs: usize) -> Filter {
    let per_file = |file: &File| -> Bloom {
        match model {
            Model::Words => { let keys = whole_words(&file.text); let mut b = Bloom::sized(keys.len(), 8); keys.into_iter().for_each(|k| b.insert(k)); b }
            _ => {
                let keys = grams(&fold(&file.text));
                let mut b = match model { Model::Tri4 => Bloom::sized(keys.len(), 4), Model::TriFixed => Bloom(vec![0; 64]), _ => Bloom::sized(keys.len(), 8) };
                keys.into_iter().for_each(|k| b.insert(k));
                b
            }
        }
    };
    let blooms = match model {
        Model::None => Vec::new(),
        Model::TriDir => {
            let per: Vec<Vec<u64>> = files.par_iter().map(|f| grams(&fold(&f.text))).collect();
            let mut by_dir: Vec<Vec<u64>> = vec![Vec::new(); dirs];
            for (file, g) in files.iter().zip(per) { by_dir[file.dir].extend(g) }
            by_dir.into_par_iter().map(|mut g| { g.sort_unstable(); g.dedup(); let mut b = Bloom::sized(g.len(), 8); g.into_iter().for_each(|k| b.insert(k)); b }).collect()
        }
        _ => files.par_iter().map(per_file).collect(),
    };
    Filter { model, blooms }
}

impl Filter {
    fn bytes(&self) -> usize { self.blooms.iter().map(|b| b.0.len() * 8).sum() }

    fn passes_bloom(&self, bloom: &Bloom, query: &Query) -> bool {
        query.words.iter().zip(&query.edits).all(|(word, &edits)| {
            if word.len() < 3 { return true }
            if self.model == Model::Words { return bloom.holds(word_key(word)) }
            let mut g: Vec<u64> = word.windows(3).map(gram).collect();
            g.sort_unstable();
            g.dedup();
            let need = g.len().saturating_sub(3 * edits);
            need == 0 || g.iter().filter(|&&k| bloom.holds(k)).count() >= need
        })
    }

    /// The files this filter passes for `query`.
    fn pass(&self, files: &[File], query: &Query) -> Vec<bool> {
        match self.model {
            Model::None => vec![true; files.len()],
            Model::TriDir => { let dirs: Vec<bool> = self.blooms.iter().map(|b| self.passes_bloom(b, query)).collect(); files.iter().map(|f| dirs[f.dir]).collect() }
            _ => self.blooms.par_iter().map(|b| self.passes_bloom(b, query)).collect(),
        }
    }
}

fn median(mut times: Vec<Duration>) -> Duration {
    times.sort();
    times[times.len() / 2]
}

fn ms(d: Duration) -> f64 { d.as_secs_f64() * 1000.0 }

/// Read from disk and match the files `passed` lets through; the matching files.
fn read_and_match(root: &Path, files: &[File], passed: &[bool], query: &Query) -> usize {
    files.par_iter().zip(passed).filter(|(_, &p)| p).filter(|(f, _)| std::fs::read(root.join(&f.path)).is_ok_and(|t| holds(&fold(&t), query))).count()
}

/// A ripgrep pattern for `query`, as the protocol writes it.
fn rg_pattern(query: &Query) -> String {
    let spell = |w: &[u8]| w.iter().map(|&b| regex::escape(&(b as char).to_string())).collect::<Vec<_>>().join("[_$-]?");
    let word = |w: &Vec<u8>, edits: usize| {
        if edits == 0 { return spell(w) }
        let mut alts = Vec::new();
        for at in 0..w.len() {
            alts.push(spell(&[&w[..at], &w[at + 1..]].concat()));
            alts.push(format!("{}[_$-]?.[_$-]?{}", spell(&w[..at]), spell(&w[at + 1..])));
            alts.push(format!("{}[_$-]?.[_$-]?{}", spell(&w[..at]), spell(&w[at..])));
        }
        alts.push(format!("{}[_$-]?.", spell(w)));
        format!("(?:{})", alts.join("|"))
    };
    format!("(?i){}", query.words.iter().zip(&query.edits).map(|(w, &e)| word(w, e)).collect::<Vec<_>>().join(".*?"))
}

/// The files `grep-searcher` finds a line of with the generated pattern, as `ask grep`'s engine reads them.
fn rg_files(files: &[File], query: &Query) -> Vec<bool> {
    use grep_regex::RegexMatcherBuilder;
    use grep_searcher::{sinks::Lossy, BinaryDetection, SearcherBuilder};
    // Built as `help_grep.rs` builds `ask grep`'s matcher and searcher.
    let matcher = RegexMatcherBuilder::new().multi_line(true).line_terminator(Some(b'\n')).ban_byte(Some(b'\0')).build(&rg_pattern(query)).expect("pattern");
    files.par_iter().map(|f| {
        let mut found = false;
        let mut searcher = SearcherBuilder::new().line_number(true).binary_detection(BinaryDetection::quit(b'\0')).build();
        let searched = searcher.search_slice(&matcher, &f.text, Lossy(|_, _| { found = true; Ok(false) }));
        searched.expect("search");
        found
    }).collect()
}

fn frizbee_files(files: &[File], query: &Query) -> Vec<bool> {
    use neo_frizbee::{Config, Matcher};
    files.par_iter().map(|f| {
        let owned: Vec<String> = f.text.split(|&b| b == b'\n').map(|l| String::from_utf8_lossy(l).into_owned()).collect();
        let lines: Vec<&str> = owned.iter().map(String::as_str).collect();
        let mut matcher = Matcher::from_query(&query.text, &Config::default());
        !matcher.match_list(&lines).is_empty()
    }).collect()
}

fn compare(name: &str, got: &[bool], truth: &[bool]) -> (usize, usize) {
    let missed = got.iter().zip(truth).filter(|(g, t)| **t && !**g).count();
    let extra = got.iter().zip(truth).filter(|(g, t)| **g && !**t).count();
    let _ = name;
    (missed, extra)
}

#[test]
#[ignore = "a measurement, run by hand"]
fn grep_experiment() {
    let Ok(root) = std::env::var("GREP_EXPERIMENT") else { return };
    let root = Path::new(&root);
    let threads = rayon::current_num_threads();
    let head = std::process::Command::new("git").arg("-C").arg(root).args(["rev-parse", "HEAD"]).output().unwrap();
    let load = std::process::Command::new("uptime").output().unwrap();
    let harness = std::process::Command::new("git").args(["rev-parse", "HEAD"]).output().unwrap();
    println!("harness {}", String::from_utf8_lossy(&harness.stdout).trim());
    println!("corpus {} at {} on {threads} threads; {}", root.display(), String::from_utf8_lossy(&head.stdout).trim(), String::from_utf8_lossy(&load.stdout).trim());
    let (files, dirs) = corpus(root);
    let text: usize = files.iter().map(|f| f.text.len()).sum();
    println!("files {} dirs {dirs} text {text}", files.len());
    let queries = super::queries(&files);
    let folded: Vec<Vec<u8>> = files.par_iter().map(|f| fold(&f.text)).collect();
    let truth: Vec<Vec<bool>> = queries.iter().map(|q| folded.par_iter().map(|f| holds(f, q)).collect()).collect();
    drop(folded);
    for (q, t) in queries.iter().zip(&truth) { println!("query\t{}\t{}\t{}", q.form, q.text, t.iter().filter(|&&b| b).count()) }

    let only: Option<String> = std::env::var("GREP_EXPERIMENT_MODELS").ok();
    for (model, name) in MODELS {
        if only.as_ref().is_some_and(|o| !o.split(',').any(|m| m == name)) { continue }
        let built_all = median((0..3).map(|_| { let s = Instant::now(); let _ = build(model, &files, dirs); s.elapsed() }).collect());
        let one = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap();
        let built_one = one.install(|| { let s = Instant::now(); let _ = build(model, &files, dirs); s.elapsed() });
        let filter = build(model, &files, dirs);
        println!("model\t{name}\tbytes {}\tshare {:.4}\tbuild_all_ms {:.0}\tbuild_one_ms {:.0}", filter.bytes(), filter.bytes() as f64 / text as f64, ms(built_all), ms(built_one));
        for (query, truth) in queries.iter().zip(&truth) {
            let filter_time = median((0..3).map(|_| { let s = Instant::now(); let _ = filter.pass(&files, query); s.elapsed() }).collect());
            let passed = filter.pass(&files, query);
            let (missed, _) = compare(name, &passed, truth);
            let held = truth.iter().filter(|&&t| t).count();
            let passing = passed.iter().filter(|&&p| p).count();
            let end = median((0..3).map(|_| { let s = Instant::now(); let p = filter.pass(&files, query); let _ = read_and_match(root, &files, &p, query); s.elapsed() }).collect());
            println!("run\t{name}\t{}\t{}\theld {held}\tmissed {missed}\tpassed {passing}\tfilter_ms {:.2}\tend_ms {:.1}", query.form, query.text, ms(filter_time), ms(end));
        }
    }
    if only.as_ref().is_none_or(|o| o.split(',').any(|m| m == "matchers")) {
        let load = std::process::Command::new("uptime").output().unwrap();
        println!("matchers start; {}", String::from_utf8_lossy(&load.stdout).trim());
        let lines: usize = files.iter().map(|f| f.text.split(|&b| b == b'\n').count()).sum();
        println!("lines {lines}");
        for (query, truth) in queries.iter().zip(&truth) {
            let timed = |run: &dyn Fn() -> Vec<bool>| -> (Vec<bool>, f64) {
                let mut got = Vec::new();
                let time = median((0..3).map(|_| { let s = Instant::now(); got = run(); s.elapsed() }).collect());
                (got, ms(time))
            };
            let (rg, rg_ms) = timed(&|| rg_files(&files, query));
            let (fz, fz_ms) = timed(&|| frizbee_files(&files, query));
            let (_, folded_ms) = timed(&|| files.par_iter().map(|f| holds(&fold(&f.text), query)).collect());
            let (rg_missed, rg_extra) = compare("rg", &rg, truth);
            let (fz_missed, fz_extra) = compare("frizbee", &fz, truth);
            println!("matcher\t{}\t{}\tfolded_ms {folded_ms:.0}\trg_ms {rg_ms:.0}\trg_missed {rg_missed}\trg_extra {rg_extra}\tfrizbee_ms {fz_ms:.0}\tfrizbee_missed {fz_missed}\tfrizbee_extra {fz_extra}", query.form, query.text);
        }
    }
}

/// Levenshtein distance from `word` to the nearest substring of `text`, by the full table.
fn nearest(word: &[u8], text: &[u8]) -> usize {
    let mut row: Vec<usize> = vec![0; text.len() + 1];
    for (i, &w) in word.iter().enumerate() {
        let mut next = vec![i + 1; text.len() + 1];
        for (j, &t) in text.iter().enumerate() {
            next[j + 1] = (row[j + 1] + 1).min(next[j] + 1).min(row[j] + usize::from(w != t));
        }
        row = next;
    }
    row.into_iter().min().unwrap()
}

#[test]
fn first_end_finds_a_word_exactly_when_the_full_table_does() {
    let mut stream = super::Stream(0xab1e);
    for _ in 0..2000 {
        let pick = |stream: &mut super::Stream, n: usize| -> Vec<u8> { (0..n).map(|_| b"abcd"[(stream.next() % 4) as usize]).collect() };
        let word = { let n = 2 + (stream.next() % 9) as usize; pick(&mut stream, n) };
        let text = { let n = (stream.next() % 30) as usize; pick(&mut stream, n) };
        for edits in [0, 1] {
            assert_eq!(super::first_end(&word, &text, edits).is_some(), nearest(&word, &text) <= edits, "{word:?} in {text:?} at {edits}");
        }
    }
}

#[test]
fn rg_finds_a_name_written_in_another_notation() {
    let file = File { path: String::new(), dir: 0, text: b"const x = 1;\nreturn LoadUser(id);\n".to_vec() };
    let query = super::Query { form: "exact", text: "loaduser".into(), words: vec![b"loaduser".to_vec()], edits: vec![0] };
    eprintln!("{}", rg_pattern(&query));
    assert_eq!(rg_files(&[file], &query), [true]);
}
