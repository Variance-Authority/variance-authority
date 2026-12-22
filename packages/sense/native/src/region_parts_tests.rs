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
            "const two = (o) => KINDS.includes(o.kind.trim()) || ['x'].includes(o.kind);\n",
        )),
        ["one: member method|toUpperCase \"PATCH\",\"POST\" 3", "two: member o.kind|trim \"a\",\"b\" 4", "two: member o.kind \"x\" 4"],
    );
}

#[test]
fn a_constant_carries_its_steps_to_each_test_that_reads_it() {
    let source = concat!(
        "const JSON_RE = /^application\\/json$/i;\n",
        "function type(raw = '') {\n  const kind = raw.split(';').shift() || '';\n",
        "  if (JSON_RE.test(kind)) return 1;\n  return kind.startsWith('text/') || kind === 'a' || kind.endsWith('z') || kind.includes('q');\n}\n",
    );
    let steps = "raw|first\";\"|truthy\"\"";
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
fn a_step_whose_value_is_also_read_past_the_tests_is_marked() {
    let marked = |body: &str| -> Vec<bool> {
        let source = format!("const SENT = new Set(['a']);\nfunction f(x) {{ {body} }}\n");
        guards_of(&source, "f.ts").expect("it parses").remove(0).tests.into_iter().flat_map(|it| it.steps).map(|step| step.elsewhere).collect()
    };
    assert_eq!(marked("const kind = x.trim(); return SENT.has(kind) || kind === 'b';"), [false, false]);
    assert_eq!(marked("const kind = x.trim(); return SENT.has(kind.toLowerCase()) ? kind : '';"), [true, false]);
    assert_eq!(marked("const kind = x.trim(); switch (kind) { case 'c': return 1; } return SENT.has(kind);"), [true]);
    // Read through a second constant, which is handed on.
    assert_eq!(marked("const kind = x.trim(); const low = kind.toLowerCase(); go(low); return SENT.has(low);"), [true, true]);
    assert_eq!(marked("const kind = x.trim(); const low = kind.toLowerCase(); return SENT.has(low);"), [false, false]);
}

#[test]
fn a_local_that_holds_a_member_is_asked_as_the_member() {
    let set = "const SENT = new Set(['a']);\n";
    assert_eq!(tests(&format!("{set}function f(o) {{ const {{ kind }} = o; return SENT.has(kind); }}")), ["f: member o.kind \"a\" 2"]);
    // A default stands in for `undefined`, so the local is not the member.
    assert!(tests(&format!("{set}function f(o) {{ const {{ kind = 'b' }} = o; return SENT.has(kind); }}")).is_empty());
    assert_eq!(tests(&format!("{set}function f(o) {{ let kind = o.kind; return SENT.has(kind.trim()); }}")), ["f: member o.kind|trim \"a\" 2"]);
}

#[test]
fn a_step_written_over_lines_is_spelled_on_one() {
    let function = guards_of("function f(x) {\n  return x\n    .split(\n      ';')\n    .shift().startsWith('a');\n}", "f.ts").expect("it parses").remove(0);
    assert_eq!(function.tests[0].steps[0].spelled, ".split( ';') .shift()");
}

#[test]
fn what_the_text_does_not_spell_whole_says_nothing() {
    for source in [
        // The list is handed out, added to, built elsewhere, exported or shadowed.
        "const S = new Set(['a']); use(S); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); S.add('b'); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); S.has = () => true; function f(x) { return S.has(x); }",
        "const S = new Set(more); function f(x) { return S.has(x); }",
        "const S = new Set(['a', ...more]); function f(x) { return S.has(x); }",
        "export const S = new Set(['a']); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); export { S }; function f(x) { return S.has(x); }",
        "let S = new Set(['a']); function f(x) { return S.has(x); }",
        "const S = new Set(['a']); function f(x, S) { return S.has(x); }",
        "const Set = own; const S = new Set(['a']); function f(x) { return S.has(x); }",
        // The step is outside the list, may be skipped, or leaves an array.
        "function f(x) { return String(x).startsWith('a'); }",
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

#[test]
fn a_plain_comparison_is_the_guard_reader_s_and_a_shaped_one_is_read_here() {
    let read = |body: &str| {
        let function = guards_of(&format!("function f(x) {{ return {body}; }}\n"), "f.ts").expect("it parses").remove(0);
        (function.guards.into_iter().filter(|it| it.name == "x" && it.test == "compare").count(), function.tests.len())
    };
    assert_eq!(read("x === 'a'"), (1, 0));
    assert_eq!(read("'a' !== x"), (1, 0));
    // The guard reader compares a parameter, and `x.trim()` is a call: it has no answer for `x` here.
    assert_eq!(read("x.trim() === 'a'"), (0, 1));
    assert_eq!(read("'a' !== x.trim()"), (0, 1));
    assert_eq!(read("x.trim() == 'a'"), (0, 0));
}

#[test]
fn the_guard_reader_says_the_same_of_two_fallbacks_that_answer_differently() {
    let read = |body: &str| {
        let function = guards_of(&format!("function f(x) {{ return {body}; }}\n"), "f.ts").expect("it parses").remove(0);
        let guards: Vec<_> = function.guards.iter().map(|it| (it.name.clone(), it.subject.clone(), it.test.clone(), it.literal.clone())).collect();
        let steps: Vec<_> = function.tests[0].steps.iter().map(|it| (it.op.clone(), it.literal.clone())).collect();
        (guards, steps)
    };
    // On `undefined` the first of each pair answers no and the second yes.
    for (op, none, own) in [("truthy", "(x || '').startsWith('a')", "(x || 'ab').startsWith('a')"), ("nullish", "(x ?? '').startsWith('a')", "(x ?? 'ab').startsWith('a')")] {
        let (none, own) = (read(none), read(own));
        assert_eq!(none.0, own.0);
        assert_eq!(none.1, [(op.to_owned(), Some("\"\"".to_owned()))]);
        assert_eq!(own.1, [(op.to_owned(), Some("\"ab\"".to_owned()))]);
    }
}
