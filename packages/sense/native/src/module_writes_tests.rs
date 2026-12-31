use super::*;

/// Each write as `line does binding@declared in function`.
fn writes(source: &str) -> Vec<String> {
    writes_of(source, "f.ts")
        .expect("it parses")
        .into_iter()
        .map(|it| {
            let does = it.method.unwrap_or(it.kind);
            format!("{} {does} {}@{} in {}", it.line, it.binding, it.declared, it.address.split('\0').next().unwrap_or_default())
        })
        .collect()
}

#[test]
fn an_assignment_a_member_write_and_a_map_set_in_a_function_are_each_named_with_their_line() {
    let source = "let warned = false;\nconst state = { n: { m: 0 } };\nconst cache = new Map<string, number>();\nexport function warn() {\n  warned = true;\n  state.n.m += 1;\n  cache.set('a', 1);\n  delete (state as any).n;\n}\n";
    assert_eq!(writes(source), ["5 assign warned@1 in warn", "6 member state@2 in warn", "7 set cache@3 in warn", "8 member state@2 in warn"]);
}

#[test]
fn a_write_the_top_level_makes_is_the_making_of_the_binding() {
    assert_eq!(writes("const names: string[] = [];\nnames.push('a');\nlet n = 0;\nn = 1;\n"), Vec::<String>::new());
}

#[test]
fn a_set_on_an_object_of_the_projects_own_and_a_write_to_a_local_of_the_name_are_not_named() {
    let source = "import { shared } from './s.js';\nclass Store { set(k: string) {} }\nconst store = new Store();\nconst made = createStorage();\nlet n = 0;\nexport function run(cache: Map<string, number>) {\n  store.set('a');\n  made.set('a', 1);\n  cache.set('a', 1);\n  let n = 1;\n  n = 2;\n  shared.x = 1;\n}\n";
    assert_eq!(writes(source), Vec::<String>::new());
}

#[test]
fn a_method_that_only_reads_a_collection_and_a_shadowed_constructor_are_not_named() {
    let source = "class Map { set() {} }\nconst own = new Map();\nconst list = [1];\nconst seen = new Set();\nexport function run() {\n  own.set();\n  list.map(String);\n  seen.has(1);\n  seen.add(1);\n  list?.push(2);\n}\n";
    assert_eq!(writes(source), ["9 add seen@4 in run", "10 push list@3 in run"]);
}

#[test]
fn a_member_written_by_a_pattern_a_loop_or_through_a_cast_is_named() {
    let source = "const state: any = {};\nexport function run(list: any[]) {\n  [state.a] = list;\n  ({ b: state.b, ...state.rest } = list[0]);\n  for (state.c of list) {}\n  (state.d as any) = 1;\n  (state.e as any)++;\n}\n";
    assert_eq!(writes(source), ["3 member state@1 in run", "4 member state@1 in run", "4 member state@1 in run", "5 member state@1 in run", "6 member state@1 in run", "7 member state@1 in run"]);
}

#[test]
fn a_method_written_below_its_collection_is_named_on_its_own_line() {
    let source = "const cache = new Map();\nexport function run() {\n  cache\n    // the first of them\n    .set('a', 1);\n}\n";
    assert_eq!(writes(source), ["5 set cache@1 in run"]);
}
