//! The arms of one step drawn as the code is nested: one line for each `if`, loop, `switch`, `try` and `await` the step
//! went through, named by the line it starts at, its arms side by side with how many times each ran, and what sits
//! inside an arm indented under it. An arm the case never took is drawn beside the ones it did, as `✗`; an arm whose
//! inside ran at this step though it was entered at an earlier one is drawn with `↑`. A continuation, `…/after`, is not
//! drawn, but going through it still counts as going through the construct.

// compass: variance-authority.reach.story

use rustc_hash::FxHashMap;

use crate::story_route::Arm;

/// Constructs whose segment is followed by the arm taken. `await` is a region of its own.
const CONSTRUCTS: [&str; 5] = ["if", "switch", "try", "for", "while"];

#[derive(Default)]
struct Branch {
    label: String,
    times: u64,
    never: bool,
    start: Option<u32>,
    /// Constructs inside it by key, in the order first placed.
    inside: Vec<(String, usize)>,
}

struct Construct {
    kind: String,
    arms: Vec<(String, usize)>,
    /// The line an `if` is named by: where its `then` starts, from any step that took it or the arms never taken.
    line: Option<u32>,
    /// An `await`, or a path of a shape this reader does not know: the construct is its own region.
    own: Option<usize>,
}

#[derive(Default)]
struct Tree {
    branches: Vec<Branch>,
    constructs: Vec<Construct>,
}

/// The line each arm of each declaration starts on, by the declaration's coordinate and the arm's path.
pub(crate) type Starts = FxHashMap<std::rc::Rc<str>, FxHashMap<std::rc::Rc<str>, u32>>;

/// The lines one step's arms draw as, each indented from the step. `never` is every arm of the declaration the case took
/// nowhere; one is drawn when the arm it sits in ran at this step.
pub(crate) fn arm_tree(arms: &[Arm], never: &[Arm], starts: Option<&FxHashMap<std::rc::Rc<str>, u32>>) -> Vec<String> {
    let empty = FxHashMap::default();
    let starts = starts.unwrap_or(&empty);
    let mut tree = Tree::default();
    tree.branches.push(Branch::default());
    for arm in arms {
        tree.place(&arm.path, arm.lines.map(|lines| lines.0), arm.times, false, starts);
    }
    for arm in never {
        tree.place(&arm.path, arm.lines.map(|lines| lines.0), 0, true, starts);
    }
    let mut lines = Vec::new();
    tree.draw_inside(0, "", &mut lines, true);
    lines
}

impl Tree {
    fn branch(&mut self, label: &str) -> usize {
        self.branches.push(Branch { label: label.to_owned(), ..Branch::default() });
        self.branches.len() - 1
    }

    fn construct_in(&mut self, arm: usize, key: &str, kind: &str) -> usize {
        if let Some((_, found)) = self.branches[arm].inside.iter().find(|(known, _)| known == key) {
            return *found;
        }
        self.constructs.push(Construct { kind: kind.to_owned(), arms: Vec::new(), line: None, own: None });
        let found = self.constructs.len() - 1;
        self.branches[arm].inside.push((key.to_owned(), found));
        found
    }

    fn place(&mut self, path: &str, start: Option<u32>, times: u64, never: bool, starts: &FxHashMap<std::rc::Rc<str>, u32>) {
        let segments: Vec<&str> = path.split('/').collect();
        let mut arm = 0;
        let mut index = 0;
        while index < segments.len() {
            let segment = segments[index];
            // `slice(0, indexOf('#'))`: a segment with no `#` loses its last character, as the reader always spelled it.
            let kind = match segment.find('#') {
                Some(hash) => &segment[..hash],
                None => &segment[..segment.char_indices().last().map_or(0, |(at, _)| at)],
            };
            let leaf;
            if CONSTRUCTS.contains(&kind) && index + 1 < segments.len() {
                let construct = self.construct_in(arm, segment, kind);
                if kind == "if" {
                    if let Some(named) = starts.get(format!("{}/then", segments[..=index].join("/")).as_str()) {
                        self.constructs[construct].line.get_or_insert(*named);
                    }
                }
                let label = segments[index + 1];
                leaf = match self.constructs[construct].arms.iter().find(|(known, _)| known == label) {
                    Some((_, found)) => *found,
                    None => {
                        let made = self.branch(label);
                        // Where an arm starts is known from any step it was taken at.
                        self.branches[made].start = starts.get(segments[..=index + 1].join("/").as_str()).copied();
                        self.constructs[construct].arms.push((label.to_owned(), made));
                        made
                    }
                };
                index += 1;
            } else {
                // An `await`, or a segment of a shape nobody taught this reader: drawn as it is spelled.
                let construct = self.construct_in(arm, &segments[index..].join("/"), if kind.is_empty() { segment } else { kind });
                leaf = match self.constructs[construct].own {
                    Some(own) => own,
                    None => {
                        let made = self.branch("");
                        self.constructs[construct].own = Some(made);
                        made
                    }
                };
                index = segments.len();
            }
            if index + 1 >= segments.len() {
                let branch = &mut self.branches[leaf];
                branch.times += times;
                branch.never |= never;
                if start.is_some() {
                    branch.start = start;
                }
            }
            arm = leaf;
            index += 1;
        }
    }

    /// Whether the step went through this arm or anything inside it.
    fn ran(&self, arm: usize) -> bool {
        self.branches[arm].times > 0 || self.branches[arm].inside.iter().any(|(_, construct)| self.reached(*construct))
    }

    /// Whether the step went through one of a construct's arms; going on past it does not count.
    fn reached(&self, construct: usize) -> bool {
        let construct = &self.constructs[construct];
        construct.own.is_some_and(|own| self.ran(own)) || construct.arms.iter().any(|(label, arm)| label != "after" && self.ran(*arm))
    }

    /// Whether a construct inside an arm that ran is drawn: when the step reached it, or it holds an arm taken nowhere.
    fn drawn(&self, at: usize) -> bool {
        let construct = &self.constructs[at];
        self.reached(at) || construct.own.is_some_and(|own| self.branches[own].never) || construct.arms.iter().any(|(_, arm)| self.branches[*arm].never)
    }

    fn draw_inside(&self, arm: usize, prefix: &str, lines: &mut Vec<String>, active: bool) {
        if !active {
            return;
        }
        let mut shown: Vec<usize> = self.branches[arm].inside.iter().map(|(_, construct)| *construct).filter(|construct| self.drawn(*construct)).collect();
        shown.sort_by_key(|construct| self.line_of(*construct).unwrap_or(0));
        for construct in shown {
            self.draw_construct(construct, prefix, lines);
        }
    }

    fn draw_construct(&self, at: usize, prefix: &str, lines: &mut Vec<String>) {
        let construct = &self.constructs[at];
        let kind = construct.kind.as_str();
        if let Some(own) = construct.own {
            lines.push(format!("{prefix}{kind}{} {}", line_at(self.branches[own].start), self.mark(own)));
            return;
        }
        let mut visible: Vec<usize> = construct.arms.iter().map(|(_, arm)| *arm).filter(|arm| self.branches[*arm].label != "after" && (self.ran(*arm) || self.branches[*arm].never)).collect();
        visible.sort_by_key(|arm| (rank(&self.branches[*arm].label), self.branches[*arm].start.unwrap_or(0)));
        if kind == "for" || kind == "while" {
            let body = construct.arms.iter().find(|(label, _)| label == "body").map(|(_, arm)| *arm);
            let marked = match body {
                Some(body) if self.ran(body) || self.branches[body].never => format!(" {}", self.mark(body)),
                _ => String::new(),
            };
            lines.push(format!("{prefix}{kind}{}{marked}", line_at(self.line_of(at))));
            if let Some(body) = body {
                self.draw_inside(body, &format!("{prefix}  "), lines, self.ran(body));
            }
            return;
        }
        // An `if` is named by the line its `then` starts on; the arms of a `switch` or `try` each carry their own.
        let named = if kind == "if" { line_at(self.line_of(at)) } else { String::new() };
        let listed: Vec<String> = visible.iter().filter(|arm| self.branches[**arm].label != "try").map(|arm| format!("{} {}", self.arm_name(kind, *arm), self.mark(*arm))).collect();
        lines.push(format!("{prefix}{kind}{named}{}", if listed.is_empty() { String::new() } else { format!("  {}", listed.join("  ")) }));
        for arm in visible {
            let mut inner = Vec::new();
            self.draw_inside(arm, "", &mut inner, self.ran(arm));
            let line = if kind == "if" { format!("{} ", self.line_of(at).map_or_else(|| kind.to_owned(), |line| line.to_string())) } else { String::new() };
            let inside = format!("in {line}{}: ", self.arm_name(kind, arm));
            for each in inner {
                lines.push(if each.starts_with(' ') { format!("{prefix}  {each}") } else { format!("{prefix}  {inside}{each}") });
            }
        }
    }

    /// `then`, `else` and `try` by name; a case, `default`, `catch` and `finally` with the line they start on.
    fn arm_name(&self, kind: &str, arm: usize) -> String {
        let branch = &self.branches[arm];
        if kind != "switch" && (kind != "try" || branch.label == "try") {
            return branch.label.clone();
        }
        format!("{}{}", if branch.label.starts_with("case#") { "case" } else { &branch.label }, line_at(branch.start))
    }

    fn line_of(&self, at: usize) -> Option<u32> {
        let construct = &self.constructs[at];
        if let Some(own) = construct.own {
            return self.branches[own].start;
        }
        let arm = |label: &str| construct.arms.iter().find(|(known, _)| known == label).and_then(|(_, arm)| self.branches[*arm].start);
        construct.line.or_else(|| arm("then")).or_else(|| arm("body")).or_else(|| {
            construct.arms.iter().filter_map(|(_, arm)| self.branches[*arm].start.or_else(|| self.first_line(*arm))).min()
        })
    }

    fn first_line(&self, arm: usize) -> Option<u32> {
        self.branches[arm].inside.iter().filter_map(|(_, construct)| self.line_of(*construct)).min()
    }

    fn mark(&self, arm: usize) -> String {
        let branch = &self.branches[arm];
        if branch.times > 0 {
            format!("×{}", branch.times)
        } else if branch.never {
            "✗".to_owned()
        } else {
            "↑".to_owned()
        }
    }
}

/// Arms in the order the code reads: `then` before `else`, a `switch`'s cases by line and `default` last.
fn rank(label: &str) -> i32 {
    ["then", "try", "catch", "finally", "else", "default"].iter().position(|known| *known == label).map_or(-1, |at| at as i32)
}

fn line_at(line: Option<u32>) -> String {
    line.map_or_else(String::new, |line| format!(" {line}"))
}

#[cfg(test)]
#[path = "story_tree_tests.rs"]
mod tests;
