use super::*;

/// Each site as `line kind name <from>`, with `?` after the kind of one that may not run.
fn sites(source: &str) -> Vec<String> {
    sites_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .map(|it| {
            let from = it.from.map(|from| format!(" <{from}>")).unwrap_or_default();
            format!("{} {}{} {}{from}", it.line, it.kind, if it.conditional { "?" } else { "" }, it.name)
        })
        .collect()
}

#[test]
fn a_call_and_a_new_at_the_top_level_are_named_with_their_line_and_one_in_a_function_is_not() {
    let source = "import { made, Store } from './made.js';\nexport const one = made();\nexport const store = new Store();\nexport function later() { return made(); }\nexport const arrow = () => new Store();\n";
    assert_eq!(sites(source), ["2 call made <./made.js>", "3 new Store <./made.js>"]);
}

#[test]
fn a_class_runs_its_extends_static_fields_blocks_decorators_and_computed_keys_and_no_instance_field_or_method() {
    let source = "import { Base, mark, key, value } from './b.js';\n@mark\nexport class C extends Base {\n  static s = value(1);\n  i = value(2);\n  static { value(3); }\n  [key()]() { value(4); }\n  constructor() { super(); value(5); }\n}\n";
    assert_eq!(
        sites(source),
        ["2 call mark <./b.js>", "3 extends Base <./b.js>", "4 call value <./b.js>", "6 call value <./b.js>", "7 call key <./b.js>"]
    );
}

#[test]
fn a_function_handed_to_a_call_or_called_where_it_is_written_is_answered_under_its_own_region() {
    let source = "import { wrap, go } from './w.js';\nexport const a = wrap(() => go(1));\nexport const b = wrap({ on: { run() { go(2); } } });\n(() => { go(3); })();\nexport const c = wrap(function named() { return () => go(4); });\n";
    let found = sites_of(source, "f.ts").expect("it parses");
    let go: Vec<(u32, bool)> = found.iter().filter(|it| it.name == "go").map(|it| (it.line, it.regions[0].starts_with('\0'))).collect();
    assert_eq!(go.iter().map(|(line, _)| *line).collect::<Vec<_>>(), [2, 3, 4]);
    let top = &found.iter().find(|it| it.name == "wrap").expect("the call it is handed to").regions[0];
    assert!(found.iter().filter(|it| it.name == "go").all(|it| it.regions[0] != *top), "{found:?}");
    assert!(found.iter().any(|it| it.name == "(function)" && it.line == 4));
}

#[test]
fn a_global_s_call_is_not_named_and_what_an_import_or_a_function_here_made_is() {
    let source = "import express from 'express';\nimport * as z from 'zod';\nfunction local() { return new Map(); }\nconst seen = new Map();\nseen.set('a', 1);\nObject.freeze(seen);\nconst app = express();\napp.get('/', local);\nexport const shape = z.object({}).strict();\nexport const made = local();\nmade.clear();\nclass Err extends Error {}\nexport const names = ['a'].map(String);\n";
    assert_eq!(
        sites(source),
        ["7 call express <express>", "8 call app.get <express>", "9 call z.object <zod>", "10 call local", "11 call made.clear"]
    );
}

#[test]
fn a_required_module_is_an_import_and_a_name_initialised_through_itself_ends() {
    let source = "const { run } = require('./run.js');\nrun();\nrequire('./other.js').start();\nvar a = b(); var b = a();\n";
    assert_eq!(sites(source), ["2 call run <./run.js>", "3 call require('./other.js').start <./other.js>"]);
}

#[test]
fn what_a_comment_leaves_out_is_not_named_and_a_text_that_does_not_parse_has_no_answer() {
    let source = "import { made } from './made.js';\n// variance-disable\nmade();\n// variance-enable\nmade();\n";
    assert_eq!(sites(source), ["5 call made <./made.js>"]);
    assert_eq!(sites_of("const = ;", "f.ts"), None);
}

#[test]
fn every_spelling_of_a_load_gives_the_module_it_loads() {
    let source = "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nconst { a } = module.require('./a.js');\na();\nconst { b } = require(`./b.js`);\nb();\nconst { c } = load('./c.js');\nc();\nconst { d } = await import('./d.js');\nd();\nconst m = await import('./m.js');\nm.go();\n(await import('./n.js')).go();\nimport e = require('./e.js');\ne.go();\n";
    assert_eq!(
        sites(source)[1..],
        ["4 call a <./a.js>", "6 call b <./b.js>", "8 call c <./c.js>", "10 call d <./d.js>", "12 call m.go <./m.js>", "13 call (await import('./n.js')).go <./n.js>", "15 call e.go <./e.js>"]
    );
}

#[test]
fn a_use_is_named_by_its_text_on_one_line_and_a_chain_by_its_first_call() {
    let source = "import { a, z } from './a.js';\na[z]();\na\n  .b\n  .c();\nz.object({}).strict();\n";
    assert_eq!(sites(source), ["2 call a[z] <./a.js>", "3 call a .b .c <./a.js>", "6 call z.object <./a.js>"]);
}

#[test]
fn a_method_of_an_imported_value_is_named_whatever_it_is_called() {
    let source = "import { KINDS, router } from './kinds.js';\nimport { toRow } from './row.js';\nKINDS.map(toRow);\nrouter.match('/');\n[1].map(toRow);\n";
    assert_eq!(sites(source), ["3 call KINDS.map <./kinds.js>", "4 call router.match <./kinds.js>"]);
}

#[test]
fn a_name_assigned_again_leads_nowhere_and_one_never_assigned_again_leads_to_its_value() {
    let source = "import { made, other } from './m.js';\nlet app = made();\napp = other();\napp.get('/');\nlet kept = made();\nkept.get('/');\n";
    assert_eq!(sites(source), ["2 call made <./m.js>", "3 call other <./m.js>", "5 call made <./m.js>", "6 call kept.get <./m.js>"]);
}

#[test]
fn a_default_of_a_parameter_or_of_an_assignment_may_be_passed_over() {
    let source = "import { make } from './m.js';\nlet y, z;\n((x = make()) => x)(1);\n({ y = make() } = {});\n({ a: z = make() } = {});\n";
    let found = sites(source);
    assert_eq!(found.iter().filter(|it| it.contains("make")).collect::<Vec<_>>(), ["3 call? make <./m.js>", "4 call? make <./m.js>", "5 call? make <./m.js>"]);
}

#[test]
fn a_use_an_expression_may_pass_over_says_so() {
    let source = "import { a, b, c } from './a.js';\na() && b();\na() ? b() : c();\na() ?? b();\na()?.go(b());\na?.(b());\nlet x; x ||= a();\nconst { y = a() } = b();\n";
    assert_eq!(
        sites(source).iter().map(|it| it.trim_end_matches(" <./a.js>")).collect::<Vec<_>>(),
        ["2 call a", "2 call? b", "3 call a", "3 call? b", "3 call? c", "4 call a", "4 call? b", "5 call a", "5 call? b", "6 call? a", "6 call? b", "7 call? a", "8 call? a", "8 call b"]
    );
}

#[test]
fn a_parameter_s_decorator_runs_with_its_class() {
    let source = "import { inject, made } from './i.js';\nexport class C {\n  constructor(@inject('a') a = made()) {}\n  run(@inject('b') b) {}\n}\n";
    assert_eq!(sites(source), ["3 call inject <./i.js>", "4 call inject <./i.js>"]);
}

#[test]
fn a_use_names_every_region_around_it_up_to_its_function_or_the_module() {
    let source = "import { a } from './a.js';\nif (a) { a(); }\nfunction run() { if (a) return; }\nexport const c = a(() => { if (a) { a(); } });\n";
    let found = sites_of(source, "f.ts").expect("it parses");
    let regions = |line: u32| found.iter().rfind(|it| it.line == line).expect("a site").regions.clone();
    assert_eq!(regions(2).len(), 2, "{found:?}");
    assert_eq!(regions(2)[1], "\0module\01");
    let handed = regions(4);
    assert_eq!(handed.len(), 2, "{found:?}");
    assert!(!handed.contains(&"\0module\01".to_owned()), "{found:?}");
}

#[test]
fn a_use_no_region_tells_apart_from_the_code_around_it_says_it_may_not_have_run() {
    let source = "import { a, b } from './a.js';\na()?.[b()];\na[b()];\nswitch (a()) {\n  case b():\n    break;\n  case a.later():\n}\ntry {\n  a.first();\n  a.second();\n} catch { b.caught(); } finally { b.last(); }\n";
    assert_eq!(
        sites(source).iter().map(|it| it.trim_end_matches(" <./a.js>")).collect::<Vec<_>>(),
        ["2 call a", "2 call? b", "3 call b", "4 call a", "5 call b", "7 call? a.later", "10 call? a.first", "11 call? a.second", "12 call b.caught", "12 call b.last"]
    );
}

#[test]
fn a_generator_handed_to_a_call_is_answered_under_its_own_region() {
    let found = sites_of("import { spawn, go } from './w.js';\nspawn(function* () { go(); });\n", "f.ts").expect("it parses");
    assert_eq!(found.iter().map(|it| it.name.as_str()).collect::<Vec<_>>(), ["spawn", "go"]);
    assert_ne!(found[0].regions, found[1].regions);
}

#[test]
fn what_a_loop_may_end_before_it_reaches_says_it_may_not_have_run() {
    let source = "import { a, b } from './a.js';\nfor (a.init(); a.test(); a.update()) { break; }\ndo { break; } while (b.test());\nwhile (a.first()) {}\nfor (b[a.left()] of b.right()) {}\nfor (b[a.left()] in b.right()) {}\n";
    assert_eq!(
        sites(source).iter().map(|it| it.trim_end_matches(" <./a.js>")).collect::<Vec<_>>(),
        ["2 call a.init", "2 call a.test", "2 call? a.update", "3 call? b.test", "4 call a.first", "5 call? a.left", "5 call b.right", "6 call? a.left", "6 call b.right"]
    );
}

#[test]
fn a_require_made_for_another_file_names_no_module_of_this_one() {
    let source = "import { createRequire } from 'node:module';\nconst load = createRequire('/other/file.js');\nconst { a } = load('./a.js');\na();\nload('./b.js').go();\n";
    assert_eq!(sites(source), ["2 call createRequire <node:module>"]);
}

#[test]
fn a_use_after_an_early_return_is_answered_under_the_code_after_it() {
    let source = "import { on, go } from './w.js';\n(() => { if (on) return; go(); })();\n";
    let found = sites_of(source, "f.ts").expect("it parses");
    let go = found.iter().find(|it| it.name == "go").expect("the call is written");
    assert_eq!((go.regions.len(), go.conditional), (2, false), "{go:?}");
}
