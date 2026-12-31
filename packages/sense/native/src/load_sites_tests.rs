use super::*;

/// Each site as `line kind name <from> @region`.
fn sites(source: &str) -> Vec<String> {
    sites_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .map(|it| {
            let from = it.from.map(|from| format!(" <{from}>")).unwrap_or_default();
            format!("{} {} {}{from}", it.line, it.kind, it.name)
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
    let go: Vec<(u32, bool)> = found.iter().filter(|it| it.name == "go").map(|it| (it.line, it.address.starts_with('\0'))).collect();
    assert_eq!(go.iter().map(|(line, _)| *line).collect::<Vec<_>>(), [2, 3, 4]);
    let top = &found.iter().find(|it| it.name == "wrap").expect("the call it is handed to").address;
    assert!(found.iter().filter(|it| it.name == "go").all(|it| it.address != *top), "{found:?}");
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
