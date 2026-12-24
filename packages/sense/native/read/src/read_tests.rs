//! The requests and exports a module records.

use oxc_allocator::Allocator;

use super::{read_module, Read};

#[path = "read_import_members_tests.rs"]
mod import_members;

fn read(source: &str) -> Read {
    read_module("a.ts", source, &Allocator::default(), false)
}

fn kinds(source: &str) -> Vec<(String, &'static str)> {
    read(source)
        .requests
        .into_iter()
        .map(|request| (request.value, request.kind.as_str()))
        .collect()
}

#[test]
fn inline_type_bindings_get_a_type_request_and_keep_the_statement_load() {
    let source = concat!(
        "import type { A } from './a';\n",
        "import { type B } from './b';\n",
        "import { type C, D } from './c';\n",
        "import type {} from './d';\n",
        "export type { E } from './e';\n",
        "export { type F } from './f';\n",
        "export type * from './g';\n",
    );
    assert_eq!(
        kinds(source),
        [
            ("./a", "type"),
            ("./b", "imports"),
            ("./b", "type"),
            ("./c", "imports"),
            ("./c", "type"),
            ("./d", "type"),
            ("./e", "type"),
            ("./f", "reexports"),
            ("./f", "type"),
            ("./g", "type"),
        ]
        .map(|(value, kind)| (value.to_owned(), kind))
    );
}

#[test]
fn an_inline_type_name_is_still_type_only_itself() {
    let rows = read("import { type B } from './b';\n").requests;
    assert!(rows[0].bindings.is_empty());
    assert_eq!(rows[1].bindings.iter().map(|b| (b.imported.as_str(), b.type_only)).collect::<Vec<_>>(), [("B", true)]);
}

#[test]
fn a_republished_request_groups_statements_with_the_same_resolution_kind() {
    assert_eq!(
        kinds("export type { A } from './x';\nexport { type B } from './x';\n"),
        [("./x".to_owned(), "type"), ("./x".to_owned(), "reexports")]
    );
    assert_eq!(
        kinds("export type { A } from './x';\nexport type * from './x';\n"),
        [("./x".to_owned(), "type")]
    );
}

/// Each `(value, line)` a read takes for a request, and the reason it gives for
/// what it could not read.
fn required(file: &str, source: &str) -> (Vec<(String, u32)>, Option<String>) {
    let read = read_module(file, source, &Allocator::default(), false);
    let found = read.requests.into_iter().map(|request| (request.value, request.line)).collect();
    (found, read.unknown)
}

#[test]
fn a_require_written_in_a_comment_or_a_string_is_not_a_call() {
    let source = concat!(
        "// require('./line')\n",
        "/* require('./block') */\n",
        "const text = \"require('./string')\";\n",
        "const template = `require('./template')`;\n",
        "const real = require('./real');\n",
        "// require(name)\n",
        "const quoted = 'require(name)';\n",
    );
    assert_eq!(required("a.cjs", source), (vec![("./real".to_owned(), 5)], None));
}

#[test]
fn a_require_reads_a_template_without_expressions_and_skips_its_methods() {
    let source = concat!(
        "const a = require(`./plain`);\n",
        "const where = require.resolve('./resolved');\n",
        "const b = require(\n  './split'\n);\n",
    );
    assert_eq!(
        required("a.cjs", source),
        (vec![("./plain".to_owned(), 1), ("./split".to_owned(), 3)], None)
    );
}

#[test]
fn a_require_whose_specifier_is_not_a_constant_is_counted_unread() {
    let (found, unknown) = required("a.cjs", "const a = require(`./${name}`);\nconst b = require(name);\nconst c = require();\n");
    assert_eq!(found, []);
    assert_eq!(unknown.as_deref(), Some("3 `require()` call(s) with a specifier this cannot read"));
}

#[test]
fn an_import_equals_require_is_an_import() {
    let (found, unknown) = required("a.ts", "import fs = require('node:fs');\n// import x = require('./comment');\n");
    assert_eq!((found, unknown), (vec![("node:fs".to_owned(), 1)], None));
}

#[test]
fn an_import_equals_no_text_holds_is_counted_unread() {
    let (found, unknown) = required("a.ts", "import a = require('\\uD800');\n");
    assert_eq!(found, []);
    assert_eq!(unknown.as_deref(), Some("1 `require()` call(s) with a specifier this cannot read"));
}

#[test]
fn an_import_or_export_no_text_holds_is_counted_unread() {
    let forms = ["import '\\uD800';", "import { a } from '\\uD800';", "import type { A } from '\\uD800';", "export { a } from '\\uD800';", "export * from '\\uD800';", "export * as n from '\\uD800';", "export type A = import('\\uD800').B;"];
    let unread = Some("1 import(s) or export(s) with a specifier this cannot read".to_owned());
    for form in forms {
        assert_eq!(required("a.ts", form), (vec![], unread.clone()), "{form}");
    }
}

/// Each `(value, kind, line)` a read takes, and the reason it gives for what it could not read.
fn loaded(file: &str, source: &str) -> (Vec<(String, &'static str, u32)>, Option<String>) {
    let read = read_module(file, source, &Allocator::default(), false);
    let found = read.requests.into_iter().map(|request| (request.value, request.kind.as_str(), request.line)).collect();
    (found, read.unknown)
}

#[test]
fn an_import_call_reads_a_template_without_expressions() {
    assert_eq!(loaded("a.ts", "const a = import(`./plain`);\n"), (vec![("./plain".to_owned(), "dynamic", 1)], None));
}

#[test]
fn an_import_call_of_a_joined_string_is_not_read() {
    // The text between the parentheses opens and closes with a quote, which is
    // all the text reading checked, so `a' + 'b` was a specifier.
    let (found, unknown) = loaded("a.ts", "const a = import('a' + 'b');\n");
    assert_eq!(found, []);
    assert_eq!(unknown.as_deref(), Some("an `import()` whose specifier is not a literal"));
}

#[test]
fn an_import_call_written_in_a_comment_or_a_string_is_not_a_call() {
    let source = concat!(
        "// import('./line')\n",
        "const text = \"import('./string')\";\n",
        "const real = import('./real');\n",
    );
    assert_eq!(loaded("a.ts", source), (vec![("./real".to_owned(), "dynamic", 3)], None));
}

#[test]
fn module_require_is_a_require_and_another_object_s_is_not() {
    let source = concat!(
        "const a = module.require('./module');\n",
        "const b = loader.require('./loader');\n",
        "const c = module.require(name);\n",
    );
    let (found, unknown) = loaded("a.cjs", source);
    assert_eq!(found, [("./module".to_owned(), "imports", 1)]);
    assert_eq!(unknown.as_deref(), Some("1 `require()` call(s) with a specifier this cannot read"));
}

#[test]
fn a_namespace_imported_and_exported_by_its_local_name_is_passed_on_as_export_star_as() {
    // `import * as g; export { g }` is `export * as g from`: the record keeps
    // it a local export, since the name binds a namespace object, and the
    // reader passes it on as the module record passes a named import it exports.
    let source = concat!(
        "import * as g from './greet';\n",
        "import { other, type T } from './greet';\n",
        "import type * as Types from './greet';\n",
        "export { g, g as h, other, Types, type g as G, T };\n",
    );
    let read = read(source);
    assert!(read.exports.iter().all(|it| it.from.as_deref() == Some("./greet")));
    let mut exports: Vec<_> = read.exports.iter()
        .map(|it| (it.exported.as_deref().unwrap(), it.imported.as_deref().unwrap(), it.type_only))
        .collect();
    exports.sort();
    assert_eq!(
        exports,
        [("G", "*", true), ("T", "T", true), ("Types", "*", true), ("g", "*", false), ("h", "*", false), ("other", "other", false)]
    );
    let republished: Vec<_> = read.requests.iter().filter(|it| it.republishes).collect();
    assert_eq!(republished.iter().map(|it| (it.value.as_str(), it.kind.as_str())).collect::<Vec<_>>(), [("./greet", "reexports"), ("./greet", "type")]);
    assert!(republished.iter().all(|it| it.bindings.iter().all(|binding| binding.type_only == (it.kind.as_str() == "type"))));
    // Passed on by name, the namespace does not go on whole from its import.
    assert!(read.members.is_empty());
}

#[test]
fn an_import_exported_as_the_default_is_passed_on_as_the_export_list_passes_it() {
    // `export default a` is an expression to the module record, which keeps it
    // a local export; an importer gets what `export { a as default }` gives it.
    let shape = |source: &str| {
        let read = read(source);
        let exports: Vec<_> = read.exports.iter()
            .map(|it| (it.exported.clone(), it.local.clone(), it.from.clone(), it.imported.clone(), it.type_only))
            .collect();
        let republished: Vec<_> = read.requests.iter().filter(|it| it.republishes)
            .map(|it| (it.value.clone(), it.kind.as_str(), it.bindings.iter().map(|one| (one.imported.clone(), one.local.clone(), one.type_only)).collect::<Vec<_>>()))
            .collect();
        (exports, republished)
    };
    for import in ["import a from './a';", "import { a } from './a';", "import { b as a } from './a';", "import type a from './a';", "import { type a } from './a';"] {
        let default = shape(&format!("{import}\nexport default a;\n"));
        assert_eq!(default, shape(&format!("{import}\nexport {{ a as default }};\n")), "{import}");
        assert_eq!(default.0[0].2.as_deref(), Some("./a"), "{import}");
    }
}

#[test]
fn a_default_export_of_a_declaration_or_of_a_namespace_stays_the_file_s_own() {
    for source in ["const a = 1;\nexport default a;\n", "import * as a from './a';\nexport default a;\n", "import a from './a';\nexport default a();\n", "import type { a } from './a';\nconst a = 1;\nexport default a;\n"] {
        let read = read(source);
        assert_eq!(read.exports[0].from, None, "{source}");
        assert!(read.requests.iter().all(|it| !it.republishes), "{source}");
    }
}

#[test]
fn a_type_of_the_same_name_leaves_the_default_export_of_an_import_passed_on() {
    for declared in ["type a = string;", "interface a {}"] {
        let read = read(&format!("import {{ a }} from './a';\n{declared}\nexport default a;\n"));
        assert_eq!(read.exports[0].from.as_deref(), Some("./a"), "{declared}");
        assert_eq!(read.exports[0].imported.as_deref(), Some("a"), "{declared}");
    }
}

#[test]
fn an_anonymous_default_export_binds_the_declaration_named_default() {
    // `export default function () {}` has no identifier, and the harvest names
    // its declaration `default`, so the export binds that name as a named
    // default binds its own.
    let read = read("export default function (name: string): string {\n  return name;\n}\n");
    let exports: Vec<_> = read.exports.iter().map(|it| (it.exported.clone(), it.local.clone())).collect();
    assert_eq!(exports, [(Some("default".to_owned()), Some("default".to_owned()))]);
}
