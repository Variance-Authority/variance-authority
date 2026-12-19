//! What a region is called, in whatever language it is cut from: the scope a
//! declaration opens under its owner, the number a step takes within its path,
//! the `anon#i` of a function that names nothing, and the names of the
//! argument a call hands a function and the body a loop repeats. The
//! JavaScript walk and the Rust cut name through it, so a region is spelled
//! one way whichever file it is in.

use std::collections::HashMap;

/// A name scope: what regions opened in it are named under, and how many of each step and anonymous function it has seen.
#[derive(Debug, Default)]
pub struct Names {
    pub name: String,
    counts: HashMap<String, u32>,
    anon: u32,
}

impl Names {
    pub fn new(name: String) -> Self {
        Self { name, ..Self::default() }
    }

    /// `if#0`, `if#1`, `for#0` — numbered within the path that contains them.
    pub fn step(&mut self, path: &str, kind: &str) -> String {
        let counter = self.counts.entry(format!("{path} {kind}")).or_insert(0);
        let index = *counter;
        *counter += 1;
        if path.is_empty() { format!("{kind}#{index}") } else { format!("{path}/{kind}#{index}") }
    }

    /// The scope a declaration opens under this one: its own name, or the next `anon#i`.
    pub fn opened(&mut self, own: Option<String>) -> Names {
        let own = own.unwrap_or_else(|| {
            self.anon += 1;
            format!("anon#{}", self.anon - 1)
        });
        Names::new(if self.name.is_empty() { own } else { format!("{}/{own}", self.name) })
    }
}

/// The name a function written as a call's argument takes: `map.arg0`.
pub fn argument(callee: &str, index: usize) -> String {
    format!("{callee}.arg{index}")
}

/// The path of the body a loop at `label` repeats: `for#0/body`.
pub fn body(label: &str) -> String {
    format!("{label}/body")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_step_is_numbered_within_its_path_and_a_scope_is_named_under_its_owner() {
        let mut names = Names::new(String::new());
        assert_eq!([names.step("", "for"), names.step("", "for"), names.step("for#0/body", "for")], ["for#0", "for#1", "for#0/body/for#0"]);
        let mut outer = names.opened(Some("f".into()));
        assert_eq!([outer.opened(None).name, outer.opened(Some(argument("map", 0))).name, outer.opened(None).name], ["f/anon#0", "f/map.arg0", "f/anon#1"]);
        assert_eq!(body("while#2"), "while#2/body");
    }
}
