use super::*;

/// Each guard as `function param subject test operator literal line`.
fn guards(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .map(|it| {
            let function = it.address.split('\0').next().unwrap_or_default().to_owned();
            let operator = it.operator.unwrap_or_default();
            let literal = it.literal.unwrap_or_default();
            format!("{function} {} {} {} {operator} {literal} {}", it.name, it.subject, it.test, it.line).split_whitespace().collect::<Vec<_>>().join(" ")
        })
        .collect()
}

#[test]
fn a_parameter_tested_for_truthiness_and_compared_with_a_literal_is_named_with_its_line() {
    let source = "export function pay(n: number, s: string) {\n  if (n > 0) return s;\n  if (!s) return '';\n  return n === -1 ? 'x' : s;\n}\n";
    assert_eq!(guards(source), ["pay n value compare > 0 2", "pay s value truthy 3", "pay n value compare === -1 4"]);
}

#[test]
fn a_literal_on_the_left_is_read_from_the_parameter_s_side() {
    let source = "export function f(n: number) { return 0 < n; }\n";
    assert_eq!(guards(source), ["f n value compare > 0 1"]);
}

#[test]
fn typeof_length_coalescing_and_a_member_read_are_each_a_guard() {
    let source = "export function f(a: unknown, b: string[], c?: { x: number }) {\n  if (typeof a === 'string') return b.length;\n  return c?.x ?? b[0];\n}\n";
    assert_eq!(guards(source), ["f a typeof compare === \"string\" 2", "f b value member 2", "f c value nullish 3", "f b value member 3"]);
}

#[test]
fn a_local_of_a_parameter_s_name_is_not_the_parameter() {
    let source = "export function f(n: number) {\n  const g = () => { const n = 1; return n > 0; };\n  return g;\n}\n";
    assert_eq!(guards(source), Vec::<String>::new());
}

#[test]
fn a_destructured_parameter_is_guarded_by_its_binding_and_in_a_nested_function() {
    let source = "export function f({ id }: { id?: string }) {\n  return () => (id ? id : null);\n}\n";
    assert_eq!(guards(source), ["f id value truthy 2"]);
}
