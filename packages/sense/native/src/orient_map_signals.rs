//! Three signals, each able to propose a group of packages on its own: where a
//! package sits (every directory above it), what it is called (a leading run
//! of the words in its name, or one word anywhere in it), and how it is used
//! (the communities it is taken with, the package that takes most of it, the
//! shape of what it offers, whether only tests take it, whether the manifests
//! take it for development). The fold (`orient_map_tree.rs`) scores every
//! proposal on all three, so a part says which signals agree with it.

// compass: variance-authority.reach.relations

use std::collections::{HashMap, HashSet};
use std::hash::Hash;

use regex::Regex;

use crate::louvain::louvain;
use crate::orient_map_read::Read;

pub(crate) struct Signals {
    /// The packages the map folds, in name order: every nested one, and the
    /// root's beside them when it holds source and declares no workspaces.
    /// Everything below is indexed by position in it.
    pub packages: Vec<u32>,
    /// The words of each name, less its scope and a house prefix most carry.
    pub tokens: Vec<Vec<String>>,
    /// Each signal's keys per package: where, named, used.
    pub keys: [Vec<Vec<String>>; 3],
    /// Connections weighted by how much of each end they are.
    pub wedges: Vec<(usize, usize, f64)>,
    /// What the manifests take only for development.
    pub development: HashSet<usize>,
}

/// A package's name as words: no ` (directory)`, no scope, lower case. A name
/// made of its folder (`package_owners.rs`) has none: where it sits is a signal of its own.
fn raw(name: &str) -> Vec<String> {
    if crate::package_owners::by_folder(name) {
        return Vec::new();
    }
    let name = name.find(" (").filter(|_| name.ends_with(')')).map_or(name, |at| &name[..at]);
    let name = match name.strip_prefix('@').and_then(|rest| rest.split_once('/')) {
        Some((_, rest)) => rest,
        None => name,
    };
    name.to_lowercase().split(['-', '_', '.', '/']).filter(|word| !word.is_empty()).map(str::to_owned).collect()
}

/// A symbol's name as words: `AssigneeField` is `assignee field`.
pub(crate) struct Words(Regex, Regex, Regex);

impl Words {
    pub fn new() -> Words {
        let pattern = |text: &str| Regex::new(text).expect("the pattern is fixed");
        Words(pattern("([a-z0-9])([A-Z])"), pattern("([A-Z]+)([A-Z][a-z])"), pattern("[^a-z0-9]+"))
    }

    pub fn of(&self, name: &str) -> Vec<String> {
        let spaced = self.0.replace_all(name, "$1 $2");
        let spaced = self.1.replace_all(&spaced, "$1 $2").to_lowercase();
        self.2.split(&spaced).filter(|word| !word.is_empty()).map(str::to_owned).collect()
    }
}

pub(crate) fn signals(read: &Read, workspaces: bool) -> Signals {
    let nested = |at: u32| !read.packages[at as usize].directory.is_empty();
    let all = 0..read.packages.len() as u32;
    let root_joins = !workspaces && all.clone().any(nested);
    let packages: Vec<u32> = all.filter(|&at| nested(at) || (root_joins && read.source[at as usize] > 0)).collect();
    let n = packages.len();
    let at: HashMap<u32, usize> = packages.iter().enumerate().map(|(i, &p)| (p, i)).collect();
    let name = |i: usize| read.packages[packages[i] as usize].name.as_str();

    // ---------- what it is called ----------
    let raws: Vec<Vec<String>> = (0..n).map(|i| raw(name(i))).collect();
    let house = commonest(raws.iter().filter_map(|words| words.first().map(String::as_str)));
    let house = house.filter(|&(_, count)| count as f64 > 0.3 * n as f64).map(|(word, _)| word.to_owned());
    let tokens: Vec<Vec<String>> = raws
        .iter()
        .map(|words| match &house {
            Some(house) if words.len() > 1 && &words[0] == house => words[1..].to_vec(),
            _ => words.clone(),
        })
        .collect();
    // A word ending names across many stems says what a package is (types,
    // mocks, server), not which part of the product it belongs to.
    let mut after: HashMap<&str, HashSet<String>> = HashMap::new();
    for words in &tokens {
        for i in 1..words.len() {
            after.entry(&words[i]).or_default().insert(words[..i].join("-"));
        }
    }
    let role: HashSet<&str> = after.iter().filter(|(_, stems)| stems.len() >= 8).map(|(word, _)| *word).collect();
    let named: Vec<Vec<String>> = tokens
        .iter()
        .map(|words| {
            let mut keys: Vec<String> = (1..=words.len()).map(|k| format!("{}-*", words[..k].join("-"))).collect();
            keys.extend(words.iter().filter(|word| !role.contains(word.as_str()) && word.len() > 1).map(|word| format!("*{word}*")));
            unique(keys)
        })
        .collect();

    // ---------- where it sits ----------
    let place: Vec<Vec<String>> = (0..n)
        .map(|i| {
            let segments: Vec<&str> = read.packages[packages[i] as usize].directory.split('/').filter(|part| !part.is_empty()).collect();
            (1..=segments.len()).map(|k| segments[..k].join("/")).collect()
        })
        .collect();

    // ---------- how it is used ----------
    let (mut into, mut out) = (vec![0u32; n], vec![0u32; n]);
    let mut from: Vec<Vec<(usize, u32)>> = vec![Vec::new(); n];
    let mut seen_order: Vec<usize> = Vec::new();
    for &(a, b, files) in &read.edges {
        let (Some(&a), Some(&b)) = (at.get(&a), at.get(&b)) else { continue };
        into[b] += files;
        out[a] += files;
        if from[b].is_empty() {
            seen_order.push(b);
        }
        from[b].push((a, files));
    }
    // Taken mainly by one package: a registry and its entries.
    let main: Vec<Option<usize>> = (0..n)
        .map(|b| {
            let top = from[b].iter().copied().min_by(|x, y| y.1.cmp(&x.1).then_with(|| crate::order::code_unit(name(x.0), name(y.0))))?;
            (top.1 as f64 >= 0.5 * into[b] as f64).then_some(top.0)
        })
        .collect();
    let mut wedges: Vec<(usize, usize, f64)> = Vec::new();
    for &b in &seen_order {
        for &(a, files) in &from[b] {
            wedges.push((a, b, files as f64 / (out[a] as f64 * into[b] as f64).sqrt()));
        }
    }
    let passes = louvain(n, &wedges);
    let words = Words::new();
    let offers: Vec<Option<String>> = (0..n)
        .map(|i| {
            let head = &read.head[packages[i] as usize];
            if head.is_empty() {
                return None;
            }
            let own: HashSet<String> = tokens[i].iter().flat_map(|token| words.of(token)).collect();
            let shown = head.iter().map(|name| match name.as_str() {
                "*" | "default" => name.clone(),
                _ => {
                    let rest: Vec<String> = words.of(name).into_iter().filter(|word| !own.contains(word)).collect();
                    if rest.is_empty() { "(its own name)".to_owned() } else { rest.join("-") }
                }
            });
            let mut shown = unique(shown.collect());
            shown.sort_by(|a, b| crate::order::code_unit(a, b));
            Some(shown.join(" | "))
        })
        .collect();
    let development: HashSet<usize> =
        (0..n).filter(|&i| read.develops.contains(name(i)) && !read.depends.contains(name(i))).collect();
    let used: Vec<Vec<String>> = (0..n)
        .map(|i| {
            let mut keys: Vec<String> = passes.iter().enumerate().map(|(k, pass)| format!("together {k}:{}", pass[i])).collect();
            if let Some(main) = main[i] {
                keys.push(format!("taken by:{}", name(main)));
            }
            if let Some(offers) = &offers[i] {
                keys.push(format!("offers:{offers}"));
            }
            let (tests, shipped) = (read.tested[packages[i] as usize], into[i]);
            if (tests > 0 && tests >= 4 * shipped) || (read.source[packages[i] as usize] == 0 && tests + shipped == 0) {
                keys.push("only tests take it".to_owned());
            }
            if development.contains(&i) {
                keys.push("for development".to_owned());
            }
            keys
        })
        .collect();
    Signals { packages, tokens, keys: [place, named, used], wedges, development }
}

/// The word met most often and how often, the earliest met of a tie.
fn commonest<Word: Copy + Eq + Hash>(words: impl Iterator<Item = Word>) -> Option<(Word, usize)> {
    let mut place: HashMap<Word, usize> = HashMap::new();
    let mut met: Vec<(Word, usize)> = Vec::new();
    for word in words {
        let at = *place.entry(word).or_insert(met.len());
        if at == met.len() {
            met.push((word, 0));
        }
        met[at].1 += 1;
    }
    met.into_iter().reduce(|best, next| if next.1 > best.1 { next } else { best })
}

/// `values` without repeats, in the order first seen.
fn unique(values: Vec<String>) -> Vec<String> {
    let mut seen: HashSet<String> = HashSet::new();
    values.into_iter().filter(|value| seen.insert(value.clone())).collect()
}

#[cfg(test)]
mod tests {
    use super::{commonest, raw, Words};
    use std::cell::Cell;
    use std::hash::{Hash, Hasher};

    /// A word that counts how often it is compared with another.
    #[derive(Clone, Copy)]
    struct Counted<'a>(usize, &'a Cell<usize>);

    impl PartialEq for Counted<'_> {
        fn eq(&self, other: &Self) -> bool {
            self.1.set(self.1.get() + 1);
            self.0 == other.0
        }
    }

    impl Eq for Counted<'_> {}

    impl Hash for Counted<'_> {
        fn hash<H: Hasher>(&self, state: &mut H) {
            self.0.hash(state);
        }
    }

    #[test]
    fn the_house_word_is_the_commonest_and_the_earliest_of_a_tie() {
        assert_eq!(commonest(["web", "api", "api", "web", "cli"].into_iter()), Some(("web", 2)));
        assert_eq!(commonest(["web", "api", "api"].into_iter()), Some(("api", 2)));
        assert_eq!(commonest(std::iter::empty::<&str>()), None);
    }

    #[test]
    fn a_first_word_is_counted_without_reading_the_words_before_it() {
        let compared = Cell::new(0);
        // 2,000 packages, each first word met twice.
        commonest((0..2000).map(|at| Counted(at % 1000, &compared)));
        assert!(compared.get() < 4 * 2000, "{} comparisons for 2,000 packages", compared.get());
    }

    #[test]
    fn a_name_is_its_words() {
        assert_eq!(raw("@kbn/core-http-server (src/copy)"), ["core", "http", "server"]);
        assert_eq!(raw("docusaurus_theme.classic"), ["docusaurus", "theme", "classic"]);
        assert!(raw("./apps/web").is_empty(), "a folder is no second signal");
    }

    #[test]
    fn a_symbol_is_its_words() {
        assert_eq!(Words::new().of("AssigneeField"), ["assignee", "field"]);
        assert_eq!(Words::new().of("HTTPServer"), ["http", "server"]);
    }
}
