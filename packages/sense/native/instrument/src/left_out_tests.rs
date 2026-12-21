use crate::cut::{cut, Cut};
use crate::{instrument, Mode};

fn cutting(source: &str) -> Cut {
    cut(source, "f.ts", false).expect("it parses")
}

fn paths(cut: &Cut) -> Vec<String> {
    cut.blocks.iter().map(|it| format!("{}:{}", it.name, it.path)).collect()
}

const SCAN: &str = "export function scan(xs) {
  let n = 0;
  // variance-disable
  for (const x of xs) {
    if (x > 1) n++;
  }
  // variance-enable
  return n;
}
";

#[test]
fn a_segment_carries_no_probe_and_its_function_keeps_its_own() {
    let out = cutting(SCAN);
    let segment = &SCAN[SCAN.find("// variance-disable").unwrap()..SCAN.find("return n").unwrap()];
    assert!(out.code.contains(segment), "{}", out.code);
    assert_eq!(paths(&out), [":module", "scan:entry", "scan:for#0/after"]);
    // What follows the loop is its own region still, after the comment that ends the segment.
    assert!(out.code.contains("__va(2);return "), "{}", out.code);
}

#[test]
fn an_edit_in_a_segment_changes_the_region_around_it_alone() {
    let edited = SCAN.replace("x > 1", "x > 2");
    let (was, is) = (cutting(SCAN), cutting(&edited));
    assert_eq!(was.digests[0], is.digests[0]);
    assert_ne!(was.digests[1], is.digests[1]);
    assert_eq!(was.digests[2], is.digests[2]);
}

#[test]
fn a_segment_after_a_branch_is_the_branchs_continuation() {
    let out = cutting("function f(a) {\n  if (a) return 1;\n  /* variance-disable: hot */\n  while (a.next()) a.k++;\n  /* variance-enable */\n  return 2;\n}\n");
    // `variance-disable:` is another word, so nothing is left out.
    assert_eq!(out.blocks.len(), 7);
    let out = cutting("function f(a) {\n  if (a) return 1;\n  /* variance-disable -- hot */\n  while (a.next()) a.k++;\n  /* variance-enable */\n  return 2;\n}\n");
    assert_eq!(paths(&out), [":module", "f:entry", "f:if#0/then", "f:if#0/else", "f:if#0/after", "f:while#0/after"]);
    assert!(out.code.contains("__va(4);/* variance-disable -- hot */\n  while (a.next()) a.k++;\n  /* variance-enable */\n  __va(5);return "), "{}", out.code);
}

#[test]
fn a_function_written_in_a_segment_is_the_region_around_it() {
    let source = "function f(xs) {\n  /* variance-disable */\n  const ys = xs.map((x) => x ? 1 : go(x));\n  /* variance-enable */\n  return ys.map((y) => y);\n}\n";
    let out = cutting(source);
    assert!(out.code.contains("xs.map((x) => x ? 1 : go(x))"));
    // The numbers it took are taken still, so the function after it keeps its name.
    let whole = cutting(&source.replace("variance-", ""));
    assert_eq!(out.blocks.last().unwrap().name, whole.blocks.last().unwrap().name);
    assert_eq!(out.blocks.len(), 3);
}

#[test]
fn a_declaration_left_out_behind_a_branch_is_charged_where_its_block_is_entered() {
    let out = cutting("function f(a) {\n  if (a) return g(a);\n  /* variance-disable */\n  function g(x) { for (;;) x(); }\n  /* variance-enable */\n}\n");
    assert!(out.code.contains("function g(x) { for (;;) x(); }"));
    let at = paths(&out).iter().position(|it| it == "f/g:entry").expect("it has a region");
    assert_eq!(out.blocks[at].owner, Some(1));
    assert!(out.code.contains(&format!("__va({at});if (a)")), "{}", out.code);
    let header = crate::header::for_blocks("f.js@00", &out.blocks);
    let owners = header.split_once(",[").unwrap().1.split_once(']').unwrap().0;
    assert_eq!(owners.split(',').nth(at), Some("1"), "{header}");
}

#[test]
fn a_value_tested_in_a_segment_is_not_noted() {
    let source = "function f(read) {\n  /* variance-disable */\n  const v = read() ?? 1;\n  /* variance-enable */\n  return v;\n}\n";
    assert!(!cutting(&source.replace("variance-", "")).sites.is_empty());
    let out = cutting(source);
    assert!(out.sites.is_empty());
    assert!(out.code.contains("const v = read() ?? 1;"));
}

#[test]
fn a_comment_ahead_of_the_first_statement_leaves_the_file_out() {
    let source = "// variance-disable\nimport a from './a';\nexport function f(x) { if (x) return a; return 0 }\nif (a) f();\nexport const g = async () => await f();\n";
    for mode in [Mode::Presence, Mode::Entries] {
        let out = instrument(source, "f.ts", "f", mode).expect("it parses");
        assert_eq!(out.regions, 1);
        assert!(out.code.contains("export function f(x) { if (x) return a; return 0 }\nif (a) f();\nexport const g = async () => await f();"), "{}", out.code);
    }
}

#[test]
fn a_statement_of_a_case_is_left_out() {
    let out = cutting("switch (a) {\n  case 1:\n    /* variance-disable */\n    for (;;) go();\n    /* variance-enable */\n  default: stop();\n}\n");
    assert_eq!(out.blocks.len(), 3);
    assert!(out.code.contains("for (;;) go();\n"));
}

#[test]
fn a_comment_that_cannot_be_followed_is_refused_and_the_file_probed_whole() {
    let read = |source: &str| {
        let out = cutting(source);
        let whole = cutting(&source.replace("variance-", "v-"));
        assert_eq!(paths(&out), paths(&whole), "{source}");
        out.left.refused.len()
    };
    assert_eq!(read("a();\n// variance-disable\nif (a) b();\n"), 1);
    assert_eq!(read("if (a) b();\n// variance-enable\n"), 1);
    assert_eq!(read("if (a) {\n  // variance-disable\n  b();\n}\n// variance-enable\nc();\n"), 2);
    assert_eq!(read("f(/* variance-disable */ () => 1);\n"), 1);
    assert_eq!(read("class A {\n  /* variance-disable */\n  b() {}\n  /* variance-enable */\n}\n"), 2);
    assert_eq!(read("// variance-disable-next-line\nif (a) b();\n"), 1);
    // One bad comment leaves nothing out, so no good pair hides that it was refused.
    assert_eq!(read("a();\n/* variance-disable */ if (b) c(); /* variance-enable */\n// variance-enable\n"), 1);
}

#[test]
fn a_comment_over_several_lines_and_one_after_a_directive_are_followed() {
    let out = cutting("a();\n/*\n * variance-disable\n */\nif (a) b();\n/** variance-enable */\n");
    assert_eq!((paths(&out).len(), out.left.spans.len()), (1, 1));
    let out = cutting("'use client';\n// variance-disable\nif (a) b();\n");
    assert_eq!((paths(&out).len(), out.left.refused.len()), (1, 0));
}

#[test]
fn offsets_are_utf_16() {
    let out = cutting("const é = 1;\n/* variance-disable */ if (é) go(); /* variance-enable */\n");
    assert_eq!(out.left.spans, [(13, 70)]);
}
