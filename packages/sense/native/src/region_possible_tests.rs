use crate::region_guards::guards_of;

/// Each value a function named `f` reads through the tap, as `name never`, in the order its guards read them.
fn never(source: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for guard in guards_of(source, "f.ts").expect("it parses").into_iter().flat_map(|function| function.guards) {
        let Some(site) = guard.site else { continue };
        let said = format!("{} {}", site.split('@').next().unwrap(), guard.never.map_or("either".to_owned(), |never| never.join("+")));
        if !out.contains(&said) {
            out.push(said);
        }
    }
    out
}

/// What `x` never is, after `body`, in a function of a module that takes `p`.
fn of(body: &str) -> String {
    let said = never(&format!("export function f(p: any, q: any) {{\n  {body}\n  return x === 1;\n}}\n"));
    said.iter().find_map(|it| it.strip_prefix("x ")).unwrap_or_else(|| panic!("no guard of x in {said:?}")).to_owned()
}

const NEITHER: &str = "undefined+null";

#[test]
fn a_prototype_is_never_undefined_and_a_list_of_keys_is_neither() {
    let source = "export function f(target: object) {\n  const prototype = Object.getPrototypeOf(target);\n  if (prototype !== Object.prototype || prototype.constructor !== Object) return target;\n  const keys = Object.keys(target);\n  return keys.length > 1;\n}\n";
    assert_eq!(never(source), ["prototype undefined", "keys undefined+null"]);
}

#[test]
fn a_call_a_guard_tests_with_no_local_between_is_read_the_same_and_an_awaited_one_is_not() {
    assert_eq!(never("export async function f(p: any) {\n  if (Object.keys(p).length > 1) return Object.getPrototypeOf(p) === p.q;\n  return (await Object.keys(p)) === null || load(p) === null;\n}\n"), ["keys undefined+null", "keys either", "load either"]);
}

#[test]
fn what_a_literal_an_operator_or_a_new_makes_is_neither() {
    for made in ["{ a: p }", "[p]", "1", "''", "`${p}`", "/a/", "() => p", "class {}", "new p()", "typeof p", "!p", "p + 1", "p in q", "(p as any) - 1", "{} as any", "[p]!", "p++"] {
        assert_eq!(of(&format!("const x: any = {made};")), NEITHER, "{made}");
    }
    assert_eq!(of("const x: any = null;"), "undefined");
    assert_eq!(of("const x: any = void p;"), "null");
    assert_eq!(of("const x: any = undefined;"), "null");
}

#[test]
fn what_the_file_does_not_say_can_be_either() {
    for made in ["p", "p().a", "p()?.a", "p()", "await p", "p`a`", "{ a: p }.a", "p?.keys()", "y"] {
        let said = never(&format!("export async function f(p: any) {{\n  const x: any = {made};\n  return x === 1;\n}}\n"));
        assert!(said.contains(&"x either".to_owned()), "{made}: {said:?}");
    }
}

#[test]
fn a_pick_is_what_either_side_can_be_and_a_default_stands_in_for_a_nullish_left() {
    assert_eq!(of("const x = p ? {} : [];"), NEITHER);
    assert_eq!(of("const x = p ? {} : null;"), "undefined");
    assert_eq!(of("const x = p ?? {};"), NEITHER);
    assert_eq!(of("const x = p || 'a';"), NEITHER);
    assert_eq!(of("const x = p || null;"), "undefined");
    assert_eq!(of("const x = {} && p;"), "either");
    assert_eq!(of("const x = p && {};"), "either");
    assert_eq!(of("const x = (p, {});"), NEITHER);
    assert_eq!(of("const x = p ?? q.get();"), "either");
}

#[test]
fn a_local_is_every_write_of_it_in_the_file_and_a_closures_is_one() {
    assert_eq!(of("let x: any = {}; x = [];"), NEITHER);
    assert_eq!(of("let x: any = {}; x = p.load();"), "either");
    assert_eq!(of("let x: any = {}; p(() => { x = null; });"), "undefined");
    assert_eq!(of("let x: any; x = {};"), "null");
    assert_eq!(of("let x: any = 0; x += p; x++;"), NEITHER);
    assert_eq!(of("let x: any = p; x ??= {};"), "either");
    assert_eq!(of("let x: any = {}; x ||= null;"), "undefined");
    assert_eq!(of("let x: any = {}; x &&= null;"), "either");
    assert_eq!(of("let y: any = {}; let x = y; y = x;"), NEITHER);
    assert_eq!(of("let x: any = {}; [x] = p;"), "either");
    assert_eq!(of("let x: any = {}; ({ x } = p);"), "either");
    assert_eq!(of("let x: any = {}; ({ x = 1 } = p);"), "either");
    assert_eq!(of("let x: any = {}; [...x] = p;"), "either");
    assert_eq!(of("let x: any = {}; for (x of p) q();"), "either");
}

#[test]
fn a_var_can_be_undefined_and_one_that_shares_a_parameters_or_a_catch_name_can_be_either() {
    assert_eq!(of("var x: any = {};"), "null");
    assert_eq!(of("if (p) { var x: any = null; } var x: any = {};"), "either");
    assert_eq!(of("try { p(); } catch (x) { var x: any = {}; }"), "either");
    assert_eq!(never("export function f(p: any, x: any) {\n  var x: any = {};\n  const y = x;\n  return y === 1;\n}\n"), ["y either"]);
}

#[test]
fn a_name_taken_apart_or_looped_over_can_be_either() {
    assert_eq!(of("const { x } = p();"), "either");
    assert_eq!(of("const { x = 1 } = p();"), "either");
    assert_eq!(of("const [x] = [{}];"), "either");
    assert_eq!(of("const [, ...x] = p();"), "either");
    assert_eq!(of("const { a, ...x } = p();"), "either");
    assert_eq!(never("export function f(p: any) {\n  for (const x of p) if (x === 1) return 1;\n  for (const y in p) if (y === 'a') return 2;\n}\n"), ["x either", "y either"]);
}

#[test]
fn a_built_in_is_read_by_its_exact_name_where_nothing_else_answers_to_it() {
    for made in ["String(p)", "Array.from(p)", "Object.create(null)", "Date.now()", "Number.isInteger(p)", "Reflect.ownKeys(p)", "globalThis.Object.keys(p)", "(Object as any).keys(p)", "Object['keys'](p)", "globalThis.String(p)"] {
        assert_eq!(of(&format!("const x: any = {made};")), NEITHER, "{made}");
    }
    assert_eq!(of("const x = Reflect.getPrototypeOf(p);"), "undefined");
    for made in ["Object.hasOwn?.(p, q)", "Object?.keys(p)", "Object[p](q)", "Object.freeze(p)", "p.Object.keys(q)", "Reflect.get(p, q)", "JSON.stringify(p)", "p.globalThis.Object.keys(q)", "globalThis.String?.(p)"] {
        assert_eq!(of(&format!("const x: any = {made};")), "either", "{made}");
    }
    assert_eq!(of("const Object = p; const x = Object.keys(q);"), "either");
    assert_eq!(of("const undefined = p; const x = undefined;"), "either");
}

#[test]
fn a_name_another_script_or_a_type_declaration_can_fill_can_be_either() {
    let read = "function f() { const y = x; return y === 1; }\n";
    assert_eq!(never(&format!("let x: any = {{}};\n{read}")), ["y either"]);
    assert_eq!(never(&format!("let x: any = {{}};\nexport {read}")), ["y undefined+null"]);
    assert_eq!(never(&format!("declare let x: any;\nexport {read}")), ["y either"]);
    assert_eq!(never(&format!("import x from 'x';\nexport {read}")), ["y either"]);
    assert_eq!(never("export namespace N {\n  export let x: any = {};\n  export function f() { const y = x; return y === 1; }\n}\n"), ["y either"]);
}

#[test]
fn a_direct_eval_or_a_with_leaves_every_name_and_call_of_the_file_able_to_be_either() {
    assert_eq!(of("let x: any = {}; eval(p);"), "either");
    assert_eq!(of("let x: any = {}; p.eval(q);"), NEITHER);
    assert_eq!(never("export function f(p: any) {\n  eval(p);\n  return Object.keys(p) === null;\n}\n"), ["keys either"]);
    let with = "function f(p) {\n  let x = {};\n  with (p) { x = null; }\n  return x === 1;\n}\nmodule.exports = f;\n";
    let said: Vec<_> = guards_of(with, "f.cjs").expect("it parses").into_iter().flat_map(|function| function.guards).map(|guard| guard.never).collect();
    assert_eq!(said, [None]);
}

#[test]
fn what_a_name_can_be_is_read_once_however_many_ways_lead_to_it() {
    let mut source = "export function f(p: any) {\n  let a0: any = {};\n".to_owned();
    for n in 1..200 {
        source.push_str(&format!("  let a{n}: any = p ? a{} : a{};\n", n - 1, n - 1));
    }
    source.push_str("  return a199 === 1;\n}\n");
    assert_eq!(never(&source), ["a199 undefined+null"]);
}

#[test]
fn locals_made_of_one_another_answer_the_same_in_whatever_order_they_are_asked() {
    let source = |asked: [&str; 3]| {
        let reads: String = asked.iter().map(|name| format!("  if ({name} === 1) return 1;\n")).collect();
        format!("export function f(p: any) {{\n  let a: any = {{}};\n  let b: any = a;\n  let c: any = p ? b : null;\n  b = c ?? 1;\n  a = b;\n{reads}}}\n")
    };
    for asked in [["a", "b", "c"], ["c", "b", "a"], ["b", "c", "a"]] {
        let mut said = never(&source(asked));
        said.sort();
        assert_eq!(said, ["a undefined+null", "b undefined+null", "c undefined"], "{asked:?}");
    }
}
