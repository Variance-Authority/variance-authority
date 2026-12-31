use super::{module_references, used_within};

fn within(text: &str, wrote: u32) -> Vec<[u32; 2]> {
    let mut found = used_within("a.ts", text, |line| line == wrote).unwrap();
    found.sort_unstable();
    found.dedup();
    found
}

#[test]
fn follows_a_call_through_what_the_file_declares() {
    let text = "const last = () => 1;\nfunction next() {\n  return last();\n}\nexport function first() {\n  return next();\n}\nconst apart = 2;\n";
    assert_eq!(within(text, 6), [[1, 1], [2, 4]]);
    assert!(within(text, 8).is_empty());
}

#[test]
fn follows_a_member_of_the_class_and_a_value_given_later() {
    let text = "let held;\nclass One {\n  a() { return this.b(); }\n  b() { return this.#c(); }\n  #c() { return held; }\n  d() {}\n}\nheld = 1;\n";
    assert_eq!(within(text, 3), [[1, 1], [4, 4], [5, 5], [8, 8]]);
}

#[test]
fn takes_no_import_where_the_scope_binds_its_name() {
    let text = "import { one } from './one';\nimport * as all from './all';\nexport const kept = wrap(one, all.two);\nexport const a = ({ one }) => one;\nexport function b(all) { return all.two; }\nexport function c() { return one; }\n";
    let found = module_references("a.ts".to_string(), text.to_string()).unwrap().references;
    let found: Vec<(u32, &str, bool)> = found.iter().map(|it| (it.line, it.name.as_str(), it.load)).collect();
    assert_eq!(found, [(3, "two", true), (3, "one", true), (6, "one", false)]);
}

#[test]
fn takes_the_name_the_scope_binds() {
    let text = "const one = 1;\nfunction first(one) {\n  return one;\n}\n";
    assert_eq!(within(text, 3), [[2, 2]]);
}

#[test]
fn follows_a_parameter_to_what_its_function_is_handed() {
    for (declared, handed) in [
        ("function run(cb) {\n  return cb();\n}", "run(mine)"),
        ("const run = ({ cb }) => {\n  return cb();\n};", "run({ cb: mine })"),
        ("const run = wrap((cb) => {\n  return cb();\n});", "run(mine)"),
        ("const Run = ({ cb }) => {\n  return cb();\n};", "<Run cb={mine} />"),
        ("class Run { constructor(cb) {\n  cb();\n} }", "new Run(mine)"),
        ("const all = { run(cb) {\n  return cb();\n} };", "all.run(mine)"),
        ("class Held { run(cb) {\n  return cb();\n} }", "held[name](mine)"),
        ("class Held { accessor run = (cb) => {\n  return cb();\n} }", "held.run(mine)"),
        ("const held = { [name]: (cb) => {\n  return cb();\n} };", "held.run(mine)"),
        ("const held = { run: (cb) => {\n  return cb();\n} };", "{ let r; ({ run: r } = held); r(mine); }"),
        ("const held = { run: (cb) => {\n  return cb();\n} };", "{ let run; ({ run } = held); run(mine); }"),
        ("const held = { run: (cb) => {\n  return cb();\n} };", "{ const { [name]: r } = held; r(mine); }"),
        ("const run = (cb) => {\n  return cb();\n};", "{ for (const r of [run]) r(mine); }"),
        ("const run = (cb) => {\n  return cb();\n};", "{ const all = new Map(); all.set('a', run); all.get('a')(mine); }"),
        ("const run = (cb) => {\n  return cb();\n};", "{ const held = useRef(null); held.current = run; held.current(mine); }"),
        ("const run = (cb) => {\n  return cb();\n};", "((r = run) => r(mine))()"),
    ] {
        let text = format!("{declared}\nexport const same = () => {handed};\nconst apart = 2;\n");
        let mut found = used_within("a.tsx", &text, |line| line == 2).unwrap();
        found.sort_unstable();
        assert!(found.contains(&[4, 4]), "{text}{found:?}");
        assert!(!found.iter().any(|[_, last]| *last > 4), "{text}{found:?}");
    }
    assert!(within("[\n  mine,\n].map((cb) => {\n  return cb();\n});\n", 4).contains(&[1, 5]));
}

#[test]
fn follows_a_value_it_cannot_trace_to_all_that_the_text_hands_out() {
    for (taken, handed) in [
        ("const cb = useContext(Ctx);", "<Ctx.Provider value={mine} />"),
        ("const { cb } = this.props;", "<Child {...{ cb: mine }} />"),
        ("const cb = ref.current;", "(ref.current = mine)"),
        ("let cb = null; cb ??= ref.current;", "(ref.current = mine)"),
        ("let cb; [cb] = useState();", "useState(mine)"),
        ("for (const each of all) var cb = each.go;", "all.push(mine)"),
        ("const cb = await held;", "new Promise((done) => done(mine))"),
        ("const cb = useCallback(ref.current);", "{ throw mine; }"),
    ] {
        let text = format!("class Child {{ async render() {{\n{taken}\nreturn cb();\n}} }}\nexport const same = () => {handed};\nconst apart = 2;\n");
        let found = used_within("a.tsx", &text, |line| line == 3).unwrap();
        assert!(found.contains(&[5, 5]), "{text}{found:?}");
        assert!(!found.iter().any(|[_, last]| *last > 5), "{text}{found:?}");
    }
    let of = |taken: &str| format!("const same = () => {{\n{taken}\ncb();\n}}\n}};\n");
    for taken in ["try {\nthrow mine;\n} catch (cb) {", "for (const cb of [\nmine,\n]) {", "{ var cb = 0;\nvar cb = mine;", "{ let cb;\n[cb] = [\nmine];"] {
        let text = of(taken);
        let line = |word: &str| text.lines().position(|line| line.contains(word)).unwrap() as u32 + 1;
        let found = used_within("a.ts", &text, |at| at == line("cb();")).unwrap();
        assert!(found.iter().any(|[from, to]| (*from..=*to).contains(&line("mine"))), "{text}{found:?}");
    }
    let traced = "const same = () => {\n  const cb = () => go();\n  return cb();\n};\nrun(mine);\n";
    assert_eq!(within(traced, 3), [[2, 2]]);
}

#[test]
fn takes_every_member_where_this_is_read_without_a_name() {
    for read in ["this[\"b\"]()", "this[name]()", "(({ b }) => b())(this)"] {
        let text = format!("class One {{\n  a() {{ return {read}; }}\n  b() {{}}\n}}\nconst apart = 2;\n");
        assert_eq!(within(&text, 2), [[2, 2], [3, 3]], "{read}");
    }
}

#[test]
fn follows_a_member_of_an_object_literal() {
    let text = "export const one = {\n  a() { return this.b(); },\n  b() {},\n  c() {},\n};\n";
    assert_eq!(within(text, 2), [[3, 3]]);
}

#[test]
fn follows_a_member_the_class_inherits() {
    for read in ["this.b()", "super.b()"] {
        let text = format!("class Base {{\n  b() {{}}\n}}\nclass One extends Base {{\n  a() {{ return {read}; }}\n}}\n");
        assert_eq!(within(&text, 5), [[1, 3], [2, 2], [4, 4]], "{read}");
    }
}

#[test]
fn follows_a_member_into_the_class_that_overrides_it() {
    for read in ["this.b()", "held.b()"] {
        let text = format!("class Base {{\n  a() {{ return {read}; }}\n  b() {{}}\n}}\nclass Child extends Base {{\n  b() {{}}\n  c() {{}}\n}}\n");
        assert_eq!(within(&text, 2), [[3, 3], [6, 6]], "{read}");
    }
}

#[test]
fn follows_a_member_of_another_object_however_the_code_reads_it() {
    let reads = [
        "return held[\"b\"]()", "return held[name]()", "const { b } = held; return b()", "const { b: c } = held; return c()",
        "const { [name]: c } = held; return c()", "let b; ({ b } = held); return b()", "let c; ({ b: c } = held); return c()",
    ];
    let mut missed = Vec::new();
    for read in reads {
        let text = format!("function a(held, name) {{\n  {read};\n}}\nclass Held {{\n  b() {{}}\n}}\n");
        if !within(&text, 2).contains(&[5, 5]) { missed.push(read); }
    }
    assert_eq!(missed, [""; 0]);
    let text = "function a(held) {\n  return held[\"b\"]();\n}\nclass Held {\n  b() {}\n  c() {}\n}\n";
    assert!(!within(text, 2).contains(&[6, 6]));
}

#[test]
fn follows_a_named_read_into_a_member_whose_name_the_code_does_not_spell() {
    for read in ["held.b()", "held[\"b\"]()", "(({ b }) => b())(held)", "this.b()"] {
        for member in ["[key]() {}", "...rest"] {
            let text = format!("function a(held, key, rest) {{\n  {read};\n  return {{\n    {member},\n    c() {{}},\n  }};\n}}\n");
            let found = within(&text, 2);
            assert!(found.contains(&[4, 4]) && !found.contains(&[5, 5]), "{read} into {member}: {found:?}");
        }
    }
    let text = "class One {\n  a() { this.#b(); }\n  #b() {}\n  [key]() {}\n}\n";
    assert_eq!(within(text, 2), [[3, 3]]);
}

#[test]
fn follows_a_member_read_as_an_element() {
    for read in ["held.B", "this.B"] {
        let text = format!("class One {{\n  a(held) {{ return <{read} />; }}\n  B() {{}}\n  c() {{}}\n}}\n");
        let mut found = used_within("a.tsx", &text, |line| line == 2).unwrap();
        found.sort_unstable();
        assert!(found.contains(&[3, 3]) && !found.contains(&[4, 4]), "{read}: {found:?}");
    }
}

#[test]
fn follows_a_read_written_over_several_lines_from_each_of_them() {
    let reads = [
        "return held\n    .b()\n    .d();", "return held[\n    \"b\"\n  ]();", "const {\n    b,\n  } = held;", "let b; ({\n    b,\n  } = held);",
    ];
    let mut missed = Vec::new();
    for read in reads {
        let text = format!("function a(held) {{\n  {read}\n}}\nclass Held {{\n  b() {{}}\n  c() {{}}\n}}\n");
        let last = if read.contains(".b()") { 3 } else { 4 };
        for line in 2..=last {
            let found = within(&text, line);
            assert!(!found.contains(&[8, 8]), "{read} from {line}: {found:?}");
            if !found.contains(&[7, 7]) { missed.push((read, line)); }
        }
    }
    assert_eq!(missed, [("", 0); 0]);
}
