//! The record's layout, read from `record-layout.json`, the one definition the
//! addon and `format-layout.ts` both read: the framing, the coverage sections and
//! their sentinels, the case parts, the set containers and the case index's
//! versions. A number here is never written a second time on either side.

use std::sync::LazyLock;

use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub alignment: usize,
    pub pack_above: usize,
    pub run: usize,
    pub blob_run: usize,
    pub codecs: Codecs,
    pub levels: Levels,
    pub coverage: Coverage,
    pub sets: Sets,
    pub cases: Cases,
}

#[derive(Deserialize)]
pub struct Codecs {
    pub raw: u8,
    pub zstd: u8,
}

#[derive(Deserialize)]
pub struct Levels {
    pub numbers: i32,
    pub text: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    pub format: u8,
    /// The layout before `tests.watch`: a record whose run watched no test file start a program.
    pub unwatched: u8,
    /// The layout before `tests.lane`: a record whose runner gave no worker lanes.
    pub unlaned: u8,
    /// The layout before `tests.start`: a record whose runner gave no start times.
    pub unstarted: u8,
    /// The layout before `modules.blob`: a record that named no text by its git blob.
    pub unkeyed: u8,
    /// The layout before the case parts: a record that kept no cases.
    pub uncased: u8,
    /// The layout before `tests.duration`, which the JVM agent writes.
    pub untimed: u8,
    /// The layout before `tests.phases`: a record whose runner reported no phases.
    pub unphased: u8,
    pub no_duration: u32,
    /// The owner a block with no owner carries: the module root's.
    pub no_owner: u32,
    /// The blob a module row recorded without one holds.
    pub no_blob: u32,
    /// The program of a start no repository or package file names.
    pub no_program: u32,
    /// The line a region written on no lines holds at both ends.
    pub no_line: u32,
    /// Every coverage section, in the order a record holds them.
    pub sections: Vec<String>,
    /// The section the untimed layout lacks.
    pub duration: String,
    /// The section every layout before the current one lacks.
    pub phases: String,
    /// The section the layouts before the current one lack: two words a test, the epoch millisecond its file started.
    pub start: String,
    /// The section the layouts before the current one lack: one word a test, the worker lane its file ran on.
    pub lane: String,
    /// The section only the JVM agent's records hold in the untimed layout: no watch sits in a JVM.
    pub jvm: String,
    /// The section every layout before the current one lacks: the git blob name of each module's text.
    pub blob: String,
    /// The sections the layouts before the current one lack: what each test file started.
    pub started: Started,
    /// What is known of a test file's starts, by its code in `tests.watch`.
    pub watches: Vec<String>,
    /// The phases `tests.phases` holds a word each of for every test, in order.
    pub phase_names: Vec<String>,
    /// The case parts, `(part, section)`, in the order a record holds them after the coverage sections.
    pub parts: Vec<(String, String)>,
    pub block_kinds: Vec<String>,
    /// The kinds of region each reading of an edit leaves running as they ran;
    /// a reading absent here spares nothing.
    pub spared: std::collections::HashMap<String, Vec<String>>,
}

/// The sections [`crate::record_coverage_started`] lays, in the order a record holds them.
#[derive(Deserialize)]
pub struct Started {
    /// A byte a test, its place in `watches`.
    pub watch: String,
    /// Where each test's starts begin; one more entry than tests.
    pub offsets: String,
    /// A word a start, the module that called.
    pub caller: String,
    /// A word a start, the program it named.
    pub program: String,
}

impl Coverage {
    /// The section a case part is stored under: `index`, `before`, `last` or
    /// `eyes`. Every caller names a part the layout defines, so one it does not
    /// is a build that cannot read its own records, and stops here.
    pub fn part(&self, part: &str) -> &str {
        match self.parts.iter().find(|(name, _)| name == part) {
            Some((_, section)) => section,
            None => panic!("record-layout.json names no case part {part}"),
        }
    }

    /// Whether the JVM agent wrote a record of layout `version` whose sections `has` answers for.
    pub fn of_jvm(&self, version: u8, has: impl Fn(&str) -> bool) -> bool {
        version == self.untimed && has(&self.jvm)
    }

    /// The layouts a reader opens: the current one, the one before started
    /// programs, the one before worker lanes, the one before start times, the one before the git blob names, the one before phases, the one before the case parts, and
    /// the untimed one the JVM agent writes. `readableFormat` in
    /// `format-layout.ts` opens the same eight.
    pub fn readable(&self, version: u8) -> bool {
        version == self.format || version == self.unwatched || version == self.unlaned || version == self.unstarted || version == self.unkeyed || version == self.unphased || version == self.uncased || version == self.untimed
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sets {
    pub list: u8,
    pub bits: u8,
    pub runs: u8,
    pub narrow: usize,
}

impl Sets {
    /// Bytes one member of a list or a run takes, for a pool over `tests` tests.
    pub fn width(&self, tests: usize) -> usize {
        if tests < self.narrow { 2 } else { 4 }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cases {
    pub format: u8,
    /// The format an index holding each case's loaded sets is written in.
    pub loaded_sets: u8,
    /// Distinct readings kept per case, newest first.
    pub readings: usize,
    /// The most bytes of attempts-section text one case may take: a section that decodes past this times its cases is damage.
    pub attempt_text: usize,
    /// Each case's duration, a word a case, `coverage.no_duration` where none was reported.
    pub duration: String,
    /// Each case's limit in milliseconds, a word a case, `coverage.no_duration` where none is named.
    pub limit: String,
    /// Each case's lines, a blob of one row a case.
    pub lines: String,
    pub lines_offsets: String,
    /// Each case's statement times, a blob of one row a case, as `case_times` lays it.
    pub times: String,
    pub times_offsets: String,
    /// Each case's visits, a blob of one row a case, as `case_visits` reads it.
    pub visits: String,
    pub visits_offsets: String,
    /// The endpoints each case asked, a blob of one row a case, as `case-endpoints.ts` lays it: carried, never read.
    pub endpoints: String,
    pub endpoints_offsets: String,
}

pub static LAYOUT: LazyLock<Layout> = LazyLock::new(|| {
    // The file is compiled in; a layout that does not parse is a build defect,
    // which the unit test below fails on before any release carries it.
    serde_json::from_str(include_str!("../../record-layout.json")).expect("record-layout.json is the record's layout")
});

#[cfg(test)]
mod tests {
    use super::LAYOUT;

    #[test]
    fn reads_the_layout_both_sides_read() {
        assert_eq!(LAYOUT.coverage.sections.len(), 35);
        assert!(LAYOUT.coverage.sections.contains(&LAYOUT.coverage.blob));
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.unkeyed));
        assert!(LAYOUT.coverage.sections.contains(&LAYOUT.coverage.phases));
        assert!(LAYOUT.coverage.sections.contains(&LAYOUT.coverage.start));
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.unstarted));
        assert!(LAYOUT.coverage.sections.contains(&LAYOUT.coverage.lane));
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.unlaned));
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.unwatched));
        assert_eq!(LAYOUT.coverage.watches, ["unwatched", "watched", "unwatchable"]);
        assert_eq!(LAYOUT.coverage.phase_names.len(), crate::record_coverage::PHASES);
        assert!(LAYOUT.coverage.sections.contains(&LAYOUT.coverage.duration));
        assert_eq!(LAYOUT.coverage.part("index"), "cases");
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.untimed));
        assert!(LAYOUT.coverage.readable(LAYOUT.coverage.uncased));
        assert!(!LAYOUT.coverage.readable(LAYOUT.coverage.untimed - 1));
        assert!(!LAYOUT.coverage.readable(LAYOUT.coverage.format + 1));
    }

    #[test]
    fn spares_every_kind_under_no_change_and_the_top_level_under_a_body_edit() {
        assert_eq!(LAYOUT.coverage.spared["none"], LAYOUT.coverage.block_kinds);
        assert_eq!(LAYOUT.coverage.spared["bodies"], ["module"]);
        assert!(!LAYOUT.coverage.spared.contains_key("load"));
    }
}
