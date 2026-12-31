use super::*;

/// Each guard as `function param subject test operator literal line`.
fn guards(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .flat_map(|function| {
            let name = function.address.split('\0').next().unwrap_or_default().to_owned();
            function.guards.into_iter().map(move |it| {
                let operator = it.operator.unwrap_or_default();
                let literal = it.literal.unwrap_or_default();
                let returned = it.returned.map_or(String::new(), |call| format!("= {call}"));
                format!("{name} {} {returned} {} {} {operator} {literal} {}", it.name, it.subject, it.test, it.line).split_whitespace().collect::<Vec<_>>().join(" ")
            })
        })
        .collect()
}

/// Each member a function reads for a fallback, as `function param .member operator line`.
fn reads(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .flat_map(|function| {
            let name = function.address.split('\0').next().unwrap_or_default().to_owned();
            function.reads.into_iter().map(move |it| format!("{name} {} .{} {} {}", it.name, it.member, it.operator, it.line))
        })
        .collect()
}

/// Each function as its address, with `\0` shown as `/`, and its parameters.
fn parameters(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .map(|function| format!("{} ({})", function.address.replace('\0', "/"), function.parameters.join(", ")))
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
fn typeof_length_and_coalescing_are_each_a_guard_and_a_plain_member_read_is_none() {
    let source = "export function f(a: unknown, b: string[], c?: { x: number }) {\n  if (typeof a === 'string') return b.length > 1;\n  return c?.x ?? b[0];\n}\n";
    assert_eq!(guards(source), ["f a typeof compare === \"string\" 2", "f b length compare > 1 2", "f c value nullish 3"]);
}

#[test]
fn a_comparison_with_no_literal_or_an_infinite_one_and_a_written_parameter_are_no_guard() {
    let source = "export function f(a: number, b: number, n?: number) {\n  n = n ?? 0;\n  if (n > 0) return a;\n  if (a > 1e999) return b;\n  return a === b;\n}\n";
    assert_eq!(guards(source), Vec::<String>::new());
}

#[test]
fn a_length_ordered_against_a_computed_bound_is_a_guard_of_its_parameter_spelled_with_the_length_on_its_left() {
    // remeda `zip`'s lazy path at 6d956a96: the arrow it returns orders `second`'s length against its own `index`.
    let source = "export function lazy(second: number[]) {\n  return (value: number, index: number) => ({\n    done: index >= second.length - 1,\n    next: [value, second[index]],\n  });\n}\n";
    let found: Vec<(String, Option<String>, Option<String>)> = guards_of(source, "f.ts").expect("it parses").into_iter()
        .flat_map(|function| function.guards)
        .map(|it| (format!("{} {} {} {} {}", it.name, it.subject, it.test, it.operator.unwrap_or_default(), it.line), it.literal, it.spelled))
        .collect();
    assert_eq!(found, [("second length bound <= 3".to_owned(), None, Some("second.length - 1 <= index".to_owned()))]);
    // It is the outer function's: `second` is handed to it, not to the arrow.
    assert_eq!(guards(source), ["lazy second length bound <= 3"]);
}

#[test]
fn a_length_against_a_literal_with_an_offset_an_equality_or_an_infinity_is_no_computed_bound() {
    let source = "export function f(xs: number[], ys: number[], n: number) {\n  if (xs.length - 1 > 0) return 1;\n  if (ys.length === n) return 2;\n  return xs.length > 1e999 || n < xs.length * 2;\n}\n";
    assert_eq!(guards(source), Vec::<String>::new());
    // An infinity named rather than spelled as a number is as constant: no length is past it, whatever the case.
    let source = "export function f(xs: number[]) {\n  return xs.length < Infinity || xs.length > -Infinity || xs.length - 1 < Number.POSITIVE_INFINITY || Number.NEGATIVE_INFINITY < xs.length;\n}\n";
    assert_eq!(guards(source), Vec::<String>::new());
}

#[test]
fn every_function_is_named_with_its_parameters_and_a_generator_with_none() {
    let source = "export function f(a: number, { b }: { b: string }, ...c: number[]) { return a; }\nexport function* g(n: number) { if (n) yield n; }\nexport function h() { return 1; }\n";
    assert_eq!(parameters(source), ["f/entry/1 (a, b, c)", "g/entry/1 ()", "h/entry/1 ()"]);
    assert_eq!(guards(source), Vec::<String>::new());
}

#[test]
fn a_local_of_a_parameter_s_name_is_not_the_parameter() {
    let source = "export function f(n: number) {\n  const g = () => { const n = 1; return n > 0; };\n  return g;\n}\n";
    assert_eq!(guards(source), ["f/g n value compare > 0 2"]);
    assert_eq!(sites(source), ["n n@2:41"]);
}

#[test]
fn a_destructured_parameter_is_guarded_by_its_binding_and_in_a_nested_function() {
    let source = "export function f({ id }: { id?: string }) {\n  return () => (id ? id : null);\n}\n";
    assert_eq!(guards(source), ["f id value truthy 2"]);
}

#[test]
fn an_undefined_the_module_declares_is_no_literal() {
    let source = "const undefined = 0;\nexport function f(n: number) { return n === undefined; }\n";
    assert_eq!(guards(source), Vec::<String>::new());
}

#[test]
fn an_optional_call_of_a_parameter_is_a_nullish_guard() {
    let source = "export function f(cb?: () => void) {\n  cb?.();\n}\n";
    assert_eq!(guards(source), ["f cb value nullish 2"]);
}

#[test]
fn a_member_write_or_a_mutating_call_drops_only_the_length_guards_of_its_parameter() {
    let source = "export function f(xs: number[], ys: number[], zs: number[]) {\n  xs.push(1);\n  ys[0] = 2;\n  if (xs.length > 1 || zs.length > 1) return ys.length === 0;\n  return !xs;\n}\n";
    assert_eq!(guards(source), ["f zs length compare > 1 4", "f xs value truthy 5"]);
}

#[test]
fn a_member_written_through_a_cast_drops_the_length_guards_of_its_parameter() {
    let source = "export function f(xs: number[]) {\n  (xs[0] as unknown) = 2;\n  return xs.length === 0;\n}\n";
    assert_eq!(guards(source), [] as [&str; 0]);
}

#[test]
fn a_fill_keeps_the_length_guard_of_what_it_fills() {
    let source = "export function f(xs: number[]) {\n  xs.fill(0);\n  return xs.length === 0;\n}\n";
    assert_eq!(guards(source), ["f xs length compare === 0 3"]);
}

#[test]
fn a_generator_is_said_to_be_one() {
    let source = "export function* g(n: number) { if (n) yield n; }\nexport function h(n: number) { return n; }\n";
    let generators: Vec<bool> = guards_of(source, "f.ts").expect("it parses").into_iter().map(|function| function.generator).collect();
    assert_eq!(generators, [true, false]);
}

#[test]
fn a_property_or_an_element_a_guard_tests_is_named_by_its_path() {
    let source = "export function f(o: object, key: unknown[]) {\n  if (o.constructor === undefined) return true;\n  return key[1] ? o.x : null;\n}\n";
    assert_eq!(guards(source), ["f o.constructor value compare === undefined 2", "f key[1] value truthy 3"]);
}

#[test]
fn a_member_of_a_path_tests_it_and_a_local_that_holds_a_path_is_the_path() {
    let source = "export function f(o: object, s: { copy_?: object }, k: string) {\n  const ctor = o.constructor;\n  if (ctor === undefined) return ctor;\n  delete s.copy_[k];\n  return o[k] || ctor.prototype;\n}\n";
    assert_eq!(guards(source), ["f o.constructor value compare === undefined 3", "f s.copy_ value member 4", "f o.constructor value member 5"]);
}

#[test]
fn a_local_written_or_of_a_path_written_holds_no_path() {
    let source = "export function f(o: { a?: object; b?: object }) {\n  let a = o.a;\n  a = {};\n  const b = o.b;\n  o.b = {};\n  return a.x || b.y;\n}\n";
    // Neither guards a path; the local written again is a value of its own, guarded where it is read.
    assert_eq!(guards(source), ["f a value member 6"]);
    assert_eq!(sites(source), ["a a@6:10"]);
}

#[test]
fn a_path_written_has_no_guard_and_an_element_has_none_once_its_array_s_length_changes() {
    let source = "export function f(o: { a?: number; b?: number }, xs: number[]) {\n  o.a = 1;\n  xs.push(1);\n  return o.a || o.b || xs[0];\n}\n";
    assert_eq!(guards(source), ["f o.b value truthy 4"]);
}

#[test]
fn a_mutator_named_in_brackets_moves_the_elements_as_a_dotted_one_does() {
    let source = "export function f(xs: number[]) {\n  xs['reverse']();\n  return xs[0] === 2 || xs.length > 1;\n}\n";
    assert_eq!(guards(source), ["f xs length compare > 1 3"]);
}

#[test]
fn a_reordered_array_keeps_its_length_guard_and_no_element_guard_and_a_computed_write_drops_every_path() {
    let source = "export function f(xs: number[], o: { a?: number }, k: string) {\n  xs.sort();\n  o[k] = 1;\n  if (xs[0] || o.a) return 1;\n  return xs.length > 1;\n}\n";
    assert_eq!(guards(source), ["f xs length compare > 1 5"]);
}

#[test]
fn a_local_assigned_once_what_a_call_or_its_await_returned_is_guarded_by_the_call() {
    let source = "export async function box(value: string) {\n  const parts = split(value);\n  if (parts.length === 0) return null;\n  const got = await load(\n    value,\n  );\n  return typeof got === 'string' ? parts[0] : null;\n}\n";
    assert_eq!(guards(source), ["box parts = split(value) length compare === 0 3", "box got = load(…) typeof compare === \"string\" 7"]);
}

#[test]
fn a_local_written_again_bound_twice_or_shadowing_a_parameter_is_guarded_where_it_is_read() {
    let source = "export function f(a: string) {\n  let n = count(a);\n  n += 1;\n  if (n) return 1;\n  const o = read(a);\n  if (o.k) return 2;\n  { const a = g(); if (a) return 3; }\n  { const b = g(); if (b) return 4; }\n  { const b = h(); if (b) return 5; }\n  for (const c = g(); c; ) return 6;\n  return 0;\n}\n";
    // Only one written again is said with no call, since what it holds where the guard reads it may be another's; a
    // shadow of a parameter is a local of its own, noted at its own site.
    assert_eq!(guards(source), ["f n value truthy 4", "f o = read(a) value member 6", "f a = g() value truthy 7", "f b = g() value truthy 8", "f b = h() value truthy 9", "f c value truthy 10"]);
    assert_eq!(sites(source), ["n n@4:7", "o o@6:7", "a a@7:24", "b b@8:24", "b b@9:24", "c c@10:23"]);
}

#[test]
fn a_local_sharing_its_name_with_one_written_again_is_guarded_by_its_own_call() {
    let source = "export function f(a: string) {\n  { let b = g(a); b = h(b); }\n  { const b = g(a); if (b) return 1; }\n  return 0;\n}\n";
    assert_eq!(guards(source), ["f b = g(a) value truthy 3"]);
}

#[test]
fn a_local_a_call_returned_whose_length_a_method_changes_keeps_its_length_guard_read_where_it_tests() {
    let source = "export function f(a: string) {\n  const xs = list(a);\n  xs.push(1);\n  if (xs) return xs.length > 1;\n  return false;\n}\n";
    assert_eq!(guards(source), ["f xs = list(a) value truthy 4", "f xs = list(a) length compare > 1 4"]);
}

#[test]
fn a_local_an_optional_call_returned_is_guarded_by_the_call_however_long_its_letters() {
    let source = "export async function f(a: string) {\n  const hit = await cache?.get(a);\n  if (hit) return 1;\n  const naïveté = ééééééééééééééééééé(a);\n  return naïveté ? 2 : 0;\n}\n";
    assert_eq!(guards(source), ["f hit = cache?.get(a) value truthy 3", "f naïveté = ééééééééééééééééééé(a) value truthy 5"]);
}

/// Each guard of a value that is not a parameter as `name site`: the key the tap notes it under.
fn sites(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .flat_map(|function| function.guards.into_iter().filter_map(|it| it.site.map(|site| format!("{} {site}", it.name))))
        .collect()
}

#[test]
fn a_call_a_guard_tests_with_no_local_between_is_guarded_by_its_text_and_noted_by_its_callee_and_line() {
    let source = "export function f(fallback: number[], ctx: { client: { getQueryData(k: string): number[] | undefined } }) {\n  const got = ctx.client.getQueryData('a key that is long enough') ?? fallback;\n  return read() ?? got;\n}\n";
    assert_eq!(guards(source), ["f ctx.client value member 2", "f ctx.client.getQueryData(…) value nullish 2", "f read() value nullish 3"]);
    assert_eq!(sites(source), ["ctx.client.getQueryData(…) getQueryData@2:15", "read() read@3:10"]);
}

#[test]
fn a_call_only_a_bare_condition_tests_is_no_guard_and_one_whose_value_is_picked_or_compared_is() {
    let source = "export function f(v: number[]) {\n  if (!isObjectish(v) || has(v)) return v ? 1 : 0;\n  while (more(v)) {}\n  const a = first(v) || [];\n  return a && size(v) > 1 && (keys(v).length || 0);\n}\n";
    assert_eq!(sites(source), ["first(v) first@4:13", "a a@5:10", "size(v) size@5:15", "keys(v) keys@5:31"]);
}

#[test]
fn a_local_written_again_is_guarded_where_it_is_read_and_a_member_read_of_it_is_a_guard() {
    let source = "export function f(start: object, keys: string[]) {\n  let base = start;\n  for (const key of keys) base = step(base, key);\n  base.x = 1;\n  return base.y;\n}\n";
    assert_eq!(guards(source), ["f base value member 5"]);
    assert_eq!(sites(source), ["base base@5:10"]);
}

#[test]
fn a_member_read_of_a_local_a_call_returned_is_a_guard_and_of_a_parameter_none() {
    let source = "export function f(a: { k: number }) {\n  const o = read(a);\n  return o.k + a.k;\n}\n";
    assert_eq!(guards(source), ["f o = read(a) value member 3"]);
    assert_eq!(sites(source), ["o o@3:10"]);
}

#[test]
fn a_member_read_of_a_local_another_guard_tests_adds_no_guard() {
    let source = "export async function box(value: string) {\n  const parts = split(value);\n  if (parts.length === 0) return null;\n  const got = await load(\n    value,\n  );\n  return typeof got === 'string' ? parts[0] : null;\n}\n";
    assert_eq!(sites(source), ["parts parts@3:7", "got got@7:17"]);
}

/// Each site the instrument passes a subject through for in `source`.
fn wrapped(source: &str) -> Vec<String> {
    let code = variance_sense_instrument::instrument(source, "f.ts", "f.ts", variance_sense_instrument::Mode::Presence).expect("it parses").code;
    let opened = code.match_indices("__vaP(").filter(|(at, _)| code[at + 6..].starts_with(|it: char| it.is_ascii_digit()));
    opened.map(|(at, _)| code[at..].split('"').nth(1).unwrap_or_default().trim_start_matches('=').to_owned()).collect()
}

#[test]
fn the_reader_names_every_site_the_instrument_passes_through_and_no_other() {
    let source = "export async function f(v: number[], d = read() ?? 1) {\n  if (typeof fetch === 'undefined') { const fetch = need(); if (!fetch) return null; }\n  const parts = split(v);\n  if (parts.length === 0 || !(await load(v))) return null;\n  let base = v;\n  base = step(base);\n  const got = first(v) || second(v) || [];\n  return (ctx.a.get(v) ?? 0) + (ctx.b.get(v) ?? 1) + base.x + (got && size(v) > 1 ? 1 : 0) + (() => { const inner = g(); return inner ? 1 : 0 })();\n}\n\
        export function* gen(v: number) { const n = pick(v); if (n) yield n; }\n\
        export function cross(page: any) { return page.evaluate(() => { const t = probe(); return t ? 1 : 0 }); }\n\
        export function make(v: number) { const ns = load(v); class A { p = g(v) ?? 1; @ns.dec m() {} } return [new ns.Thing(v), new ns[v](), A]; }\n\
        export function odd() { const undefined = 1, n = h(), m = h(); if (n === undefined) return 0; return m > 1e999; }\n";
    let mut read: Vec<String> = guards_of(source, "f.ts").expect("it parses").into_iter().flat_map(|function| function.guards).filter_map(|guard| guard.site).collect();
    read.sort();
    read.dedup();
    let mut passed = wrapped(source);
    passed.sort();
    assert_eq!(passed, read);
    assert_eq!(read, ["base@8:54", "fetch@2:66", "first@7:15", "get@8:11", "get@8:33", "got@8:64", "inner@8:129", "parts@4:7", "second@7:27", "size@8:71"]);
    // Neither reads a generator's guards, a function that leaves the realm, a member a `new` or a decorator reads, a
    // class field, or a comparison with what no note spells.
    // Neither reads a parameter's default, or the `typeof` of a global that a local of its own name shadows only inside.
    assert!(!read.iter().any(|site| site.starts_with("read@") || site == "fetch@2:14"), "{read:?}");
    assert!(read.iter().any(|site| site.starts_with("fetch@2:")), "{read:?}");
}

/// Each guard of a local as `name site binding`: where the guard reads it, and where the local is declared.
fn bindings(source: &str) -> Vec<String> {
    guards_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .flat_map(|function| function.guards.into_iter().filter_map(|it| Some(format!("{} {} {}", it.name, it.site?, it.binding?))))
        .collect()
}

#[test]
fn a_local_read_at_two_places_is_one_binding_and_two_locals_sharing_a_name_are_two() {
    let source = "export function f(a: string) {\n  let n = count(a);\n  n += 1;\n  if (n) return 1;\n  if (n > 2) return 2;\n  { const b = g(); if (b) return 4; }\n  { const b = h(); if (b) return 5; }\n  return read() ?? 0;\n}\n";
    // A call is no binding: its site is all it is.
    assert_eq!(bindings(source), ["n n@4:7 n@2:7", "n n@5:7 n@2:7", "b b@6:24 b@6:11", "b b@7:24 b@7:11"]);
}

#[test]
fn a_local_s_length_ordered_against_a_computed_bound_is_a_guard_of_it_beside_its_member_read() {
    // recharts `calculateWordsByLines` at f4efe44c (Text.tsx:388): `originalResult.length > maxLines`.
    let source = "export function f(words: string[], { maxLines }: { maxLines: number }) {\n  const lines = split(words);\n  let rows = words;\n  rows = rows.slice(1);\n  if (rows.length - 1 >= maxLines) return 0;\n  return lines.length > maxLines || lines.length > 1e999 || longest(lines) > 10;\n}\n";
    let found: Vec<(String, Option<String>, Option<String>)> = guards_of(source, "f.ts").expect("it parses").into_iter()
        .flat_map(|function| function.guards)
        .filter(|it| it.site.as_deref().is_some_and(|site| site.starts_with("lines@") || site.starts_with("rows@5")))
        .map(|it| (format!("{} {} {} {} {}", it.name, it.subject, it.test, it.operator.unwrap_or_default(), it.line), it.site, it.spelled))
        .collect();
    assert_eq!(found, [
        ("rows length bound >= 5".to_owned(), Some("rows@5:7".to_owned()), Some("rows.length - 1 >= maxLines".to_owned())),
        ("rows value member  5".to_owned(), Some("rows@5:7".to_owned()), None),
        ("lines length bound > 6".to_owned(), Some("lines@6:10".to_owned()), Some("lines.length > maxLines".to_owned())),
        ("lines value member  6".to_owned(), Some("lines@6:10".to_owned()), None),
        // An infinite bound is none that varies: only its member read is a guard.
        ("lines value member  6".to_owned(), Some("lines@6:37".to_owned()), None),
    ]);
    // The tap passes each through where the guard reads it, and nowhere a guard does not.
    let mut read: Vec<String> = guards_of(source, "f.ts").expect("it parses").into_iter().flat_map(|function| function.guards).filter_map(|guard| guard.site).collect();
    read.sort();
    read.dedup();
    let mut passed = wrapped(source);
    passed.sort();
    assert_eq!(passed, read);
}

#[test]
fn a_local_s_length_ordered_against_a_computed_bound_is_read_where_its_member_read_already_is() {
    // A loop's test runs once an iteration: the order passes no subject through that the `.length` read does not.
    let source = "export function f(x: number) {\n  const rows = load(x);\n  for (let i = 0; i < rows.length; i++) out.push(rows[i]);\n}\n";
    let sites: Vec<String> = guards_of(source, "f.ts").expect("it parses").into_iter().flat_map(|function| function.guards)
        .map(|it| format!("{} {} {}", it.test, it.site.unwrap_or_default(), it.spelled.unwrap_or_default()).trim_end().to_owned())
        .collect();
    assert_eq!(sites, ["bound rows@3:23 rows.length > i", "member rows@3:23", "member rows@3:50"]);
    assert_eq!(wrapped(source), ["rows@3:23", "rows@3:50"]);
}

#[test]
fn a_local_declared_to_hold_a_parameter_s_path_and_written_again_is_guarded_where_it_is_read() {
    let source = "export function f(input: { base?: object }, fallback: object) {\n  let base = input.base;\n  base = get(base);\n  return base ?? fallback;\n}\n";
    assert_eq!(sites(source), ["base base@4:10"]);
    assert_eq!(wrapped(source), ["base@4:10"]);
}

#[test]
fn a_local_destructured_from_a_parameter_is_its_path_where_a_nested_function_tests_it_and_its_default_compares_it_with_undefined() {
    // react-focus-lock `Lock.js:43,81-93` at 17a9477 and kashe `weak.ts:136` at e6befef, cut to their shapes.
    let source = [
        "export function lock(props) {",
        "  const { returnFocus: shouldReturnFocus = false, persistent } = props;",
        "  const back = (el) => {",
        "    const how = typeof shouldReturnFocus === 'function' ? shouldReturnFocus(el) : shouldReturnFocus;",
        "    if (persistent === true) return 1;",
        "    return how;",
        "  };",
        "  return back;",
        "}",
        "export function kashe(func, options = {}) {",
        "  const { limit } = options;",
        "  return function (...args) {",
        "    if (limit > 3) return 3;",
        "  };",
        "}",
        "",
    ].join("\n");
    assert_eq!(guards(&source), [
        "lock props.returnFocus value compare === undefined 2",
        "lock props.returnFocus typeof compare === \"function\" 4",
        "lock props.persistent value compare === true 5",
        "kashe options.limit value compare > 3 13",
    ]);
    // Each is what the function was handed, which its entry notes: nothing passes through for it.
    assert_eq!(sites(&source), Vec::<String>::new());
    assert_eq!(wrapped(&source), Vec::<String>::new());
}

#[test]
fn a_local_destructured_and_written_computed_from_a_call_or_nested_deeper_or_from_an_iterator_holds_no_path() {
    // An array pattern reads `props`' iterator, which a `Set` or a string answers otherwise than `props[0]`.
    let source = "export function f(props) {\n  let { a } = props;\n  a = 2;\n  const { b } = make(props);\n  const { c: { d }, ...rest } = props;\n  const [e] = props;\n  return () => a === 2 || b === 3 || d === 4 || rest === 5 || e === 6;\n}\n";
    assert!(guards(source).iter().all(|guard| !guard.contains("props.") && !guard.contains("props[")), "{:?}", guards(source));
}

#[test]
fn a_value_a_comment_leaves_out_has_no_guard_and_a_function_there_lends_its_neighbour_nothing() {
    let source = "export function f(a) {\n  // variance-disable\n  const v = read() ?? 1;\n  const g = (b) => read() ?? b;\n  // variance-enable\n  return a ? v : g;\n}\n";
    assert_eq!(guards(source), ["f a value truthy 6"]);
    let functions = guards_of(source, "f.ts").expect("it parses");
    assert_eq!(functions.iter().map(|it| it.parameters.clone()).collect::<Vec<_>>(), [["a"]]);
}

#[test]
fn a_member_a_fallback_stands_in_for_is_named_with_the_parameter_or_path_it_is_read_of() {
    let source = "export function f(r, c, o) {\n  a(r.method || 'GET');\n  a((c.request as Request)?.url ?? '');\n  a(o['size'] || 1);\n  const { held } = o;\n  return held.on || r.length;\n}\n";
    assert_eq!(reads(source), ["f r .method || 2", "f c.request .url ?? 3", "f o .size || 4", "f o.held .on || 6"]);
}

#[test]
fn each_member_of_a_chain_of_fallbacks_is_named_and_so_is_one_read_behind_its_object_s_own_test() {
    let source = "export function f(a, b, c) {\n  const v = b.x || a.y || (a.z ?? c.w ?? 1);\n  return (c && c.z) || v;\n}\n";
    assert_eq!(reads(source), ["f b .x || 2", "f a .y || 2", "f a .z ?? 2", "f c .w ?? 2", "f c .z || 3"]);
}

#[test]
fn a_member_one_condition_joins_to_another_has_no_fallback_and_one_a_condition_compares_has() {
    let source = "export function f(a, b) {\n  if (a.x || b.y) return 1;\n  if (!(a.x || b.y) && (a.z || b.w)) return 2;\n  return (a.v || 1) > 2 ? 3 : 4;\n}\n";
    assert_eq!(reads(source), ["f a .v || 4"]);
}

#[test]
fn a_member_read_with_no_fallback_or_of_a_value_the_function_replaced_is_not_named() {
    let source = "export function f(a, b, c, d) {\n  if (a.x) return a.y && 1;\n  b = make();\n  c.p = make();\n  return [b.x || 1, c.p.q || 1, d.e.f.g || 1, make().h || 1, d[a] || 1];\n}\n";
    assert_eq!(reads(source), Vec::<String>::new());
}
