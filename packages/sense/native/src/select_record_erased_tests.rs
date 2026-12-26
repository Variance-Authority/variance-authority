use super::binds_only;

#[test]
fn text_the_compiler_removes_only_binds() {
    for text in [
        "interface A { b: 1 }",
        "type A = 1;\nexport type B = 2;",
        "declare const a: 1;",
        "declare class A {}",
        "declare module 'a' {}",
        "const enum A { B }",
        "function a(b: 1): void;",
        "import type { A } from './a.js';",
        "export type { A } from './a.js';",
        "export type * from './a.js';",
        "export { a };",
        "export default interface A {}",
    ] {
        assert!(binds_only(text), "{text}");
    }
}

#[test]
fn text_that_runs_or_is_no_statement_does_not() {
    for text in [
        "",
        "// a comment",
        "}",
        "  return 1;",
        "'use strict';",
        "const a = 1;",
        "function a() {}",
        "enum A { B }",
        "import './a.js';",
        "import { type A } from './a.js';",
        "export { type A } from './a.js';",
        "export * from './a.js';",
        "export default 1;",
        "type A = 1;\nrun();",
    ] {
        assert!(!binds_only(text), "{text}");
    }
}
