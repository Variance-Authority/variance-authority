//! The files recorded calls passed through, read from the journeys prepared
//! beside the index, for the question "which files do calls fan into and out
//! of". They were counted when the journeys were folded, case by case.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use napi::bindgen_prelude::Uint32Array;
use napi_derive::napi;

use crate::case_shard::strings;
use crate::journey_columns::Decoded;
use crate::journeys_read::opened;

#[napi(object)]
pub struct JourneysBridges {
    /// Why the prepared file cannot answer; every other field is empty then.
    pub not_prepared: Option<String>,
    /// Cases the recording holds.
    pub cases: u32,
    /// Files, which every number below but a count of cases points into.
    pub text: Vec<String>,
    /// `middle, caller, reached`, repeated: `caller` called a function of
    /// `middle`, which went on to call into `reached`, in one case.
    pub through: Uint32Array,
    /// `middle, cases`, repeated: how many cases passed through it.
    pub through_cases: Uint32Array,
    /// `barrel, caller, reached`, repeated: `caller` called a function of
    /// `reached` that it imports through `barrel`.
    pub barrels: Uint32Array,
    /// `barrel, cases`, repeated: how many cases called through it.
    pub barrel_cases: Uint32Array,
}

fn answer(not_prepared: Option<String>, cases: u32, folded: Folded) -> JourneysBridges {
    JourneysBridges {
        not_prepared,
        cases,
        text: folded.text,
        through: folded.through.into(),
        through_cases: folded.through_cases.into(),
        barrels: folded.barrels.into(),
        barrel_cases: folded.barrel_cases.into(),
    }
}

/// The observed calls between files in the journeys prepared at `out`.
#[napi(catch_unwind)]
pub fn journeys_bridges(index: String, recording: String, out: String) -> JourneysBridges {
    let refused = |reason: &str| answer(Some(reason.to_owned()), 0, Folded::default());
    let (meta, decoded) = match opened(&index, &recording, &out) {
        Ok(opened) => opened,
        Err(reason) => return refused(reason),
    };
    match read(&decoded) {
        Ok(folded) => answer(None, meta.cases, folded),
        Err(error) => refused(&format!("they did not read ({error})")),
    }
}

#[derive(Default)]
struct Folded {
    text: Vec<String>,
    through: Vec<u32>,
    through_cases: Vec<u32>,
    barrels: Vec<u32>,
    barrel_cases: Vec<u32>,
}

fn read(decoded: &Decoded) -> Result<Folded, String> {
    let mut text = Text { strings: strings(decoded)?, held: Vec::new(), ids: HashMap::new() };
    let through = text.files(&decoded.words("own.through")?)?;
    let through_cases = text.counted(&decoded.words("own.cases")?)?;
    let barrels = text.files(&decoded.words("barrels.through")?)?;
    let barrel_cases = text.counted(&decoded.words("barrels.cases")?)?;
    Ok(Folded { text: text.held, through, through_cases, barrels, barrel_cases })
}

/// The files the answer names, numbered as they are met.
struct Text {
    strings: Vec<String>,
    held: Vec<String>,
    ids: HashMap<u32, u32>,
}

impl Text {
    fn file(&mut self, string: u32) -> Result<u32, String> {
        if let Some(&id) = self.ids.get(&string) {
            return Ok(id);
        }
        let path = self.strings.get(string as usize).ok_or("a file passed through has no name")?;
        let id = self.held.len() as u32;
        self.held.push(path.clone());
        self.ids.insert(string, id);
        Ok(id)
    }

    fn files(&mut self, rows: &[u32]) -> Result<Vec<u32>, String> {
        rows.iter().map(|&file| self.file(file)).collect()
    }

    /// `file, cases`, repeated.
    fn counted(&mut self, rows: &[u32]) -> Result<Vec<u32>, String> {
        let mut rows = rows.to_vec();
        for row in rows.chunks_exact_mut(2) {
            row[0] = self.file(row[0])?;
        }
        Ok(rows)
    }
}
