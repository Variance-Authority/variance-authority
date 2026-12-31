use super::*;
use variance_sense_instrument::native::Kind;

const CALC: &str = "pub fn add(a: i32, b: i32) -> i32 { a + b }

impl Calc {
    fn twice(&self) -> i32 {
        let f = |x: i32| add(x, x);
        f(self.0)
    }
}

impl Default for Calc {
    fn default() -> Self { Calc(0) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn adds() {
        fn helper() -> i32 { add(2, 3) }
        assert_eq!(helper(), 5);
    }
}
";

fn line(source: &str, at: u32) -> usize {
    source[..at as usize].matches('\n').count() + 1
}

#[test]
fn cuts_each_function_under_the_module_with_its_lines() {
    let out = cut(CALC).expect("parses");
    let rows: Vec<_> = out
        .blocks
        .iter()
        .map(|b| (b.kind as u8, b.owner, b.name.as_str(), b.path.as_str(), line(CALC, b.start), line(CALC, b.end)))
        .collect();
    assert_eq!(
        rows,
        vec![
            (Kind::Module as u8, None, "", "module", 1, 23),
            (Kind::Function as u8, Some(0), "add", "entry", 1, 1),
            (Kind::Function as u8, Some(0), "Calc/twice", "entry", 4, 7),
            (Kind::Function as u8, Some(2), "Calc/twice/f", "entry", 5, 5),
            (Kind::Function as u8, Some(0), "<Calc as Default>/default", "entry", 11, 11),
            (Kind::Function as u8, Some(0), "tests/adds", "entry", 18, 21),
            (Kind::Function as u8, Some(5), "tests/adds/helper", "entry", 19, 19),
        ]
    );
    assert_eq!(out.code, CALC);
    assert_eq!(out.header_at, 0);
    assert!(!out.module);
    assert_eq!(out.digests.len(), out.blocks.len());
}

#[test]
fn an_edit_inside_one_function_changes_its_digest_alone() {
    let before = cut(CALC).expect("parses");
    let after = cut(&CALC.replace("a + b", "b + a")).expect("parses");
    let changed: Vec<_> = before.blocks.iter().zip(&before.digests).zip(&after.digests)
        .filter(|((_, l), r)| l != r).map(|((b, _), _)| b.name.as_str()).collect();
    assert_eq!(changed, vec!["add"]);
}

#[test]
fn offsets_are_utf16_code_units() {
    let source = "// ü\nfn a() {}\n";
    let out = cut(source).expect("parses");
    assert_eq!(out.blocks[1].start, 5);
}

#[test]
fn a_file_that_does_not_parse_has_no_cut() {
    assert!(cut("fn a( {").is_none());
}

// A `const` evaluates it as the crate compiles, so its consumers never run its counters: it is code of its owner's.
#[test]
fn a_const_fn_is_its_owners_code() {
    let source = "const fn limit() -> u32 { 3 }\nconst LIMIT: u32 = limit();\nfn runs() -> u32 { LIMIT }\n";
    let out = cut(source).expect("parses");
    let names: Vec<_> = out.blocks.iter().map(|b| b.name.as_str()).collect();
    assert_eq!(names, vec!["", "runs"]);
}

// The walk reads a caller live while its function's next visit is no entry, and `--repeats` reads a loop's body: so a
// loop body is a region, and a closure is a function of its own, named as the JavaScript cut names a callback.
#[test]
fn a_loop_body_and_a_closure_are_regions_named_as_the_javascript_cut_names_them() {
    let source = "fn dedupe(items: &[u32]) -> Vec<u32> {
    let mut seen = Vec::new();
    for item in items {
        if !seen.iter().any(|it| it == item) {
            seen.push(*item);
        }
        while false {
            loop { break; }
        }
    }
    let twice = |x: u32| x * 2;
    seen.iter().map(|x| twice(*x)).collect()
}
";
    let out = cut(source).expect("parses");
    let rows: Vec<_> = out
        .blocks
        .iter()
        .map(|b| (b.kind as u8, b.owner, b.name.as_str(), b.path.as_str(), line(source, b.start), line(source, b.end)))
        .collect();
    assert_eq!(
        rows,
        vec![
            (Kind::Module as u8, None, "", "module", 1, 14),
            (Kind::Function as u8, Some(0), "dedupe", "entry", 1, 13),
            (Kind::Loop as u8, Some(1), "dedupe", "for#0/body", 3, 10),
            (Kind::Function as u8, Some(2), "dedupe/any.arg0", "entry", 4, 4),
            (Kind::Loop as u8, Some(2), "dedupe", "for#0/body/while#0/body", 7, 9),
            (Kind::Loop as u8, Some(4), "dedupe", "for#0/body/while#0/body/loop#0/body", 8, 8),
            (Kind::Function as u8, Some(1), "dedupe/twice", "entry", 11, 11),
            (Kind::Function as u8, Some(1), "dedupe/map.arg0", "entry", 12, 12),
        ]
    );
}

#[test]
fn a_loop_a_loop_evaluates_once_is_a_region_of_its_own() {
    let source = "fn f() { while loop { break false } {} }\n";
    let paths: Vec<_> = cut(source).expect("parses").blocks.iter().map(|b| (b.owner, b.path.clone())).collect();
    assert_eq!(paths, [(None, "module"), (Some(0), "entry"), (Some(1), "loop#0/body"), (Some(1), "while#0/body")].map(|(owner, path)| (owner, path.to_owned())));
}

/// `ask` prints `one` for `fn r#one`, and rustc's symbol for it holds no prefix either, so a region is found by both.
#[test]
fn a_region_has_the_name_without_its_raw_prefix() {
    let raw = "mod r#gen {
    fn r#one(xs: &[i32]) { let r#held = |x: i32| x; xs.iter().r#each(|x| r#held(*x)); r#go(|| 1); r#gen::r#run(|| 1); }
}
impl r#gen::r#Type { fn a() {} }
impl r#As<r#deep::B> for r#Type { fn b() {} }
";
    let names = |source: &str| cut(source).expect("parses").blocks.into_iter().map(|block| block.name).collect::<Vec<_>>();
    let found = names(raw);
    assert_eq!(found, names(&raw.replace("r#", "")));
    assert!(found.contains(&"gen/one".to_owned()), "{found:?}");
}

#[test]
fn a_raw_string_in_the_type_of_an_impl_keeps_its_prefix() {
    let out = cut("impl r#Held<{ len(r#\"a\"#) }> { fn a() {} }\n").expect("parses");
    let names: Vec<_> = out.blocks.iter().map(|block| block.name.as_str()).collect();
    assert!(names.contains(&"Held<{ len(r#\"a\"#) }>/a"), "{names:?}");
}
