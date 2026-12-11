use super::condition_definitions;

fn definitions(source: &str, first: u32, last: u32) -> Vec<(String, u32, u32)> {
    condition_definitions("example.ts".to_owned(), source.to_owned(), first, last).definitions
        .into_iter().map(|one| (one.name, one.line, one.end)).collect()
}

#[test]
fn a_condition_carries_lowercase_aliases_and_multiline_initializers() {
    let source = "const matcher =\n  /hello/;\nconst alias = matcher;\nfunction decide(value: string) {\n  if (alias.test(value)) return true;\n  return false;\n}\n";
    assert_eq!(definitions(source, 4, 7), vec![("matcher".to_owned(), 1, 2), ("alias".to_owned(), 3, 3)]);
}

#[test]
fn a_parameter_shadows_the_module_binding() {
    let source = "const matcher = /hello/;\nfunction decide(matcher: RegExp, value: string) {\n  if (matcher.test(value)) return true;\n  return false;\n}";
    assert!(definitions(source, 2, 5).is_empty());
}

#[test]
fn a_local_alias_still_reaches_the_external_definition() {
    let source = "const matcher = /hello/;\nfunction decide(value: string) {\n  const alias = matcher;\n  if (alias.test(value)) return true;\n  return false;\n}";
    assert_eq!(definitions(source, 2, 6), vec![("matcher".to_owned(), 1, 1)]);
}

#[test]
fn destructuring_defaults_and_keys_are_source_dependencies() {
    let source = "const fallback = 3;\nconst key = 'x';\nconst object = {};\nconst { [key]: value = fallback } = object;\nfunction decide(x: number) { if (x > value) return true; return false; }";
    let names: Vec<_> = definitions(source, 5, 5).into_iter().map(|one| one.0).collect();
    assert_eq!(names, ["fallback", "key", "object", "value"]);
}

#[test]
fn imports_mutable_values_and_globals_remain_unresolved() {
    let source = "import { remote } from './remote';\nlet mutable = 3;\nfunction decide(x: number) { if (remote > x || mutable > x || globalThis.enabled) return true; return false; }";
    let found = condition_definitions("example.ts".to_owned(), source.to_owned(), 3, 3);
    assert!(found.definitions.is_empty());
    assert_eq!(found.unresolved, ["globalThis", "mutable", "remote"]);
}

#[test]
fn switch_labels_ternaries_and_loops_use_the_same_binding_reader() {
    let source = "const limit = 3;\nfunction decide(x: number) {\n while (x < limit) x++;\n do { x--; } while (x > limit);\n for (; x < limit;) x++;\n switch (x) { case limit: return true; }\n return x < limit ? true : false;\n}";
    assert_eq!(definitions(source, 2, 8), vec![("limit".to_owned(), 1, 1)]);
}

#[test]
fn alias_cycles_stop_and_a_binding_limit_counts_what_it_omitted() {
    assert_eq!(definitions("const a = b;\nconst b = a;\nfunction decide() { if (a) return true; }", 3, 3).len(), 2);
    let declarations: String = (0..70).map(|i| format!("const v{i} = {};\n", if i == 69 { "1".to_owned() } else { format!("v{}", i + 1) })).collect();
    let source = format!("{declarations}function decide() {{ if (v0) return true; }}");
    let found = condition_definitions("example.ts".to_owned(), source, 71, 71);
    assert_eq!(found.definitions.len(), 64);
    assert_eq!(found.more, 1);
}

#[test]
fn unsupported_or_invalid_source_does_not_claim_an_empty_answer() {
    assert!(condition_definitions("example.py".to_owned(), "if value:".to_owned(), 1, 1).unread.is_some());
    assert!(condition_definitions("example.ts".to_owned(), "function (".to_owned(), 1, 1).unread.is_some());
}
