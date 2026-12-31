use crate::cut::cut;

fn code(source: &str, file: &str) -> String {
    cut(source, file, false).expect("it parses").code
}

#[test]
fn a_function_hands_its_bound_parameters_after_its_probe() {
    let out = code("function f(a, b, ...e) { return a }\n", "f.js");
    assert!(out.contains("{__va(1);__vaL&&__vaL(1,\"^a,b,e\",f,a,b,e); return (__vaL||__vaT)(1,\"<f\",a) }"), "{out}");
}

#[test]
fn a_function_whose_probe_moved_in_front_of_its_parameters_hands_them_in_its_body() {
    let out = code("function f(a, { b, c: [d] }, ...e) { return b }\n", "f.js");
    assert!(out.contains("{__vaL&&__vaL(1,\"~^a,b,d,e\",f,a,b,d,e); return (__vaL||__vaT)(1,\"<f\",b) }"), "{out}");
    let out = code("const g = (a, { b }) => a + b;\n", "f.js");
    assert!(out.contains("=> (__vaL&&__vaL(1,\"~^a,b\",g,a,b),(__vaL||__vaT)(1,\".\",a + b))"), "{out}");
}

#[test]
fn an_expression_arrow_hands_its_parameters_inside_the_expression() {
    let out = code("const g = (n) => n * 2;\n", "f.js");
    assert!(out.contains("(n) => (__va(1),__vaL&&__vaL(1,\"^n\",g,n),(__vaL||__vaT)(1,\".\",n * 2))"), "{out}");
}

#[test]
fn a_function_hands_its_parameters_after_its_directives() {
    let out = code("function f(a) { \"use strict\"; return a }\nfunction g(b) { 'use strict'\n return b }\n", "f.js");
    assert!(out.contains("\"use strict\";;__vaL&&__vaL(1,\"^a\",f,a); return (__vaL||__vaT)(1,\"<f\",a) }"), "{out}");
    assert!(out.contains("'use strict';__vaL&&__vaL(2,\"^b\",g,b);\n return (__vaL||__vaT)(2,\"<g\",b) }"), "{out}");
}

#[test]
fn a_function_names_the_paths_its_guards_test_and_hands_no_value_for_them() {
    let out = code("function f(o, key, n) {\n  if (o.constructor === undefined) return key[1] ? n : o.x;\n  return o.y?.z ?? n.length;\n}\n", "f.js");
    assert!(out.contains("__vaL&&__vaL(1,\"^o,key,n,o.constructor,key[1],o.y\",f,o,key,n);"), "{out}");
}

#[test]
fn a_path_whose_member_is_read_or_that_a_local_holds_is_named() {
    let out = code("function f(o, s, k) {\n  const ctor = o.constructor;\n  delete s.copy_[k];\n  return ctor === undefined || o.a.b;\n}\n", "f.js");
    assert!(out.contains("__vaL&&__vaL(1,\"^o,s,k,s.copy_,o.constructor,o.a\",f,o,s,k);"), "{out}");
    // A local that holds a parameter's path is that path, which the entry hands: nothing passes through for it.
    assert!(!out.contains("=ctor@"), "{out}");
}

#[test]
fn a_path_a_destructured_local_holds_is_named_where_a_nested_function_tests_it() {
    let out = code("function lock(props) {\n  const { returnFocus: r = false, persistent } = props;\n  const back = (el) => typeof r === 'function' || persistent === true;\n  return back;\n}\n", "f.js");
    assert!(out.contains("__vaL&&__vaL(1,\"^props,props.returnFocus,props.persistent\",lock,props);"), "{out}");
    assert!(!out.contains("=r@") && !out.contains("=persistent@"), "{out}");
}

#[test]
fn a_path_compared_with_no_literal_or_only_read_is_not_named() {
    let out = code("function f(o, p) {\n  return o.a === p.b ? o.c : p.d;\n}\n", "f.js");
    assert!(out.contains("__vaL&&__vaL(1,\"^o,p\",f,o,p);"), "{out}");
}

#[test]
fn a_value_a_guard_tests_that_is_no_parameter_passes_through_the_tap_where_the_guard_reads_it() {
    let out = code("async function f(v) {\n  const parts = split(v), n = 1;\n  const got = await load(v)\n  if (parts.length === 0 || !got) return null;\n  const kept = keep(v);\n  let base = v;\n  for (const k of v) base = step(base, k);\n  base.x = 1;\n  delete base.y;\n  base.z++;\n  return () => { const inner = g(); return (inner ? this.a.get(kept) ?? read() : n) + base.w };\n}\n", "f.js");
    // The function marks its entry's step, and each pass-through names its region: the tap puts the note on that
    // step, whatever region numbers a transformed text gives.
    assert!(out.contains("__vaL&&__vaL(1,\"@^v\",f,v);"), "{out}");
    // Read where the guard reads it, by its name and the line and column it starts at, and nowhere after its declaration.
    assert!(out.contains("if (__vaP(1,\"=parts@4:7\",parts).length === 0 || !__vaP(1,\"=got@4:30\",got)) {__va(3);return"), "{out}");
    assert!(out.contains("const parts = split(v), n = 1;\n"), "{out}");
    // A local no guard tests, a write, a delete, an update and a read in a nested function pass through nothing.
    assert!(!out.contains("=kept"), "{out}");
    assert!(!out.contains("=base@"), "{out}");
    // A call is wrapped whole, so its receiver stays its `this`; a nested function's guards are its own.
    assert!(out.contains("__vaL&&__vaL(8,\"@\");"), "{out}");
    assert!(out.contains("return (__vaP(8,\"=inner@11:45\",inner) ? __vaP(8,\"=get@11:53\",this.a.get(kept)) ?? read() : n) + base.w"), "{out}");
}

#[test]
fn a_local_written_again_passes_through_where_a_member_read_reads_it() {
    let out = code("function f(v) {\n  let base = v;\n  base = step(base);\n  return base.x;\n}\n", "f.js");
    assert!(out.contains("base = step(base);\n  return (__vaL||__vaT)(1,\"<f\",__vaP(1,\"=base@4:10\",base).x);"), "{out}");
}

#[test]
fn a_call_inside_an_optional_chain_is_not_wrapped_and_the_chain_is() {
    let out = code("function f(v) {\n  return v?.get() ?? (v?.get().x ?? 0);\n}\n", "f.js");
    assert!(out.contains("__vaP(1,\"=get@2:10\",v?.get()) ?? (v?.get().x ?? 0)"), "{out}");
}

#[test]
fn a_type_assertion_inside_an_optional_chain_does_not_end_it() {
    for chain in ["v?.items.get()?.x", "v?.items!.get()?.x"] {
        let out = code(&format!("function f(v) {{\n  return {chain};\n}}\n"), "f.ts");
        assert!(out.contains(&format!("(1,\"<f\",{chain});")), "{out}");
    }
}

#[test]
fn a_call_only_a_bare_condition_tests_passes_through_nothing_and_one_whose_value_is_picked_or_compared_does() {
    let out = code("function f(v) {\n  if (!isObjectish(v) || has(v)) return v ? ok(v) : 0;\n  while (more(v)) {}\n  const a = first(v) || [];\n  return a && size(v) > 1 && (keys(v).length || 0);\n}\n", "f.js");
    // A predicate's truth is all a condition reads of it: `if`, `!`, `?:`, `while` and the operands of a condition's `||`.
    for name in ["isObjectish", "has", "ok", "more"] {
        assert!(!out.contains(&format!("={name}@")), "{name}: {out}");
    }
    // `||` and `&&` used for their value hand the call's value on; a comparison and `.length` read more than its truth.
    assert!(out.contains("__vaP(1,\"=first@4:13\",first(v)) || []"), "{out}");
    assert!(out.contains("__vaP(1,\"=size@5:15\",size(v)) > 1"), "{out}");
    assert!(out.contains("__vaP(1,\"=keys@5:31\",keys(v)).length"), "{out}");
}

#[test]
fn a_name_the_function_does_not_bind_passes_through_nothing_whatever_its_own_shadow_is_called() {
    let out = code("function getFetch() {\n  if (typeof fetch === 'undefined') { const fetch = require('x'); return fetch }\n  return fetch\n}\n", "f.js");
    // The `typeof` of a global that is not there answers `undefined`; read through the tap, it would throw.
    assert!(out.contains("if (typeof fetch === 'undefined')"), "{out}");
    assert!(!out.contains("=fetch@"), "{out}");
}

#[test]
fn two_calls_of_one_callee_on_one_line_pass_through_under_two_sites() {
    let out = code("function f(ctx, k) {\n  return ctx.a.get(k) ?? ctx.b.get(k);\n}\n", "f.js");
    assert!(out.contains("__vaP(1,\"=get@2:10\",ctx.a.get(k)) ?? ctx.b.get(k)"), "{out}");
    let out = code("function f(ctx, k) {\n  return (ctx.a.get(k) ?? 0) + (ctx.b.get(k) ?? 1);\n}\n", "f.js");
    assert!(out.contains("(__vaP(1,\"=get@2:11\",ctx.a.get(k)) ?? 0) + (__vaP(1,\"=get@2:33\",ctx.b.get(k)) ?? 1)"), "{out}");
}

#[test]
fn a_local_whose_member_a_new_or_a_decorator_reads_passes_through_nothing_there() {
    let out = code("function f(v, k) {\n  const ns = load(v);\n  return [new ns.Thing(v), new ns[k](), new ns.a.B()];\n}\n", "f.js");
    // Wrapped, `new ns.Thing(v)` would construct the pass-through's answer and call `Thing` on it.
    assert!(out.contains("new ns.Thing(v), new ns[k](), new ns.a.B()"), "{out}");
    assert!(!out.contains("=ns@"), "{out}");
    let out = code("function f(v) {\n  const ns = load(v);\n  class A { @ns.dec m() {} }\n  return A;\n}\n", "f.ts");
    assert!(out.contains("@ns.dec m()"), "{out}");
    assert!(!out.contains("=ns@"), "{out}");
}

#[test]
fn a_class_field_a_function_declares_is_no_guard_of_that_function() {
    let out = code("function f(v) {\n  class A { p = g(v) ?? 1 }\n  return new A();\n}\n", "f.js");
    assert!(out.contains("p = g(v) ?? 1"), "{out}");
    assert!(!out.contains("=g@"), "{out}");
}

#[test]
fn a_comparison_with_what_no_note_can_spell_passes_through_nothing() {
    let out = code("function f() {\n  const undefined = 1, n = g(), m = g();\n  if (n === undefined) return 0;\n  return m > 1e999;\n}\n", "f.js");
    assert!(!out.contains("=n@") && !out.contains("=m@"), "{out}");
}

#[test]
fn every_call_a_chain_of_value_ors_can_give_passes_through() {
    let out = code("function f(v) {\n  return a(v) || b(v) || [];\n}\n", "f.js");
    assert!(out.contains("return (__vaL||__vaT)(1,\"<f\",__vaP(1,\"=a@2:10\",a(v)) || __vaP(1,\"=b@2:18\",b(v)) || []);"), "{out}");
}

#[test]
fn a_function_bound_to_a_name_hands_itself_first_so_the_tap_knows_whose_call_it_is() {
    for (source, handed) in [
        ("function List(a) { return a }\n", "__vaL(1,\"^a\",List,a)"),
        ("const List = (a) => a;\n", "__vaL(1,\"^a\",List,a)"),
        ("const List = function (a) { return a };\n", "__vaL(1,\"^a\",List,a)"),
        ("const Shown = function List(a) { return a };\n", "__vaL(1,\"^a\",List,a)"),
        // Whatever its parameters run first, the function it hands is still itself.
        ("function List(v = def()) { return v }\n", "__vaL(1,\"~^v\",List,v)"),
    ] {
        let out = code(source, "f.js");
        assert!(out.contains(handed), "{source}: {out}");
    }
    // No name, nothing handed, or a name the body declares again, which would be read in its dead zone.
    for (source, handed) in [
        ("export default function (a) { return a }\n", "__vaL(1,\"a\",a)"),
        ("items.map((a) => a);\n", "__vaL(1,\"a\",a)"),
        ("function List(a) { const List = a; return List }\n", "__vaL(1,\"a\",a)"),
    ] {
        let out = code(source, "f.js");
        assert!(out.contains(handed), "{source}: {out}");
    }
    assert!(!code("function List() { return 1 }\n", "f.js").contains("__vaL(1,"));
}

#[test]
fn a_function_whose_probe_moves_in_front_of_its_parameters_marks_its_entry_there() {
    let out = code("function f(v = def()) {\n  const got = load(v);\n  if (!got) return 0;\n  return 1;\n}\n", "f.js");
    // Marked before the default calls `def`, so no note stands on `def`'s step; the handed call is put back on the mark.
    assert!(out.contains("__va(1),__vaL&&__vaL(1,\"@\")"), "{out}");
    assert!(out.contains("__vaL&&__vaL(1,\"~^v\",f,v);"), "{out}");
    // With no guard to note for, what was handed over still needs the mark.
    let out = code("const f = (v, w = def()) => v;\n", "f.js");
    assert!(out.contains("__va(1),__vaL&&__vaL(1,\"@\")") && out.contains("__vaL&&__vaL(1,\"~^v,w\",f,v,w)"), "{out}");
}

#[test]
fn a_generator_and_a_function_with_no_parameters_hand_nothing() {
    let out = code("function* f(a) { yield a }\nfunction g() {}\n", "f.js");
    assert!(!out.contains("__vaL&&__vaL(1,"), "{out}");
    assert!(!out.contains("__vaL&&__vaL(2,\"^"), "{out}");
}

#[test]
fn a_named_function_says_where_it_ends_when_no_value_of_its_own_does() {
    let out = code("function f(a) { if (a) return; g() }\n", "f.js");
    assert!(out.contains("{__vaL&&__vaL(1,\".\");return;}"), "{out}");
    assert!(out.contains("g() ;__vaL&&__vaL(1,\".\")}"), "{out}");
    // What ends in a `return` or a `throw` has no end to fall off, and no name, none to say.
    for source in ["function f() { return 1 }\n", "function f() { throw 1 }\n", "function* f() { yield 1 }\n"] {
        let out = code(source, "f.js");
        assert!(!out.contains("\".\""), "{source}: {out}");
    }
}

#[test]
fn an_async_function_records_no_return() {
    for source in [
        "async function f(a) { for await (const x of a) use(x); }\n",
        "async function f(a) { if (a) return; return g() }\n",
        "const f = async (a) => g(a);\n",
    ] {
        let out = code(source, "f.js");
        assert!(!out.contains("\".\"") && !out.contains("\"<"), "{source}: {out}");
    }
}

#[test]
fn a_return_that_a_finally_follows_is_not_recorded() {
    let out = code("function f() { try { if (a) return; return g() } finally { h() } }\n", "f.js");
    assert!(!out.contains("\"<f") && !out.contains("\".\");return") && out.contains("\">f\""), "{out}");
    assert_eq!(out.matches("\".\"").count(), 1, "the end past the finally is one: {out}");
}

#[test]
fn a_return_from_an_active_iterator_waits_for_cleanup() {
    let source = "function f(xs) { for (const x of xs) { if (x) return; return use(x) } return 0 }\n";
    for entries in [false, true] {
        let out = cut(source, "f.js", entries).expect("it parses").code;
        assert!(out.contains("\">f\",use(x)"), "{out}");
        assert!(!out.contains("\".\");return"), "{out}");
        assert_eq!(out.matches("\"<f\"").count(), 1, "only the return after exhaustion ends the call: {out}");
    }
    let out = code("function f(xs) { for (const x in xs) return x }\n", "f.js");
    assert!(out.contains("\"<f\",x"), "for-in has no iterator to close: {out}");
}

#[test]
fn a_module_hands_what_it_declares_and_not_what_it_imports_or_erases() {
    let source = "import y from 'y';\nconst { a } = y, b = 1;\nexport function F() {}\nexport default class C {}\nclass D {}\ndeclare const z: number;\nenum E { A }\nexport type T = 1;\nfunction o(x: string): void;\nfunction o(x) {}\n";
    let out = code(source, "f.ts");
    assert!(out.ends_with(";__vaL&&__vaL(0,\"a,b,F,C,D,o\",a,b,F,C,D,o);__vaE();\n"), "{out}");
}

#[test]
fn a_named_function_hands_back_what_its_own_return_and_throw_give() {
    let source = "class Router { add(p) { if (!p) throw new Error(p); return p.length } }\nfunction f(a) { return a, 1 }\nfunction g(a) { return async () => { return await a } }\n";
    let out = code(source, "f.js");
    // The tap answers with the value it was handed; with no story `__vaT` does, so the value is computed once.
    assert!(out.contains("throw (__vaL||__vaT)(1,\"!Router/add\",new Error(p));"), "{out}");
    assert!(out.contains("return (__vaL||__vaT)(1,\"<Router/add\",p.length) }"), "{out}");
    assert!(out.contains("return (__vaL||__vaT)(5,\"<f\",(a, 1)) }"), "{out}");
    // A nested function's return is its own, and one with no name hands nothing back.
    assert!(out.contains("return (__vaL||__vaT)(6,\"<g\",async () =>"), "{out}");
    assert!(!out.contains("anon#0"), "{out}");
    // A callback is named by where it is written, and hands back under that name.
    let out = code("function f(xs) { return xs.map((x) => { return x * 2 }) }\n", "f.js");
    assert!(out.contains("return (__vaL||__vaT)(2,\"<f/map.arg0\",x * 2) }"), "{out}");
    // A function with no name, a generator and a bare `return` hand nothing back.
    for source in ["(function () { return 1 })();\n", "function* f() { return 1 }\n", "function f() { return }\n"] {
        assert!(!code(source, "f.js").contains("__vaT)("), "{source}");
    }
}

#[test]
fn a_module_that_declares_nothing_hands_nothing() {
    let out = code("import y from 'y';\ny();\n", "f.js");
    assert!(!out.contains("__vaL&&"), "{out}");
}

#[test]
fn a_subject_a_keyword_touches_passes_through_a_space_after_the_keyword() {
    for (keyword, body) in [
        ("else", "if(!e);else/a/.test(e)&&g()"),
        ("typeof", "let x=typeof/a/.exec(e)?1:2"),
        ("case", "switch(1){case/a/.test(e)&&1:g()}"),
        ("return", "return/a/.test(e)&&1"),
        ("throw", "throw/a/.exec(e)||1"),
        ("do", "do/a/.test(e)&&g();while(0)"),
        ("of", "for(let x of[g()].at(0)||[])g(x)"),
        ("in", "for(let x in[g()].at(0)||[])g(x)"),
    ] {
        // A generator's guards are none and a named function's `return` passes through the tap whole, so the function has no name.
        let source = format!("(function(e){{{body}}})()\n");
        let spaced = source.replacen(keyword, &format!("{keyword} "), 1);
        for entries in [false, true] {
            let out = cut(&source, "f.js", entries).expect("it parses").code;
            // `presence` opens a block between `else` or `do` and the statement.
            assert!(out.contains(&format!("{keyword} __vaP(1,")) || out.contains("; __vaP(1,"), "{out}");
            assert!(cut(&out, "f.js", entries).is_some(), "it still parses: {out}");
            let out = cut(&spaced, "f.js", entries).expect("it parses").code;
            assert!(out.contains("__vaP(1,") && !out.contains("  __vaP") && !out.contains("; __vaP"), "{keyword}, already spaced: {out}");
        }
    }
    // After punctuation nothing is added.
    let out = code("(function(e){g(/a/.test(e)&&1);let x=/a/.exec(e)||1})()\n", "f.js");
    assert!(out.contains("g(__vaP(1,") && out.contains("x=__vaP(1,"), "{out}");
}
