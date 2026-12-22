use super::*;
use crate::region_guards::guards_of;

/// Each test as `function: kind name steps, against, line`.
fn tests(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .flat_map(|function| {
            let owner = function.address.split('\0').next().unwrap_or_default().to_owned();
            function.tests.into_iter().map(move |it| {
                let steps: String = it.steps.iter().map(|step| format!("|{}{}", step.op, step.literal.as_deref().unwrap_or_default())).collect();
                let against = it.members.map(|members| members.join(",")).or(it.literal).or(it.pattern.map(|pattern| pattern.source)).unwrap_or_default();
                format!("{owner}: {} {}{steps} {against} {}", it.kind, it.name, it.line)
            })
        })
        .collect()
}

#[test]
fn a_member_of_a_constant_set_or_list_is_asked_with_the_steps_before_it() {
    assert_eq!(
        tests(concat!(
            "const SENT = new Set(Object.freeze(['PATCH', 'POST'] as const));\nconst KINDS = ['a', 'b'];\n",
            "export function one(method = 'GET') { return SENT.has(method.toUpperCase()); }\n",
            "const two = (o) => KINDS.includes(String(o.kind).trim()) || ['x'].includes(o.kind);\n",
        )),
        ["one: member method|toUpperCase \"PATCH\",\"POST\" 3", "two: member o.kind|string|trim \"a\",\"b\" 4", "two: member o.kind \"x\" 4"],
    );
}

#[test]
fn a_constant_carries_its_steps_to_each_test_that_reads_it() {
    let source = concat!(
        "const JSON_RE = /^application\\/json$/i;\n",
        "function type(raw = '') {\n  const kind = raw.split(';').shift() || '';\n",
        "  if (JSON_RE.test(kind)) return 1;\n  return kind.startsWith('text/') || kind === 'a' || kind.endsWith('z') || kind.includes('q');\n}\n",
    );
    let steps = "raw|first\";\"|or\"\"";
    assert_eq!(tests(source), [
        format!("type: matches {steps} ^application\\/json$ 4"),
        format!("type: startsWith {steps} \"text/\" 5"),
        format!("type: equals {steps} \"a\" 5"),
        format!("type: endsWith {steps} \"z\" 5"),
        format!("type: includes {steps} \"q\" 5"),
    ]);
    let function = guards_of(source, "f.ts").expect("it parses").remove(0);
    let step = &function.tests[1].steps[0];
    assert_eq!((step.spelled.as_str(), step.line, function.tests[1].spelled.as_str()), (".split(';').shift()", 3, "kind.startsWith('text/')"));
}

#[test]
fn what_the_text_does_not_spell_whole_says_nothing() {
    for source in [
        // The list is handed out, added to, built elsewhere, exported or shadowed.
        "const S = new Set(['a']); use(S); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); S.add('b'); function f(x) { return S.has(x); }",
        "const S = new Set(more); function f(x) { return S.has(x); }",
        "const S = new Set(['a', ...more]); function f(x) { return S.has(x); }",
        "export const S = new Set(['a']); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); export { S }; function f(x) { return S.has(x); }",
        "let S = new Set(['a']); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); function f(x, S) { return S.has(x); }",
        "const Set = own; const S = new Set(['a']); function f(x) { return S.has(x); }",
        // The step is outside the list, may be skipped, or leaves an array.
        "function f(x) { return x.normalize().startsWith('a'); }",
        "function f(x) { return x?.trim().startsWith('a'); }",
        "function f(x) { return x.split(',').includes('a'); }",
        "function f(x) { return x.a.b.startsWith('a'); }",
        // The value is written after it was bound.
        "function f(x) { x = x.trim(); return x.startsWith('a'); }",
        "function f(o) { o.kind = 'b'; return o.kind.startsWith('a'); }",
        "function f(x) { let kind = x.trim(); kind = 'b'; return kind.startsWith('a'); }",
        // Neither side is the function's own.
        "const name = read(); function f(x) { return name.startsWith('a') && x.startsWith(name); }",
    ] {
        assert!(tests(source).is_empty(), "{source}: {:?}", tests(source));
    }
}
