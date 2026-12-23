// compass: variance-authority.reach
//! A regular expression cut into the parts a value may not have needed: each
//! optional quantifier and each single alternative, with the pattern as it reads
//! without that part and the shortest string that goes through it.
//!
//! The reader replays a pattern on what the cases handed, so one a short string
//! can hold for seconds is none of its business: a pattern with lookaround, a
//! back reference, a sticky or global flag, or too many ways through it is not
//! cut and not replayed.

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::ast::{RegExpFlags, RegExpLiteral};
use oxc_regular_expression::ast::{Alternative, BoundaryAssertionKind, CharacterClass, CharacterClassContents, Disjunction, Quantifier, Term};
use oxc_regular_expression::{LiteralParser, Options};
use oxc_span::Span;

/// One part of a pattern.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct PatternPart {
    /// As the pattern spells it.
    pub spelled: String,
    /// The pattern with the part taken out.
    pub without: String,
    /// The shortest string that goes through the part, where one can be spelled.
    pub sample: Option<String>,
    /// The part this one stands inside, by its place in the list.
    pub inside: Option<u32>,
}

/// A pattern a string can be tried on.
#[napi(object)]
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct TestPattern {
    pub source: String,
    pub flags: String,
    /// The shortest string it matches, where one can be spelled.
    pub sample: Option<String>,
    /// The longest string its ways through were counted for: a longer one may hold it for minutes.
    pub longest: u32,
    pub parts: Vec<PatternPart>,
}

/// How long a string a pattern is tried on: what a story notes of a value, and no more.
const LONG: u32 = 40;

/// The most ways through a pattern a failing string may try and still be quick: three open repetitions in a row.
const WAYS: u64 = 100_000;

/// The parts of `literal`, or none where it is not replayed.
pub(crate) fn pattern(literal: &RegExpLiteral) -> Option<TestPattern> {
    if literal.regex.flags.intersects(RegExpFlags::G | RegExpFlags::Y) {
        return None;
    }
    let source = literal.regex.pattern.text.as_str();
    let flags = literal.regex.flags.to_string();
    let allocator = Allocator::default();
    let parsed = LiteralParser::new(&allocator, source, Some(&flags), Options::default()).parse().ok()?;
    if ways(&parsed.body).is_none_or(|ways| ways > WAYS) {
        return None;
    }
    let mut cuts = Cuts { source, flags: &flags, whole: &parsed.body, parts: Vec::new() };
    cuts.disjunction(&parsed.body, None);
    let sample = cuts.sample(None);
    let Cuts { parts, .. } = cuts;
    Some(TestPattern { source: source.to_owned(), flags, sample, longest: LONG, parts })
}

/// How many ways there are through a pattern, at most, for a string [`LONG`] long; none where it holds what is not counted.
fn ways(it: &Disjunction) -> Option<u64> {
    it.body.iter().try_fold(0, |sum: u64, one| Some(sum.saturating_add(through(one)?)))
}

fn through(it: &Alternative) -> Option<u64> {
    it.body.iter().try_fold(1, |product: u64, term| Some(product.saturating_mul(of(term)?)))
}

fn of(term: &Term) -> Option<u64> {
    match term {
        Term::LookAroundAssertion(_) | Term::IndexedReference(_) | Term::NamedReference(_) => None,
        Term::CapturingGroup(it) => ways(&it.body),
        // Not every engine that replays the pattern reads a group's own flags.
        Term::IgnoreGroup(it) => it.modifiers.is_none().then(|| ways(&it.body))?,
        Term::Quantifier(it) => {
            let one = of(&it.body)?;
            let least = u32::try_from(it.min).map_or(LONG, |min| min.min(LONG));
            let most = it.max.and_then(|max| u32::try_from(max).ok()).map_or(LONG, |max| max.min(LONG));
            Some((least..=most).fold(0, |sum: u64, times| sum.saturating_add(one.saturating_pow(times))))
        }
        _ => Some(1),
    }
}

struct Cuts<'s, 'p, 'a> {
    source: &'s str,
    flags: &'s str,
    whole: &'p Disjunction<'a>,
    parts: Vec<PatternPart>,
}

impl Cuts<'_, '_, '_> {
    fn disjunction(&mut self, it: &Disjunction, inside: Option<u32>) {
        for (index, one) in it.body.iter().enumerate() {
            let within = if it.body.len() > 1 {
                // An alternative leaves with the bar beside it.
                let cut = match index {
                    0 => Span::new(one.span.start, it.body[1].span.start),
                    _ => Span::new(it.body[index - 1].span.end, one.span.end),
                };
                Some(self.part(if one.body.is_empty() { cut } else { one.span }, cut, "", one.span, inside))
            } else {
                inside
            };
            for term in &one.body {
                self.term(term, within);
            }
        }
    }

    fn term(&mut self, term: &Term, inside: Option<u32>) {
        match term {
            Term::CapturingGroup(it) => self.disjunction(&it.body, inside),
            Term::IgnoreGroup(it) => self.disjunction(&it.body, inside),
            Term::Quantifier(it) => {
                let within = if it.min == 0 { Some(self.part(it.span, it.span, "(?:)", it.span, inside)) } else { inside };
                self.term(&it.body, within);
            }
            _ => {}
        }
    }

    /// `left` stands where the part stood, so that what was apart is not read as one: `\0(a)?1` is not `\01`.
    fn part(&mut self, span: Span, cut: Span, left: &str, via: Span, inside: Option<u32>) -> u32 {
        let without = format!("{}{left}{}", &self.source[..cut.start as usize], &self.source[cut.end as usize..]);
        self.parts.push(PatternPart {
            spelled: self.source[span.start as usize..span.end as usize].to_owned(),
            without,
            sample: self.sample(Some(via)),
            inside,
        });
        self.parts.len() as u32 - 1
    }
}

fn holds(outer: Span, inner: Span) -> bool {
    outer.start <= inner.start && inner.end <= outer.end
}

/// The plain characters a class or an escape is tried on where it lists none it accepts.
const PLAIN: [char; 6] = ['x', '0', '-', ' ', 'X', '/'];

impl Cuts<'_, '_, '_> {
    /// The shortest string through the whole pattern, where it is no longer than the pattern is tried on.
    fn sample(&self, via: Option<Span>) -> Option<String> {
        self.shortest(self.whole, via).filter(|one| one.encode_utf16().count() <= LONG as usize)
    }

    /// The shortest string through one alternative, the one holding `via` where it is here.
    fn shortest(&self, it: &Disjunction, via: Option<Span>) -> Option<String> {
        let through = via.and_then(|via| it.body.iter().find(|one| holds(one.span, via)));
        match through {
            Some(one) => self.run(one, via),
            None => it.body.iter().filter_map(|one| self.run(one, via)).min_by_key(String::len),
        }
    }

    fn run(&self, it: &Alternative, via: Option<Span>) -> Option<String> {
        it.body.iter().map(|term| self.spell(term, via)).collect()
    }

    fn spell(&self, term: &Term, via: Option<Span>) -> Option<String> {
        match term {
            Term::BoundaryAssertion(it) => (it.kind != BoundaryAssertionKind::NegativeBoundary).then(String::new),
            Term::Quantifier(it) => self.repeated(it, via),
            Term::Character(it) => char::from_u32(it.value).map(String::from),
            Term::Dot(_) => Some("x".to_owned()),
            Term::CharacterClassEscape(it) => self.accepted(it.span, Vec::new()).map(String::from),
            Term::CharacterClass(it) => self.accepted(it.span, self.listed(it)).map(String::from),
            Term::CapturingGroup(it) => self.shortest(&it.body, via),
            Term::IgnoreGroup(it) => self.shortest(&it.body, via),
            _ => None,
        }
    }

    fn repeated(&self, it: &Quantifier, via: Option<Span>) -> Option<String> {
        let times = if via.is_some_and(|via| holds(it.span, via)) { it.min.max(1) } else { it.min };
        if times == 0 {
            return Some(String::new());
        }
        let one = self.spell(&it.body, via)?;
        // Nested counts multiply, so a repetition too long by itself is not spelled out.
        (times.saturating_mul(one.encode_utf16().count() as u64) <= u64::from(LONG)).then(|| one.repeat(times as usize))
    }

    /// A character of each item a class lists, in its order.
    fn listed(&self, class: &CharacterClass) -> Vec<char> {
        let one = |item: &CharacterClassContents| match item {
            CharacterClassContents::CharacterClassRange(it) => char::from_u32(it.min.value),
            CharacterClassContents::CharacterClassEscape(it) => self.accepted(it.span, Vec::new()),
            CharacterClassContents::Character(it) => char::from_u32(it.value),
            _ => None,
        };
        class.body.iter().filter_map(one).collect()
    }

    /// The first of `listed`, then of the plain characters, that the class or escape spelled at `span` accepts under
    /// the pattern's flags, as the engine answers.
    fn accepted(&self, span: Span, listed: Vec<char>) -> Option<char> {
        let class = format!("^{}$", &self.source[span.start as usize..span.end as usize]);
        let engine = regress::Regex::with_flags(&class, self.flags).ok()?;
        listed.into_iter().chain(PLAIN).find(|one| engine.find(one.encode_utf8(&mut [0; 4])).is_some())
    }
}

#[cfg(test)]
#[path = "region_pattern_tests.rs"]
mod tests;
