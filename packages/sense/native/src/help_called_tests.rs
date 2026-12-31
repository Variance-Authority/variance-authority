//! What a file writes where it calls or renders a name.

use std::collections::BTreeSet;

use super::{calls, Calls, Reached, Read, Slot};

/// What `line` writes, after an import of `greet`.
fn read(line: &str) -> Calls {
    let source = format!("import {{ greet }} from 'lib'; import * as lib from 'lib'; import * as beside from 'other';\n{line}\n");
    let path = ["greet".to_owned()];
    let reached = Reached { locals: BTreeSet::from(["greet"]), members: BTreeSet::from([Read { path: &path, line: 2, specifier: "lib", through: 1 }]) };
    calls("a.tsx", &source, &reached).expect("the source parses")
}

/// The slots of [`read`], each with its literals and its keys, as one line.
fn slots(line: &str) -> String {
    let said = read(line).slots.into_iter().map(|(slot, written)| {
        let at = match slot { Slot::Argument(at) => at.to_string(), Slot::Attribute(name) => name };
        let keys = written.keys.into_iter().map(|key| format!(".{key}"));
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
        ("greet({ a: 1, 'b-c': d, e });", "1 .a .b-c .e"),
        ("greet({ a: 1 } as const); greet({ a: 2 });", "1 .a"),
        ("use(<greet.Part a=\"1\" />);", ""),
        ("const Greet = <lib.greet a='1' b={true} c d={{ e: 'f' }} g:h={i} />;", "a \"1\", b true, c true, d .e, g:h"),
        ("const Greet = <lib.greet>text</lib.greet>;", "children"),
        ("const Greet = <lib.greet>\n  {/* nothing */}\n</lib.greet>;", ""),
        ("lib['greet'](undefined);", "1 undefined"),
        ("const { greet: hail } = lib; hail(1);", "1 1"),
        ("let { greet: hail } = lib; hail = use; hail(1); lib.greet(2);", "1 2"),
        ("lib.greet(other.greet(1, 2));", "1"),
        ("lib.greet(1); lib.old.greet(2, 3);", "1 1"),
        ("{ const lib = other; lib.greet(1, 2); } lib.greet(3);", "1 3"),
        ("lib.greet(1); beside.greet(1, 2);", "1 1"),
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
fn a_spread_into_the_call_leaves_it_open() {
    for (line, said) in [
        ("greet(a, ...rest, 'after');", "1"),
        ("const Greet = <lib.greet a {...rest} />;", "a true"),
    ] {
        assert!(read(line).open, "{line}");
        assert_eq!(slots(line), said, "{line}");
    }
    for line in ["greet({ a: [...rest] });", "greet({ ...rest, a: 1 });", "greet({ [key]: 1 });", "const Greet = <lib.greet a={{ ...rest }} />;"] {
        assert!(!read(line).open, "{line}");
    }
}

#[test]
fn a_file_that_does_not_parse_is_not_read() {
    for source in ["import {", "greet(1);\nconst a;"] {
        assert_eq!(calls("a.ts", source, &Reached::default()), None, "{source}");
    }
}
