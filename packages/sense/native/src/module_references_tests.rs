use super::used_within;

fn within(text: &str, wrote: u32) -> Vec<[u32; 2]> {
    let mut found = used_within("a.ts", text, |line| line == wrote).unwrap();
    found.sort_unstable();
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
fn takes_the_name_the_scope_binds() {
    let text = "const one = 1;\nfunction first(one) {\n  return one;\n}\n";
    assert_eq!(within(text, 3), [[2, 2]]);
}
