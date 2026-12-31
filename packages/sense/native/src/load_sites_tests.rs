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
        ["4 call a <./a.js>", "6 call b <./b.js>", "8 call c <./c.js>", "10 call d <./d.js>", "12 call m.go <./m.js>", "13 call import('./n.js').go <./n.js>", "15 call e.go <./e.js>"]
    );
}

#[test]
fn a_method_that_only_reads_a_value_is_not_named_unless_the_module_itself_has_it() {
    let source = "import { KINDS, list } from './kinds.js';\nimport * as r from 'ramda';\nimport _ from 'lodash';\nconst own = {};\nKINDS.indexOf('a');\nKINDS.all.filter(Boolean);\nown.hasOwnProperty('a');\nr.map(own);\n_.filter(own);\nrequire('./r.js').map(own);\nlist.push(1);\nlist.init.call(own);\n";
    assert_eq!(
        sites(source),
        ["8 call r.map <ramda>", "9 call _.filter <lodash>", "10 call require('./r.js').map <./r.js>", "11 call list.push <./kinds.js>", "12 call list.init.call <./kinds.js>"]
    );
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
