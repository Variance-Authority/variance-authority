//! The placement's tests: where probes go in a transformed text.

use super::*;

/// A map from `(generated line, column, original line, column)` points,
/// all of source 0, in generated order.
fn map(points: &[(u32, u32, u32, u32)]) -> String {
    let mut out = String::new();
    let (mut line, mut column, mut original_line, mut original_column) = (0u32, 0i64, 0i64, 0i64);
    for &(g_line, g_column, o_line, o_column) in points {
        while line < g_line {
            out.push(';');
            line += 1;
            column = 0;
        }
        if !out.is_empty() && !out.ends_with(';') {
            out.push(',');
        }
        out.push_str(&vlq(g_column as i64 - column));
        out.push('A');
        out.push_str(&vlq(o_line as i64 - original_line));
        out.push_str(&vlq(o_column as i64 - original_column));
        (column, original_line, original_column) = (g_column as i64, o_line as i64, o_column as i64);
    }
    out
}

/// The identity map of a text, one point per character.
fn identity(text: &str) -> String {
    let mut points = Vec::new();
    for (line, content) in text.split('\n').enumerate() {
        for column in 0..content.chars().count() as u32 {
            points.push((line as u32, column, line as u32, column));
        }
    }
    map(&points)
}

fn vlq(value: i64) -> String {
    let mut text = String::new();
    let mut rest = if value < 0 { ((-value) << 1) | 1 } else { value << 1 } as u64;
    loop {
        let mut digit = (rest & 31) as usize;
        rest >>= 5;
        if rest > 0 {
            digit |= 32;
        }
        text.push(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[digit] as char);
        if rest == 0 {
            return text;
        }
    }
}

#[test]
fn a_text_no_transform_changed_is_placed_as_it_is_cut() {
    let source = "export function f(x) {\n  if (x) return 1;\n  return 0;\n}\n";
    let placed = place(source, source, "f.js", &identity(source), 0, "f.js@00", false, false).expect("it parses");
    let mut cut = cut::cut(source, "f.js", false).expect("it parses");
    cut.code.insert_str(cut.header_byte, &header::for_blocks("f.js@00", &cut.blocks));
    assert_eq!(placed.cut.code, cut.code);
}

#[test]
fn a_type_the_transform_erased_keeps_its_regions_on_the_authored_text() {
    let authored = "export function f(x: number): number {\n  if (x) return 1;\n  return 0;\n}\n";
    let transformed = "export function f(x) {\n  if (x) return 1;\n  return 0;\n}\n";
    let mut points = vec![(0, 0, 0, 0), (0, 21, 0, 37)];
    for (line, text) in authored.lines().enumerate().skip(1) {
        for column in 0..text.len() as u32 {
            points.push((line as u32, column, line as u32, column));
        }
    }
    let placed = place(authored, transformed, "f.ts", &map(&points), 0, "f.ts@00", false, false).expect("it parses");
    let cut = cut::cut(authored, "f.ts", false).expect("it parses");
    assert_eq!(placed.cut.blocks.len(), cut.blocks.len());
    assert_eq!(placed.cut.source_digest, cut.source_digest);
    let mut expected = cut::cut(transformed, "f.js", false).expect("it parses");
    expected.code.insert_str(expected.header_byte, &header::for_blocks("f.ts@00", &cut.blocks));
    assert_eq!(placed.cut.code, expected.code);
}

#[test]
fn code_only_the_transform_wrote_carries_no_probe() {
    let authored = "export const a = 1;\n";
    let transformed = "export const a = 1;\nfunction helper() { return 2 }\n";
    let placed = place(authored, transformed, "a.js", "AAAA", 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function helper() {void 0; return 2 }"), "{}", placed.cut.code);
    assert_eq!(placed.cut.blocks.len(), 1);
}

#[test]
fn a_local_only_the_transform_wrote_a_function_for_is_handed_nothing() {
    let authored = "export const a = 1;\n";
    let transformed = "export const a = 1;\nfunction helper() { const got = load(); return got ? 1 : 2 }\n";
    let placed = place(authored, transformed, "a.js", "AAAA", 0, "a.js@00", false, false).expect("it parses");
    // No probe visits the function, so no step stands for what its call returned.
    assert!(!placed.cut.code.contains("\"=got@"), "{}", placed.cut.code);
    assert!(!placed.cut.code.contains("\"@"), "{}", placed.cut.code);
}

#[test]
fn a_function_hands_over_under_the_authored_region_its_probe_fires_and_one_only_the_transform_wrote_hands_nothing() {
    let authored = "function f(x) { const got = load(x); return got ? x : 0 }\n";
    let helper = "function helper(y) { return y }\n";
    let points: Vec<_> = (0..authored.len() as u32 - 1).map(|column| (1, column, 0, column)).collect();
    let placed = place(authored, &format!("{helper}{authored}"), "f.js", &map(&points), 0, "f.js@00", false, false).expect("it parses");
    let code = &placed.cut.code;
    assert!(code.contains("__va(1);__vaL&&__vaL(1,\"@^x\",f,x);"), "{code}");
    assert!(code.contains("__vaP(1,\"=got@1:45\",got) ? x : 0"), "{code}");
    assert!(code.contains("function helper(y) {void 0; return y }"), "{code}");
}

#[test]
fn a_function_fires_the_code_inlined_into_it_before_its_own_region_and_hands_over_under_that() {
    // `K` is module code and `g` another function: what is inlined of them fires first.
    let authored = "const K = 1;\nfunction f(x) { return x + K + g(x) }\nfunction g(y) { return y * 2 }\n";
    let transformed = "const K = 1;\nfunction f(x) { return x + 1 + x * 2 }\nfunction g(y) { return y * 2 }\n";
    let mut points: Vec<_> = (0..12).map(|column| (0, column, 0, column)).collect();
    points.extend((0..27).map(|column| (1, column, 1, column)));
    points.extend([(1, 27, 0, 10), (1, 31, 2, 23), (1, 36, 1, 36)]);
    points.extend((0..30).map(|column| (2, column, 2, column)));
    let placed = place(authored, transformed, "f.js", &map(&points), 0, "f.js@00", false, false).expect("it parses");
    let code = &placed.cut.code;
    assert!(code.contains("__va(0),__va(2),__va(1);__vaL&&__vaL(1,\"^x\",f,x);"), "{code}");
}

#[test]
fn a_region_with_no_origin_in_front_of_it_in_an_enclosing_region_is_module_code() {
    // With no map at all, nothing vouches for either function: both fire when
    // the module loads, over-charged rather than recorded as never running.
    let authored = "export function f() { return 1 }\nexport function g() { return 2 }\n";
    let transformed = "export function f() { return 1 }\n";
    let none = place(authored, transformed, "a.js", "", 0, "a.js@00", false, false).expect("it parses");
    assert!(none.cut.code.contains(".T();__va(1);__va(2);"), "{}", none.cut.code);
}

#[test]
fn an_awaited_resume_fires_each_authored_one_and_none_for_its_own() {
    let authored = "export async function f(p) { return await p }\n";
    let placed = place(authored, authored, "a.js", &identity(authored), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("__vaR(await p,2)"), "{}", placed.cut.code);
    let helper = "export async function f(p) { return await p }\nasync function h(q) { await q }\n";
    let placed = place(authored, helper, "a.js", &identity(authored), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("(await q)"), "{}", placed.cut.code);
    assert!(!placed.cut.code.contains("__vaR(await q"), "{}", placed.cut.code);
}

#[test]
fn the_map_back_names_the_transformed_columns() {
    let source = "export const a = () => 1;\n";
    let placed = place(source, source, "a.js", &identity(source), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.mappings.starts_with("AAAA"));
}

#[test]
fn a_region_without_an_origin_is_fired_by_the_code_enclosing_it_in_front_of_it() {
    // `g`'s text carries no origin. The nearest origin in front of it inside a
    // region enclosing it is the module's own code, `export function f() `,
    // so the module fires `g` when it loads: present whenever the module ran.
    // `f`'s body is in front of `g` too, but does not enclose it.
    let authored = "export function f() { return 1 }\nexport function g() { return 2 }\n";
    let points: Vec<_> = (0..32).map(|column| (0, column, 0, column)).collect();
    let placed = place(authored, authored, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(2);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function f() {__va(1); return (__vaL||__vaT)(1,\"<f\",1) }"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function g() {void 0; return 2 }"), "{}", placed.cut.code);
}

#[test]
fn a_region_with_only_a_sibling_in_front_of_it_is_module_code() {
    // Only `f`'s body is mapped: the one origin in front of `g` is in a region
    // that does not enclose it, so `g` fires when the module loads.
    let authored = "export function f() { return 1 }\nexport function g() { return 2 }\n";
    let points: Vec<_> = (20..32).map(|column| (0, column, 0, column)).collect();
    let placed = place(authored, authored, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(2);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function f() {__va(1); return (__vaL||__vaT)(1,\"<f\",1) }"), "{}", placed.cut.code);
}

#[test]
fn a_position_past_the_end_of_its_line_names_nothing_on_the_line_below() {
    // A step ahead of the map rewrote the import longer and answered no map, so
    // the map carries the longer line and its columns run past the file's. Read
    // as offsets they land in `helper`, which the module's load does not run.
    let authored = "import { fn } from './lib.js';\nfunction helper() { return 1 }\nexport const a = fn(helper);\n";
    let written = "const { fn } = globalThis.__A_GLOBAL_NAME_LONGER_THAN_THE_IMPORT_IT_REPLACES__;";
    let transformed = authored.replacen("import { fn } from './lib.js';", written, 1);
    let placed = place(authored, &transformed, "a.js", &identity(&transformed), 0, "a.js@00", false, false).expect("it parses");
    assert!(!placed.cut.code.contains(".T();__va(1);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function helper() {__va(1); return (__vaL||__vaT)(1,\"<helper\",1) }"), "{}", placed.cut.code);
}

#[test]
fn an_outlined_callback_is_module_code_not_the_component_s() {
    // An extractor that hoists a callback out of a component maps what it
    // wrote to the component's code. The component hands the callback out,
    // and a later test can call it without entering the component, so it is
    // fired when the module loads — not by the component, nor the sibling `h`.
    let authored = "export function h() { return 0 }\nexport function C(p) { const on = () => p; return on }\n";
    let transformed = "export function h() { return 0 }\nconst _on = (p) => () => p;\nexport function C(p) { const on = _on(p); return on }\n";
    let mut points: Vec<_> = (0..33).map(|column| (0, column, 0, column)).collect();
    // `C`'s line maps onto `C`'s authored line, up to `const on = `.
    points.extend((0..33).map(|column| (2, column, 1, column)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    let body = placed.cut.code.split("export function C(p) {").nth(1).expect("C");
    assert!(body.starts_with("__va(2);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains(".T();__va(3);"), "{}", placed.cut.code);
}

#[test]
fn the_carried_map_keeps_the_sources_and_moves_past_the_probes() {
    let source = "export const a = () => 1;\n";
    let placed = place(source, source, "a.js", &identity(source), 0, "a.js@00", false, true).expect("it parses");
    let own = placed.mappings;
    let carried = placed.carried.expect("carried");
    assert_eq!(carried.split(',').count(), identity(source).split(',').count());
    assert_ne!(carried, identity(source));
    let none = place(source, source, "a.js", &identity(source), 0, "a.js@00", false, false).expect("it parses");
    assert!(none.carried.is_none() && !own.is_empty());
}

#[test]
fn segments_read_only_the_named_source() {
    // Two segments on line 0: source 1 at column 0, then source 0 at column 4.
    let found = segments("ACAA,IDAA", 0, &[0], &[0], &[vec![], vec![]]);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].generated, 4);
}

#[test]
fn a_segment_in_a_line_s_indentation_is_read_at_the_token_after_it() {
    // esbuild maps column 0 of an indented line to its first token's origin.
    // Read there, the indentation sits in the function's region, and the
    // continuation after the `if` would fire on entry.
    let authored = "export function f(v) {\n  if (v) {\n    return 1;\n  }\n  return 2;\n}\n";
    let mut points = Vec::new();
    for (line, content) in authored.split('\n').enumerate() {
        let indent = content.len() - content.trim_start().len();
        if indent > 0 {
            points.push((line as u32, 0, line as u32, indent as u32));
        }
        for column in indent as u32..content.chars().count() as u32 {
            points.push((line as u32, column, line as u32, column));
        }
    }
    let placed = place(authored, authored, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    let entry = placed.cut.code.split("function f(v) {").nth(1).expect("the function").split('\n').next().unwrap();
    assert_eq!(entry.matches("__va(").count(), 1, "{}", placed.cut.code);
}

#[test]
fn a_header_on_a_line_of_its_own_keeps_both_maps() {
    // A module that is only a hashbang takes its header on the next line: the
    // maps still say where everything went.
    let source = "#!/usr/bin/env node";
    let placed = place(source, source, "a.js", &identity(source), 0, "a.js@00", false, true).expect("it parses");
    assert!(placed.cut.code.starts_with("#!/usr/bin/env node\n"), "{}", placed.cut.code);
    assert!(placed.mappings.starts_with("AAAA") && placed.mappings.contains(';'), "{}", placed.mappings);
    assert!(placed.carried.expect("carried").ends_with(';'));
}

#[test]
fn an_import_a_compiler_wrote_fires_nothing_from_the_code_it_names() {
    // esbuild maps the `react/jsx-runtime` import it adds to the first JSX
    // element: read as that code, the module would fire `f` on every load.
    let authored = "export function f() { return 1 }\n";
    let transformed = "import 'rt';\nexport function f() { return 1 }\n";
    let mut points = vec![(0, 0, 0, 22)];
    points.extend((0..32).map(|column| (1, column, 0, column)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(!placed.cut.code.contains(".T();__va(1);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function f() {__va(1); return (__vaL||__vaT)(1,\"<f\",1) }"), "{}", placed.cut.code);
}

#[test]
fn a_field_a_compiler_wrote_fires_nothing_from_the_constructor_it_names() {
    // A parameter property becomes a field mapped to the parameter: read as the
    // constructor's code, the module would fire it before anything is constructed.
    let authored = "class A { constructor(readonly w) { g(w) } }\n";
    let transformed = "class A { w; constructor(w) { this.w = w; g(w) } }\n";
    let mut points: Vec<_> = (0..10).map(|column| (0, column, 0, column)).collect();
    points.push((0, 10, 0, 31));
    points.extend((13..25).map(|column| (0, column, 0, column - 3)));
    points.push((0, 25, 0, 31));
    points.extend((42..50).map(|column| (0, column, 0, column - 6)));
    let placed = place(authored, transformed, "a.ts", &map(&points), 0, "a.ts@00", false, false).expect("it parses");
    assert!(!placed.cut.code.contains(".T();__va(1);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("constructor(w) {__va(1);"), "{}", placed.cut.code);
}

#[test]
fn a_field_a_compiler_wrote_in_a_function_fires_nothing_when_the_function_is_called() {
    let authored = "function f() { class A { constructor(readonly w) { g(w) } } return A }\n";
    let transformed = "function f() { class A { w; constructor(w) { this.w = w; g(w) } } return A }\n";
    let mut points: Vec<_> = (0..25).map(|column| (0, column, 0, column)).collect();
    points.push((0, 25, 0, 37));
    points.extend((28..40).map(|column| (0, column, 0, column - 3)));
    points.push((0, 40, 0, 37));
    // esbuild maps the brace that closes an indented class to the parameter too.
    points.extend((57..64).map(|column| (0, column, 0, column - 6)));
    points.push((0, 64, 0, 37));
    points.extend((65..76).map(|column| (0, column, 0, column - 6)));
    let placed = place(authored, transformed, "a.ts", &map(&points), 0, "a.ts@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function f() {__va(1); class A"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("constructor(w) {__va(2);"), "{}", placed.cut.code);
}

#[test]
fn a_field_with_a_value_still_fires_the_code_it_names() {
    // A value runs: a compiler that moved a helper's body into a static field runs it as the class is defined.
    let authored = "function h() { g() }\nclass A { static _ = h() }\n";
    let transformed = "class A { static _ = g(); }\n";
    let mut points: Vec<_> = (0..21).map(|column| (0, column, 1, column)).collect();
    points.extend((21..24).map(|column| (0, column, 0, column - 6)));
    let placed = place(authored, transformed, "a.ts", &map(&points), 0, "a.ts@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(1);class A"), "{}", placed.cut.code);
}

#[test]
fn an_indentation_mapped_apart_from_the_token_after_it_fires_nothing() {
    // esbuild's own maps: a line opens on the origin in front of it, here the
    // constructor's parameter, and the member after the indentation has its own.
    let place = |authored: &str, transformed: &str, mappings: &str| {
        place(authored, transformed, "a.ts", mappings, 0, "a.ts@00", false, false).expect("it parses").cut.code
    };
    let method = place(
        "class A {\n  constructor(readonly w: string) {}\n  m() { return 1 }\n}\n",
        "class A {\n  constructor(w) {\n    this.w = w;\n  }\n  w;\n  m() {\n    return 1;\n  }\n}\n",
        "AAAA,MAAM,EAAE;AAAA,EACN,YAAqB,GAAW;AAAX;AAAA,EAAY;AAAA,EAAZ;AAAA,EACrB,IAAI;AAAE,WAAO;AAAA,EAAE;AACjB;",
    );
    assert!(!method.contains(".T();__va(1);"), "{method}");
    let valued = place(
        "class A {\n  count = 0;\n  constructor(readonly w: string) {}\n}\n",
        "class A {\n  constructor(w) {\n    this.w = w;\n  }\n  w;\n  count = 0;\n}\n",
        "AAAA,MAAM,EAAE;AAAA,EAEN,YAAqB,GAAW;AAAX;AAAA,EAAY;AAAA,EAAZ;AAAA,EADrB,QAAQ;AAEV;",
    );
    assert!(!valued.contains(".T();__va(1);"), "{valued}");
    let within = place(
        "function f() {\n  class A {\n    constructor(readonly w: string) {}\n    m() { return 1 }\n  }\n  return A;\n}\n",
        "function f() {\n  class A {\n    constructor(w) {\n      this.w = w;\n    }\n    w;\n    m() {\n      return 1;\n    }\n  }\n  return A;\n}\n",
        "AAAA,SAAS,IAAI;AAAA,EACX,MAAM,EAAE;AAAA,IACN,YAAqB,GAAW;AAAX;AAAA,IAAY;AAAA,IAAZ;AAAA,IACrB,IAAI;AAAE,aAAO;AAAA,IAAE;AAAA,EACjB;AACA,SAAO;AACT;",
    );
    assert!(within.contains("function f() {__va(1);\n"), "{within}");
    // The same holds of any code: an outer loop does not record the inner one, which may turn no time.
    let loops = "export function f(rows) {\n  for (const row of rows) {\n    for (const cell of row) {\n      g(cell);\n    }\n  }\n}\n";
    let looped = place(loops, loops, "AAAO,gBAAS,EAAE,MAAM;AACtB,aAAW,OAAO,MAAM;AACtB,eAAW,QAAQ,KAAK;AACtB,QAAE,IAAI;AAAA,IACR;AAAA,EACF;AACF;");
    assert!(looped.contains("of rows) {__va(2);\n"), "{looped}");
}

#[test]
fn a_decorator_fires_the_code_it_names_and_the_field_it_decorates_does_not() {
    let authored = "function h() { g() }\nclass A { constructor(readonly x) {} }\n";
    let transformed = "class A { @g() w; accessor x; constructor(x) {} }\n";
    let mut points: Vec<_> = (0..10).map(|column| (0, column, 1, column)).collect();
    points.extend([(0, 10, 0, 15), (0, 15, 1, 31), (0, 18, 1, 31)]);
    points.extend((30..49).map(|column| (0, column, 1, column - 20)));
    let placed = place(authored, transformed, "a.ts", &map(&points), 0, "a.ts@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(1);class A"), "{}", placed.cut.code);
}

#[test]
fn an_import_the_author_wrote_still_fires_the_module_code_behind_it() {
    // Vitest hoists `vi.hoisted` above the imports and maps only the import it
    // moved: the factory behind it is fired by the module code in front of it.
    let authored = "import 'a';\nconst x = h(() => 1);\n";
    let transformed = "const x = h(() => 1);\nimport 'a';\n";
    let points: Vec<_> = (0..11).map(|column| (1, column, 0, column)).collect();
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(1);"), "{}", placed.cut.code);
}

#[test]
fn a_hoisted_declaration_with_no_origin_fires_at_load_not_at_its_holder_s_entry() {
    // `outer` hands out `inner`, hoisted above the code in front of it: a later
    // test calls `inner` without entering `outer`. Fired at `outer`'s entry, a
    // test that ran only `inner` would be recorded as not running it.
    let authored = "export function outer() { const v = 1; return inner; function inner() { return v } }\n";
    let points: Vec<_> = (0..51).map(|column| (0, column, 0, column)).collect();
    let placed = place(authored, authored, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains(".T();__va(2);"), "{}", placed.cut.code);
    assert!(placed.cut.code.contains("function outer() {__va(1); const"), "{}", placed.cut.code);
}

#[test]
fn a_branch_with_no_origin_fires_at_its_function_s_entry_not_a_compiler_s_branch() {
    // A memoising compiler wraps the code in front of the `if` in a branch of
    // its own, which a later render skips. The `if`, its `else` and what follows
    // run on every call, so they fire at the function's entry — and the
    // compiler's own `else` stands for no `else` the author wrote.
    let authored = "export function f(v) { g(v); if (v) { return 1 } return 2 }\n";
    let transformed = "export function f(v) { if ($) { g(v); } if (v) { return 1 } return 2 }\n";
    let mut points: Vec<_> = (0..23).map(|column| (0, column, 0, column)).collect();
    points.extend((32..37).map(|column| (0, column, 0, column - 9)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function f(v) {__va(1),__va(2),__va(3),__va(4);__vaL&&__vaL(1,\"^v\",f,v); if ($) {void 0; g(v); } else{void 0;}"), "{}", placed.cut.code);
}

#[test]
fn code_a_compiler_s_branch_holds_fires_at_the_function_s_entry() {
    // Only `g(v)` is mapped, and it sits in a memoising compiler's branch that a
    // cache hit skips. Fired there, a render that hit the cache would record `f`
    // as not running; fired at `f`'s entry, every call records it.
    let authored = "export function f(v) { g(v) }\n";
    let transformed = "export function f(v) { if ($) { g(v) } }\n";
    let points: Vec<_> = (32..36).map(|column| (0, column, 0, column - 9)).collect();
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function f(v) {__va(1);__vaL&&__vaL(1,\"^v\",f,v); if ($) {void 0; g(v) }"), "{}", placed.cut.code);
}

#[test]
fn a_compiler_s_branch_inside_the_author_s_fires_at_the_author_s() {
    // The compiler's `if ($)` holds code from the author's `if (v)`, as the
    // author's `if (v)` itself does: it stands for no branch of its own.
    let authored = "export function f(v) { if (v) { g(v) } }\n";
    let transformed = "export function f(v) { if (v) { if ($) { g(v) } } }\n";
    let mut points: Vec<_> = (0..32).map(|column| (0, column, 0, column)).collect();
    points.extend((41..45).map(|column| (0, column, 0, column - 9)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("if (v) {__va(2); if ($) {void 0; g(v) }"), "{}", placed.cut.code);
}

#[test]
fn an_author_s_branch_inside_a_compiler_s_branch_fires_at_the_region_around_the_compiler_s() {
    // The author's `if (v)` sits inside the compiler's `if ($)`, which a cache
    // hit skips: fired there, a render that hit the cache would record the
    // `then` as not running.
    let authored = "export function f(v) { if (v) { g(v) } }\n";
    let transformed = "export function f(v) { if ($) { if (v) { g(v) } } }\n";
    let mut points: Vec<_> = (0..23).map(|column| (0, column, 0, column)).collect();
    points.extend((32..47).map(|column| (0, column, 0, column - 9)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function f(v) {__va(1),__va(2),__va(3);__vaL&&__vaL(1,\"^v\",f,v); if ($) {void 0; if (v) {void 0; g(v) }"), "{}", placed.cut.code);
}

#[test]
fn a_region_whose_origin_a_compiler_moved_into_a_closure_fires_at_the_function_s_entry() {
    // The code in front of the `if` went into a closure the compiler wrote,
    // called later or never: fired at its entry, a call of `f` that never
    // called it would record the `if` as not running.
    let authored = "export function f(v) { g(v); if (v) { h() } }\n";
    let transformed = "export function f(v) { const k = () => { g(v); }; if (v) { h() } }\n";
    let mut points: Vec<_> = (0..23).map(|column| (0, column, 0, column)).collect();
    points.extend((41..46).map(|column| (0, column, 0, column - 18)));
    let placed = place(authored, transformed, "a.js", &map(&points), 0, "a.js@00", false, false).expect("it parses");
    assert!(placed.cut.code.contains("function f(v) {__va(1),__va(2),__va(3);__vaL&&__vaL(1,\"^v\",f,v); const k = () => {"), "{}", placed.cut.code);
}

#[test]
fn a_site_is_named_only_where_the_map_states_its_position() {
    // Two calls of one name on one line: a transform moved the first by as many columns as stand between them.
    let authored = "function f(ctx, k) { return (ctx.a.get(k) ?? 0) + (ctx.b.get(k) ?? 1) }\n";
    let transformed = "function f(ctx, k) { return (/*012345678901234567*/ctx.a.get(k) ?? 0) + (ctx.b.get(k) ?? 1) }\n";
    let prefix: Vec<_> = (0..30).map(|column| (0, column, 0, column)).collect();
    // A map that states nothing past the moved text names no site: counted on from the last position it states, the
    // first call would stand at the second's.
    let placed = place(authored, transformed, "f.js", &map(&prefix), 0, "f.js@00", false, false).expect("it parses");
    assert!(!placed.cut.code.contains("\"=get@"), "{}", placed.cut.code);
    // One that states where each call came from names each at its own.
    let mut points = prefix.clone();
    points.extend([(0, 51, 0, 29), (0, 73, 0, 51)]);
    let placed = place(authored, transformed, "f.js", &map(&points), 0, "f.js@00", false, false).expect("it parses");
    let code = &placed.cut.code;
    assert!(code.contains("__vaP(1,\"=get@1:30\",ctx.a.get(k))"), "{code}");
    assert!(code.contains("__vaP(1,\"=get@1:52\",ctx.b.get(k))"), "{code}");
}

#[test]
fn code_the_author_left_out_fires_nothing_in_a_transformed_text() {
    let source = "export async function f(xs) {\n  if (!xs) return 0;\n  /* variance-disable */\n  for (const x of xs) { if (x) await g(x); }\n  const ys = xs.map((x) => h(x) ?? 1);\n  /* variance-enable */\n  return ys.map((y) => y);\n}\n";
    // A transform may drop one comment of the two: what is left out is the authored text's to say.
    for transformed in [source.to_string(), source.replace("/* variance-enable */", "                     ")] {
        let placed = place(source, &transformed, "f.js", &identity(source), 0, "f.js@00", false, false).expect("it parses");
        let code = &placed.cut.code;
        let left = &code[code.find("for (const x").unwrap()..code.find("?? 1").unwrap()];
        assert!(!left.contains("__va"), "{left}");
        let regions = placed.cut.blocks.len();
        for ordinal in 1..regions {
            assert!(code.contains(&format!("__va({ordinal})")), "{ordinal} of {regions}: {code}");
        }
    }
}
