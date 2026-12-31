use super::*;
use variance_sense_instrument::native::cut;

fn effects(source: &str) -> Vec<(String, [bool; 5])> {
    handing_to(source, &[])
}

/// The functions that write module state or read directly, when the imports of `own` land on the repository's own source.
fn handing_to(source: &str, own: &[&str]) -> Vec<(String, [bool; 5])> {
    let own: Vec<String> = own.iter().map(|source| (*source).to_owned()).collect();
    effects_of(source, "f.ts", &own)
        .expect("it parses")
        .into_iter()
        .filter(|it| it.writes || it.clock || it.random || it.fetch)
        .map(|it| (it.address.split('\0').next().unwrap_or_default().to_owned(), [it.returns, it.writes, it.clock, it.random, it.fetch]))
        .collect()
}

#[test]
fn a_function_writing_a_module_variable_is_named_and_one_returning_a_local_is_not() {
    let source = "let total = 0;\nexport function sum(a: number, b: number) {\n  const s = a + b;\n  return s;\n}\nexport function add(n: number) {\n  total += n;\n}\n";
    assert_eq!(effects(source), [("add".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_member_of_a_module_binding_written_or_deleted_is_module_state_and_this_is_not() {
    let source = "const cache = { hits: { n: 0 } } as any;\nexport function hit() { cache.hits.n++; }\nexport function drop(k: string) { delete cache[k]; }\nexport function put(xs: any[]) { [cache.last] = xs; }\nexport class C { n = 0; bump() { this.n = 1; } }\n";
    let named: Vec<String> = effects(source).into_iter().map(|(name, _)| name).collect();
    assert_eq!(named, ["hit", "drop", "put"]);
}

#[test]
fn a_global_clock_random_source_or_fetch_is_named_and_a_binding_of_that_name_is_not() {
    let source = "export function stamp() { const at = Date.now(); if (at % 2) throw new Error('odd'); }\nexport function roll() { if (Math.random() > 0.5) throw new Error('x'); }\nexport async function ping() { await fetch('/ping'); }\nexport async function pinged(fetch: (url: string) => Promise<unknown>, now: () => number) { await fetch('/ping'); now(); }\nexport function made() { new Date(); }\n";
    assert_eq!(
        effects(source),
        [
            ("stamp".to_owned(), [false, false, true, false, false]),
            ("roll".to_owned(), [false, false, false, true, false]),
            ("ping".to_owned(), [false, false, false, false, true]),
            ("made".to_owned(), [false, false, true, false, false]),
        ]
    );
}

#[test]
fn a_direct_read_handed_to_a_call_is_shown_and_a_returned_one_still_marks_the_return() {
    let source = "declare function log(at: number): void;\nexport function tick() { log(Date.now()); }\nexport const elapsed = (from: number) => Date.now() - from;\n";
    assert_eq!(effects(source), [("elapsed".to_owned(), [true, false, true, false, false])]);
}

#[test]
fn a_write_inside_a_nested_function_is_that_function_s_and_a_local_of_the_same_name_is_not_module_state() {
    let source = "let total = 0;\nfunction each(xs: number[]) {\n  let total = 0;\n  xs.forEach((x) => { total += x; });\n}\nexport function all(xs: number[]) {\n  xs.forEach(function add(x) { total += x; });\n}\n";
    assert_eq!(effects(source), [("all/add".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn the_address_is_the_one_the_case_index_carries_the_region_by() {
    let source = "let n = 0;\nexport function f() { n = 1; }\n";
    let found = effects_of(source, "f.ts", &[]).expect("it parses");
    let block = cut(source, "f.ts", false).expect("it cuts").blocks.into_iter().find(|block| block.name == "f").expect("f is a region");
    assert_eq!(found[0].address, format!("f\0{}\01", block.path));
}

#[test]
fn a_site_after_text_that_is_not_ascii_lands_in_its_own_function() {
    let source = "let n = 0;\nconst s = 'ünïcödé';\nexport function f() { n = 1; }\n";
    assert_eq!(effects(source), [("f".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_module_that_does_not_parse_has_no_answer() {
    assert_eq!(effects_of("export const = ;", "f.ts", &[]), None);
}

#[test]
fn a_direct_read_is_handed_on_only_to_an_own_import_a_parameter_or_a_function_declaration() {
    let source = "import { log } from './log';\nfunction note(at: number): void {}\nexport function imported() { log(Date.now()); }\nexport function passed(record: (at: number) => void) { record(Date.now()); }\nexport function declared() { note(Date.now()); }\nexport function member() { log.info(Date.now()); }\n";
    assert_eq!(handing_to(source, &["./log"]), []);
}

#[test]
fn a_direct_read_handed_to_a_global_or_a_module_value_is_not_handed_on() {
    let source = "const events: number[] = [];\nexport function floor() { Math.floor(Math.random() * 3); }\nexport function json() { JSON.stringify(Date.now()); }\nexport function wrapped() { new Date(Date.now()); }\nexport function pushed() { events.push(Date.now()); }\n";
    assert_eq!(
        effects(source),
        [
            ("floor".to_owned(), [false, false, false, true, false]),
            ("json".to_owned(), [false, false, true, false, false]),
            ("wrapped".to_owned(), [false, false, true, false, false]),
            ("pushed".to_owned(), [false, false, true, false, false]),
        ]
    );
}

#[test]
fn fetch_on_the_global_object_and_date_called_without_new_are_direct_reads() {
    let source = "export async function a() { await globalThis.fetch('/a'); }\nexport async function b() { await window.fetch('/b'); }\nexport async function c() { await self.fetch('/c'); }\nexport function d() { Date(); }\n";
    assert_eq!(
        effects(source),
        [
            ("a".to_owned(), [false, false, false, false, true]),
            ("b".to_owned(), [false, false, false, false, true]),
            ("c".to_owned(), [false, false, false, false, true]),
            ("d".to_owned(), [false, false, true, false, false]),
        ]
    );
}

#[test]
fn performance_now_and_each_crypto_source_are_named_and_a_date_made_from_a_value_is_not_a_clock_read() {
    let source = "export function p() { performance.now(); }\nexport function g() { crypto.getRandomValues(new Uint8Array(4)); }\nexport function u() { crypto.randomUUID(); }\nexport function made(x: number) { new Date(x); }\n";
    assert_eq!(
        effects(source),
        [
            ("p".to_owned(), [false, false, true, false, false]),
            ("g".to_owned(), [false, false, false, true, false]),
            ("u".to_owned(), [false, false, false, true, false]),
        ]
    );
}

#[test]
fn a_function_with_several_effects_names_each() {
    let source = "let last = 0;\nexport function stamp() { last = Date.now(); }\n";
    assert_eq!(effects(source), [("stamp".to_owned(), [false, true, true, false, false])]);
}

#[test]
fn a_write_to_an_exported_binding_or_one_a_returning_or_exported_function_reads_is_seen() {
    let exported = "export let total = 0;\nexport function add(n: number) { total += n; }\n";
    assert_eq!(effects(exported), []);
    let returned = "const cache: Record<string, number> = {};\nexport function prime(k: string) { cache[k] = 1; }\nexport function has(k: string) { return k in cache; }\n";
    assert_eq!(effects(returned), []);
}

#[test]
fn a_write_only_a_function_that_returns_nothing_and_is_not_exported_reads_is_unseen() {
    let source = "const cache: Record<string, number> = {};\nexport function prime(k: string) { cache[k] = 1; }\nfunction peek(k: string) { cache[k]; }\n";
    assert_eq!(effects(source), [("prime".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_returning_reader_no_exported_function_reaches_does_not_show_the_write_and_one_an_export_calls_does() {
    let unreached = "let n = 0;\nexport function set() { n = 1; }\nfunction unused() { return n; }\n";
    assert_eq!(effects(unreached), [("set".to_owned(), [false, true, false, false, false])]);
    let reached = "let n = 0;\nexport function set() { n = 1; }\nfunction get() { return n; }\nexport function read() { return get(); }\n";
    assert_eq!(effects(reached), []);
    let chained = "let n = 0;\nexport function set() { n = 1; }\nconst get = () => n;\nfunction via() { return get(); }\nexport const read = () => via();\n";
    assert_eq!(effects(chained), []);
    let listed = "let n = 0;\nexport function set() { n = 1; }\nexport const api = { get: () => n };\n";
    assert_eq!(effects(listed), []);
    let cycle = "let n = 0;\nexport function set() { n = 1; }\nfunction a(): number { return b() + n; }\nfunction b(): number { return a(); }\n";
    assert_eq!(effects(cycle), [("set".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_written_binding_handed_to_a_call_a_story_records_is_seen_and_one_handed_to_a_package_is_not() {
    let handed = "let total = 0;\nexport function add(n: number, report: (t: number) => void) { total += n; report(total); }\n";
    assert_eq!(effects(handed), []);
    let packaged = "import { log } from 'pino';\nlet total = 0;\nexport function add(n: number) { total += n; log(total); }\n";
    assert_eq!(effects(packaged), [("add".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_returning_function_reading_a_local_of_the_same_name_does_not_show_the_write() {
    let source = "let total = 0;\nexport function add(n: number) { total += n; }\nexport function local() { const total = 1; return total; }\n";
    assert_eq!(effects(source), [("add".to_owned(), [false, true, false, false, false])]);
}

#[test]
fn a_direct_read_handed_to_a_package_import_is_not_handed_on_and_one_to_a_const_arrow_of_the_module_is() {
    let source = "import { log } from 'pino';\nimport { note } from './note';\nconst record = (at: number) => { void at; };\nexport function packaged() { log(Date.now()); }\nexport function local() { record(Date.now()); }\nexport function own() { note(Date.now()); }\n";
    assert_eq!(handing_to(source, &["./note"]), [("packaged".to_owned(), [false, false, true, false, false])]);
}

#[test]
fn a_read_inside_a_callback_credits_the_function_around_it_that_returns() {
    let source = "let items: number[] = [];\nexport function add(n: number) { items = [...items, n]; }\nexport function sum() { let s = 0; items.forEach((i) => { s += i; }); return s; }\n";
    assert_eq!(effects(source), []);
}

#[test]
fn an_anonymous_default_export_reading_the_binding_shows_the_write() {
    let source = "let total = 0;\nexport function add(n: number) { total += n; }\nexport default function () { console.log(total); }\n";
    assert_eq!(effects(source), []);
}

#[test]
fn a_read_in_a_parameter_default_is_the_seam_not_a_direct_read() {
    let source = "export function tick(now = Date.now()) { console.log(now); }\n";
    assert_eq!(effects(source), []);
}

#[test]
fn a_read_kept_in_a_local_and_handed_to_a_recorded_call_is_handed_on_and_one_handed_to_a_global_is_not() {
    let source = "import { report } from './report';\nexport function kept() { const t = Date.now(); report(t); }\nexport async function awaited() { const r = await fetch('/a'); report(r); }\nexport function logged() { const t = Date.now(); console.log(t); }\n";
    assert_eq!(handing_to(source, &["./report"]), [("logged".to_owned(), [false, false, true, false, false])]);
}

#[test]
fn a_write_to_a_member_of_an_imported_binding_is_not_this_module_s_state() {
    let source = "import { state } from './s';\nexport function bump() { state.count += 1; }\n";
    assert_eq!(effects(source), []);
}

#[test]
fn the_clock_and_random_sources_read_through_global_this_are_direct_reads() {
    let source = "export function a() { globalThis.Date.now(); }\nexport function b() { globalThis.Math.random(); }\nexport function c() { globalThis.crypto.randomUUID(); }\n";
    assert_eq!(
        effects(source),
        [
            ("a".to_owned(), [false, false, true, false, false]),
            ("b".to_owned(), [false, false, false, true, false]),
            ("c".to_owned(), [false, false, false, true, false]),
        ]
    );
}

#[test]
fn every_function_region_of_the_text_is_answered_and_one_doing_nothing_says_so() {
    let found = effects_of("export function a() { return 1; }\nexport function b() {}\n", "f.ts", &[]).expect("it parses");
    let named: Vec<(&str, bool)> = found.iter().map(|it| (it.address.split('\0').next().unwrap_or_default(), it.returns || it.writes || it.clock || it.random || it.fetch)).collect();
    assert_eq!(named, [("a", true), ("b", false)]);
}

#[test]
fn a_return_of_a_function_a_comment_leaves_out_is_not_the_return_of_the_one_around_it() {
    let source = "export function f(a) {\n  // variance-disable\n  const g = () => a * 2;\n  function h() { return a; }\n  // variance-enable\n  a.x = Date.now();\n}\n";
    assert_eq!(effects(source), [("f".to_owned(), [false, false, true, false, false])]);
}
