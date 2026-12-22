use super::*;
use oxc_ast::ast::{Expression, Statement};
use oxc_parser::Parser;
use oxc_span::SourceType;

fn read(source: &str) -> Option<TestPattern> {
    let allocator = Allocator::default();
    let program = Parser::new(&allocator, source, SourceType::ts()).parse().program;
    let Some(Statement::ExpressionStatement(statement)) = program.body.first() else { panic!("a statement") };
    let Expression::RegExpLiteral(literal) = &statement.expression else { panic!("a pattern") };
    pattern(literal)
}

/// Each part as `spelled -> without, sample`.
fn parts(source: &str) -> Vec<String> {
    read(source)
        .expect("it is replayed")
        .parts
        .into_iter()
        .map(|part| format!("{} -> {}, {}", part.spelled, part.without, part.sample.unwrap_or("none".to_owned())))
        .collect()
}

#[test]
fn an_optional_piece_and_each_alternative_is_a_part_with_the_shortest_string_through_it() {
    assert_eq!(parts(r"/^a(?:[\w!]*\+)?b(;.+)?$/i"), [
        r"(?:[\w!]*\+)? -> ^a(?:)b(;.+)?$, a+b",
        r"[\w!]* -> ^a(?:(?:)\+)?b(;.+)?$, ax+b",
        r"(;.+)? -> ^a(?:[\w!]*\+)?b(?:)$, ab;x",
    ]);
    assert_eq!(parts(r"/^\0(?:a)?1$/u"), [r"(?:a)? -> ^\0(?:)1$, "].map(|it| format!("{it}\0a1")));
    assert_eq!(parts("/^(?:cat|dog|)$/"), ["cat -> ^(?:dog|)$, cat", "dog -> ^(?:cat|)$, dog", "| -> ^(?:cat|dog)$, "]);
}

#[test]
fn a_part_inside_another_names_it() {
    let inside: Vec<_> = read("/(?:a?b|c)?/").expect("it is replayed").parts.into_iter().map(|part| part.inside).collect();
    assert_eq!(inside, [None, Some(0), Some(1), Some(0)]);
}

#[test]
fn a_negated_class_gives_a_character_it_does_not_list() {
    assert_eq!(read(r"/^[^x\d]{2}$/").expect("it is replayed").sample.as_deref(), Some("--"));
}

#[test]
fn a_pattern_a_short_string_can_hold_for_seconds_is_not_replayed() {
    for source in ["/^(a+)+$/", "/^(?:a|a)*b$/", "/(a?){20}$/", r"/(a)\1/", "/(?<name>a)\\k<name>/", "/(?=a)b/", "/(?<!a)b/", "/a/g", "/a/y", "/(?i:a)b?/", "/^a*b*c*d*e*$/", "/^(?:(?:a?){4}){4}(?:(?:a?){4}){4}(?:(?:a?){4}){4}$/"] {
        assert_eq!(read(source), None, "{source}");
    }
    for source in [r"/^(\d{1,3}\.){3}\d{1,3}$/", "/^(?:a|b){5}$/", "/^a*b*c*$/"] {
        assert!(read(source).is_some(), "{source}");
    }
}

#[test]
fn a_sample_longer_than_the_pattern_is_tried_on_is_not_spelled_however_it_adds_up() {
    let sample = |source: &str| read(source).expect("it is replayed").sample.map(|one| one.len());
    assert_eq!(sample("/^(?:ab){20}$/"), Some(40));
    assert_eq!(sample("/^(?:ab){20}c$/"), None);
    assert_eq!(sample("/^x*x*x*x{250}x{250}$/"), None);
    assert_eq!(sample("/^a{1000000000}$/"), None);
    assert_eq!(sample("/^(?:(?:a{64}){64}){64}$/"), None);
}

#[test]
fn a_character_of_a_class_is_one_the_pattern_accepts_under_its_flags() {
    let sample = |source: &str| read(source).expect("it is replayed").sample;
    assert_eq!(sample("/^[^X]$/").as_deref(), Some("x"));
    assert_eq!(sample("/^[^X]$/i").as_deref(), Some("0"));
    assert_eq!(sample(r"/^[[a-z]--[a-w]]$/v").as_deref(), Some("x"));
    assert_eq!(sample(r"/^[\w-]\d\s\W\D\S$/").as_deref(), Some("x0 -xx"));
    assert_eq!(sample(r"/^[^\s\S]$/"), None);
}
