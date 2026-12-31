//! What a file writes where it calls or renders a name.

use std::collections::BTreeSet;

use super::{calls, Calls, Reached, Slot};

/// What `line` writes, after an import of `greet`.
fn read(line: &str) -> Calls {
    let source = format!("import {{ greet }} from 'lib'; import * as lib from 'lib';\n{line}\n");
    let reached = Reached { locals: BTreeSet::from(["greet"]), members: BTreeSet::from([(2, "greet")]) };
    calls("a.tsx", &source, &reached).expect("the source parses")
}

/// The slots of [`read`], each with its literals and its keys, as one line.
fn slots(line: &str) -> String {
    let said = read(line).slots.into_iter().map(|(slot, written)| {
        let at = match slot { Slot::Argument(at) => at.to_string(), Slot::Attribute(name) => name };
        let keys = written.keys.into_iter().map(|(key, values)| format!(".{key}={}", values.into_iter().collect::<Vec<_>>().join("|")));
        [at].into_iter().chain(written.literals).chain(keys).collect::<Vec<_>>().join(" ")
    });
    said.collect::<Vec<_>>().join(", ")
}

#[test]
fn a_call_and_a_tag_are_read_however_they_are_written() {
    for (line, said) in [
        ("greet('a', b);", "1 \"a\", 2"),
        ("new greet(-1);", "1 -1"),
        ("(greet as Any)?.(`a`);", "1 \"a\""),
        ("lib.greet(null);", "1 null"),
        ("greet({ a: 1, 'b-c': d, e });", "1 .a=1 .b-c= .e="),
        ("greet({ a: 1 } as const); greet({ a: 2 });", "1 .a=1|2"),
        ("use(<greet.Part a=\"1\" />);", ""),
        ("const Greet = <lib.greet a='1' b={true} c d={{ e: 'f' }} g:h={i} />;", "a \"1\", b true, c true, d .e=\"f\", g:h"),
        ("const Greet = <lib.greet>text</lib.greet>;", "children"),
        ("const Greet = <lib.greet>\n  {/* nothing */}\n</lib.greet>;", ""),
        ("greet(greet('inner'));", "1 \"inner\""),
    ] {
        assert_eq!(slots(line), said, "{line}");
    }
}

#[test]
fn a_name_no_call_goes_through_is_not_called() {
    for line in [
        "use(greet);", "greet.name;", "greet.call(one);", "type Of = typeof greet;", "other.lib.greet(1);",
        "const own = (greet) => greet(1);", "{ const greet = use; greet(1); }",
    ] {
        assert_eq!(read(line), Calls::default(), "{line}");
    }
    assert!(read("greet();").any);
}

#[test]
fn a_spread_or_a_computed_key_leaves_the_call_open() {
    for (line, said) in [
        ("greet(a, ...rest, 'after');", "1"),
        ("greet({ ...rest, a: 1 });", "1 .a=1"),
        ("greet({ [key]: 1 });", "1"),
        ("const Greet = <lib.greet a {...rest} />;", "a true"),
    ] {
        assert!(read(line).open, "{line}");
        assert_eq!(slots(line), said, "{line}");
    }
    assert!(!read("greet({ a: [...rest] });").open);
}

#[test]
fn a_file_that_does_not_parse_is_not_read() {
    assert_eq!(calls("a.ts", "import {", &Reached::default()), None);
}
