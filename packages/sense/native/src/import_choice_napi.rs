//! Which test files the imports choose, as the Node side asks it.

use napi_derive::napi;

use crate::import_choice::{choose, Walked};

/// What the Node side walked, and why its record could not answer.
#[napi(object)]
pub struct ImportsWalked {
    /// Every file the source index holds.
    pub files: Vec<String>,
    /// The test files a record holds.
    pub tests: Vec<String>,
    /// The files a changed file reaches, itself among them.
    pub reached: Vec<String>,
    /// The changed files the index does not hold.
    pub unheld: Vec<String>,
    pub unchanged: bool,
    pub stale: Option<String>,
    pub from: String,
}

/// The test files chosen and left, and what is said of them.
#[napi(object)]
pub struct ImportsChose {
    pub selected: Vec<String>,
    pub left: Vec<String>,
    pub because: String,
    pub notes: Vec<String>,
}

fn owned(files: Vec<&str>) -> Vec<String> {
    files.into_iter().map(str::to_owned).collect()
}

/// The test files the imports choose, and the sentences that say so.
/// bound: in, the source index's files, and out, the test files among them
#[napi]
pub fn choose_by_imports(asked: ImportsWalked) -> ImportsChose {
    let walked = Walked {
        reached: asked.reached.iter().map(String::as_str).collect(),
        unheld: asked.unheld.iter().map(String::as_str).collect(),
        unchanged: asked.unchanged,
        stale: asked.stale.as_deref(),
    };
    let chose = choose(asked.files.iter().map(String::as_str), asked.tests.iter().map(String::as_str), &walked, &asked.from);
    ImportsChose { selected: owned(chose.selected), left: owned(chose.left), because: chose.because, notes: chose.notes }
}
