//! A run's case readings laid over the ones the record kept, as
//! `case-readings.ts` asks for them: a rerun keeps the readings it replaces
//! while its test file ran over the same inputs and every module either
//! reading entered stands at the same text, and the section is written by
//! `record_parts::write_readings`, each case's newest against the regions the
//! landed index holds of it.

use std::collections::{HashMap, HashSet};

use rayon::prelude::*;

use crate::case_lines;
use crate::case_readings::{against, applied, case_bytes_of, decode_case, Region, Stored, StoredView};
use crate::case_regions::{regions_of, Walked};
use crate::case_shard::{string, strings};
use crate::journey_columns::{self, Decoded};
use crate::record_layout::LAYOUT;
use crate::record_parts::{read_readings, write_readings};

pub(crate) mod attempts;
mod napi;
mod visited;

/// One recorded run of one case, and how many runs read it so.
#[derive(Clone)]
pub(crate) struct Reading<'a> {
    pub count: u64,
    pub stopped: Option<bool>,
    pub regions: Vec<Region<'a>>,
}

/// What a case's reading is, read off an index.
struct Read<'a> {
    file: String,
    stopped: Option<bool>,
    regions: Vec<Region<'a>>,
    /// The modules its regions are in, each once.
    modules: Vec<&'a str>,
}

/// The columns of a case index a reading is read from.
struct Index {
    strings: Vec<String>,
    ids: Vec<u32>,
    files: Vec<u32>,
    stopped: Option<Vec<u8>>,
    lines: Option<(Vec<u8>, Vec<u32>)>,
    visits: Option<(Vec<u8>, Vec<u32>)>,
    module_files: Vec<u32>,
    module_blocks: Vec<u32>,
    called: Vec<u32>,
    names: Vec<u32>,
    paths: Vec<u32>,
    starts: Vec<u32>,
    ends: Vec<u32>,
    set_bytes: Vec<u8>,
    set_offsets: Vec<u32>,
}

/// The index in `bytes`; absent where it is written at a version this build does not read.
fn open(bytes: &[u8]) -> Result<Option<Index>, String> {
    let cases = &LAYOUT.cases;
    let wanted = [
        "strings.blob", "strings.off", "tests.id", "tests.file", "tests.stopped", cases.lines.as_str(), cases.lines_offsets.as_str(), cases.visits.as_str(), cases.visits_offsets.as_str(),
        "modules.file", "modules.blocks", "blocks.calledSet", "blocks.name", "blocks.path", "blocks.start", "blocks.end", "sets.blob", "sets.off",
    ];
    let (version, decoded) = journey_columns::decode_wanted(bytes, &wanted)?;
    if version != cases.format && version != cases.loaded_sets {
        return Ok(None);
    }
    let optional = |decoded: &Decoded, name: &str| if decoded.has(name) { decoded.bytes(name).map(Some) } else { Ok(None) };
    let rows = |name: &str, offsets: &str| if decoded.has(name) { Ok::<_, String>(Some((decoded.bytes(name)?, decoded.words(offsets)?))) } else { Ok(None) };
    let strings = strings(&decoded)?;
    let index = Index {
        strings,
        ids: decoded.words("tests.id")?,
        files: decoded.words("tests.file")?,
        stopped: optional(&decoded, "tests.stopped")?,
        lines: rows(&cases.lines, &cases.lines_offsets)?,
        visits: rows(&cases.visits, &cases.visits_offsets)?,
        module_files: decoded.words("modules.file")?,
        module_blocks: decoded.words("modules.blocks")?,
        called: decoded.words("blocks.calledSet")?,
        names: decoded.words("blocks.name")?,
        paths: decoded.words("blocks.path")?,
        starts: decoded.words("blocks.start")?,
        ends: decoded.words("blocks.end")?,
        set_bytes: decoded.bytes("sets.blob")?,
        set_offsets: decoded.words("sets.off")?,
    };
    let count = index.ids.len();
    if index.files.len() != count
        || index.stopped.as_ref().is_some_and(|column| column.len() != count)
        || [&index.lines, &index.visits].into_iter().flatten().any(|(_, offsets)| offsets.len() != count + 1)
    {
        return Err("test columns disagree".to_owned());
    }
    let blocks = index.called.len();
    // Every block belongs to a module: a region left outside every range would be read as crossed by nobody.
    if index.module_blocks.len() != index.module_files.len() + 1
        || index.module_blocks.first().is_some_and(|first| *first != 0)
        || index.module_blocks.last().is_some_and(|last| *last as usize != blocks)
        || [index.names.len(), index.paths.len(), index.starts.len(), index.ends.len()].into_iter().any(|length| length != blocks)
        || index.module_blocks.windows(2).any(|bounds| bounds[1] < bounds[0] || bounds[1] as usize > blocks)
    {
        return Err("module columns disagree".to_owned());
    }
    crate::line_runs::in_order(&index.starts, &index.ends).map(|()| Some(index))
}

impl Index {
    fn modules(&self) -> Result<Vec<&str>, String> {
        self.module_files.iter().map(|file| string(&self.strings, *file)).collect()
    }

    /// The id of every case whose test file is one of `files`.
    fn announced(&self, files: &HashSet<String>) -> Result<HashSet<String>, String> {
        let mut ids = HashSet::new();
        for (id, file) in self.ids.iter().zip(&self.files) {
            if files.contains(string(&self.strings, *file)?) {
                ids.insert(string(&self.strings, *id)?.to_owned());
            }
        }
        Ok(ids)
    }

    fn test_files(&self) -> Result<HashSet<&str>, String> {
        self.files.iter().map(|file| string(&self.strings, *file)).collect()
    }

    /// The readings of the cases `wanted` names, by id, their regions as
    /// `regions_of` lays them out. An id held twice reads as its last row, as
    /// a map keyed by id keeps it.
    fn reads(&self, wanted: &HashSet<&str>) -> Result<HashMap<String, Read<'_>>, String> {
        let mut by_id: HashMap<&str, u32> = HashMap::new();
        for (row, id) in self.ids.iter().enumerate() {
            let id = string(&self.strings, *id)?;
            if wanted.contains(id) {
                by_id.insert(id, row as u32);
            }
        }
        let rows: Vec<u32> = by_id.values().copied().collect();
        let regions = regions_of(self, &rows)?;
        rows.into_par_iter()
            .zip(regions)
            .map(|(row, regions)| {
                let stopped = match self.stopped.as_ref().map(|column| column[row as usize]) {
                    None | Some(0) => None,
                    Some(1) => Some(false),
                    Some(2) => Some(true),
                    Some(_) => return Err("a case's settling is not one this build reads".to_owned()),
                };
                let mut modules: Vec<&str> = Vec::new();
                for region in &regions {
                    if modules.last().is_none_or(|last| !same_str(last, region.module)) {
                        modules.push(region.module);
                    }
                }
                let read = Read { file: string(&self.strings, self.files[row as usize])?.to_owned(), stopped, regions, modules };
                Ok((string(&self.strings, self.ids[row as usize])?.to_owned(), read))
            })
            .collect()
    }
}

impl Walked for Index {
    fn cases(&self) -> usize {
        self.ids.len()
    }

    fn modules(&self) -> usize {
        self.module_files.len()
    }

    fn module(&self, place: usize) -> Result<&str, String> {
        string(&self.strings, self.module_files[place])
    }

    fn called(&self, place: usize) -> &[u32] {
        &self.called[self.module_blocks[place] as usize..self.module_blocks[place + 1] as usize]
    }

    fn region(&self, place: usize, block: usize) -> Result<(&str, &str, u64, u64), String> {
        let at = self.module_blocks[place] as usize + block;
        Ok((string(&self.strings, self.names[at])?, string(&self.strings, self.paths[at])?, u64::from(self.starts[at]), u64::from(self.ends[at])))
    }

    fn sets(&self) -> (&[u8], &[u32]) {
        (&self.set_bytes, &self.set_offsets)
    }

    fn lines(&self, row: u32) -> Result<Option<case_lines::Lines>, String> {
        case_lines::decode(row_bytes(&self.lines, row)?)
    }
}

/// One case's bytes of a column of a row a case; none where the index holds no such column.
fn row_bytes(column: &Option<(Vec<u8>, Vec<u32>)>, row: u32) -> Result<&[u8], String> {
    let Some((blob, offsets)) = column else { return Ok(&[]) };
    blob.get(offsets[row as usize] as usize..offsets[row as usize + 1] as usize).ok_or_else(|| "case row bounds are invalid".to_owned())
}

/// What a run tells the readings of the cases it ran: `ReadingsRun`.
pub(crate) struct Run<'a> {
    pub fresh: &'a [u8],
    pub announced: Announced,
    pub same: HashSet<String>,
    pub inputs: Option<HashMap<String, String>>,
    /// The readings of each attempt of the cases it retried, as `attempts::section` writes them.
    pub attempts: Option<&'a [u8]>,
}

/// The cases a run announced: named, or every case of `fresh` whose test file is one of these.
pub(crate) enum Announced {
    Cases(HashSet<String>),
    OfFiles(HashSet<String>),
}

/// The readings section once `run` is laid over `previous` into `landed`, as
/// `layReadings` documents it; absent when no case holds a reading the index
/// does not, and no file has inputs to name.
pub(crate) fn lay(kept: Option<&[u8]>, previous: Option<&[u8]>, landed: Option<&[u8]>, cases: &HashSet<String>, run: Option<&Run>) -> Result<Option<Vec<u8>>, String> {
    laid_over(kept, previous, run, || Some((landed, cases)))
}

/// What `landing` lays, and the readings laid over it: everything the
/// readings need of the other three indexes is read on another thread while
/// `landing` runs on this one, and `view` reads what it laid as the landed
/// index and its cases.
pub(crate) fn lay_while<T: Send + Sync>(
    kept: Option<&[u8]>,
    previous: Option<&[u8]>,
    run: Option<&Run>,
    landing: impl FnOnce() -> Result<T, String>,
    view: impl Fn(&T) -> (Option<&[u8]>, &HashSet<String>) + Sync,
) -> Result<(T, Option<Vec<u8>>), String> {
    let laid: std::sync::OnceLock<T> = std::sync::OnceLock::new();
    let (done, landed) = std::sync::mpsc::channel::<()>();
    let (bytes, outcome) = std::thread::scope(|scope| {
        let (laid, view) = (&laid, &view);
        let readings = scope.spawn(move || laid_over(kept, previous, run, || landed.recv().ok().and_then(|()| laid.get()).map(view)));
        let outcome = landing().map(|value| {
            let _ = laid.set(value);
            let _ = done.send(());
        });
        drop(done);
        (readings.join(), outcome)
    });
    outcome?;
    let bytes = bytes.map_err(|_| "laying the readings panicked".to_owned())??;
    Ok((laid.into_inner().expect("set once the landing succeeded"), bytes))
}

/// What the readings read before the landed index is there to read.
struct Early<'k> {
    before: Option<Index>,
    fresh: Option<Index>,
    stored: Vec<(String, &'k [u8])>,
    held: HashMap<String, String>,
    ran: HashSet<String>,
    attempted: HashMap<String, Vec<Reading<'k>>>,
}

fn before_landing<'k>(kept: Option<&'k [u8]>, previous: Option<&'k [u8]>, run: Option<&'k Run<'k>>) -> Result<Early<'k>, String> {
    // The three indexes are independent until the readings meet, so each is opened and read on its own thread.
    let ((before, kept), fresh) = rayon::join(
        || rayon::join(|| previous.map(open).transpose(), || kept.map(read_readings).transpose().map_err(refused)),
        || run.map(|run| open(run.fresh)).transpose(),
    );
    let before = before?.flatten();
    let (stored, held) = kept?.map_or_else(|| (Vec::new(), HashMap::new()), |section| (section.cases, section.inputs.into_iter().collect::<HashMap<_, _>>()));
    let fresh = match fresh? {
        None => None,
        Some(index) => Some(index.ok_or_else(|| "a case fold wrote an index it cannot open".to_owned())?),
    };
    let ran = match run.map(|run| &run.announced) {
        None => HashSet::new(),
        Some(Announced::Cases(cases)) => cases.clone(),
        Some(Announced::OfFiles(files)) => fresh.as_ref().map(|index| index.announced(files)).transpose()?.unwrap_or_default(),
    };
    let attempted = run.and_then(|run| run.attempts).map(attempts::read).transpose()?.unwrap_or_default();
    Ok(Early { before, fresh, stored, held, ran, attempted })
}

/// The readings section over the index `landing` hands over once it is laid, which is asked for only once nothing else is left to read.
fn laid_over<'k, 'l>(
    kept: Option<&'k [u8]>,
    previous: Option<&'k [u8]>,
    run: Option<&'k Run<'k>>,
    landing: impl FnOnce() -> Option<(Option<&'l [u8]>, &'l HashSet<String>)>,
) -> Result<Option<Vec<u8>>, String> {
    let Early { before, fresh, stored, held, ran, mut attempted } = before_landing(kept, previous, run)?;
    let ran = &ran;
    let recorded = fresh.as_ref().map(Index::modules).transpose()?.unwrap_or_default();
    let same = |file: &str| run.is_none_or(|run| run.same.contains(file));
    // The landed index is read for every case the record holds, a superset of
    // those still holding readings, so it need not wait on them.
    let known: HashSet<&str> = ran.iter().map(String::as_str).chain(stored.iter().map(|(id, _)| id.as_str())).collect();
    fn reads<'i>(index: &'i Option<Index>, wanted: &HashSet<&str>) -> Result<HashMap<String, Read<'i>>, String> {
        index.as_ref().map_or_else(|| Ok(HashMap::new()), |index| index.reads(wanted))
    }
    let (held_back, now) = rayon::join(
        || -> Result<_, String> {
            let earlier = reads(&before, &known)?;
            // Each case decodes on its own thread; the rows are then applied in
            // order, so an id stored twice reads as its last row.
            let decoded = stored
                .par_iter()
                .map(|(id, bytes)| Ok((id.as_str(), expanded(&decode_case(bytes).map_err(refused)?, earlier.get(id).map(|read| read.regions.as_slice())))))
                .collect::<Result<Vec<_>, String>>()?;
            let mut holding: HashMap<&str, Vec<Reading>> = HashMap::new();
            for (id, readings) in decoded {
                match readings {
                    Some(readings) if !readings.is_empty() => holding.insert(id, readings),
                    _ => holding.remove(id),
                };
            }
            Ok((earlier, holding))
        },
        || reads(&fresh, &ran.iter().map(String::as_str).collect()),
    );
    let ((mut earlier, mut holding), now) = (held_back?, now?);
    // A file the run carried keeps what it ran over when it last ran.
    let read: HashSet<String> = now.values().map(|reading| reading.file.clone()).collect();
    // Each recorded case takes what was held of it out first, so the cases lay
    // on their own threads and move their regions rather than copy them. Nothing
    // below reads a recorded case's earlier readings again.
    // A retried case's attempts are its readings of this run; the read off the index is their union, and no reading.
    let taken: Vec<_> = now
        .into_iter()
        .map(|(id, reading)| (holding.remove(id.as_str()), earlier.remove(&id), attempted.remove(&id), id, reading))
        .map(|(prior, was, tried, id, reading)| (id, reading, prior, was, tried))
        .collect();
    let mut laid: HashMap<String, Vec<Reading>> = taken
        .into_par_iter()
        .map(|(id, reading, prior, mut was, tried)| {
            // Held readings stand in for the case's earlier read; without them,
            // the read itself is the one reading, its regions moved, not copied.
            let prior = match prior {
                Some(readings) => readings,
                None => was.as_mut().map(|was| vec![Reading { count: 1, stopped: was.stopped, regions: std::mem::take(&mut was.regions) }]).unwrap_or_default(),
            };
            let inputs = run.and_then(|run| run.inputs.as_ref()).and_then(|inputs| inputs.get(&reading.file));
            let stands = inputs == held.get(&reading.file) && entered(was.as_ref(), &prior).chain(reading.modules.iter().copied()).all(&same);
            let mut readings = if prior.is_empty() || !stands { Vec::new() } else { prior };
            let Read { stopped, regions, .. } = reading;
            for one in tried.unwrap_or_else(|| vec![Reading { count: 1, stopped, regions }]).into_iter().rev() {
                merged(&mut readings, one);
            }
            readings.truncate(LAYOUT.cases.readings);
            (id, readings)
        })
        .collect();
    // Everything above is read before the run's index has landed; what follows reads it.
    let (landed, cases) = landing().ok_or_else(|| "the case index was not laid".to_owned())?;
    let opened = landed.map(open).transpose()?.flatten();
    // A case the run did not record keeps its readings while the code they
    // read stands: a module the run recorded at another text drops them.
    let moved: HashSet<&str> = recorded.iter().copied().filter(|file| !same(file)).collect();
    for (id, readings) in holding {
        if ran.contains(id) || !cases.contains(id) {
            continue;
        }
        if !moved.is_empty() && entered(earlier.get(id), &readings).any(|module| moved.contains(module)) {
            continue;
        }
        laid.insert(id.to_owned(), readings);
    }
    // One run, as the index holds it, is what the index already says.
    let there = reads(&opened, &laid.keys().map(String::as_str).collect())?;
    let told: HashSet<String> = laid.par_iter().filter(|(id, readings)| readings.len() == 1 && readings[0].count == 1 && alike(&readings[0], there.get(id.as_str()))).map(|(id, _)| id.clone()).collect();
    laid.retain(|id, _| !told.contains(id));
    let files = opened.as_ref().map(Index::test_files).transpose()?.unwrap_or_default();
    let mut inputs = held.clone();
    for (file, digest) in run.and_then(|run| run.inputs.as_ref()).into_iter().flatten() {
        if read.contains(file) {
            inputs.insert(file.clone(), digest.clone());
        }
    }
    inputs.retain(|file, _| files.contains(file.as_str()));
    if laid.is_empty() && inputs.is_empty() {
        return Ok(None);
    }
    let cases: Vec<(&str, Vec<u8>)> = laid.par_iter().map(|(id, readings)| (id.as_str(), packed(readings, there.get(id)))).collect();
    let bytes = write_readings(cases, &inputs);
    Ok(Some(bytes))
}

/// `reading` laid over `readings` as the newest: an equal one there moves first and takes its count.
fn merged<'a>(readings: &mut Vec<Reading<'a>>, reading: Reading<'a>) {
    let found = readings.iter().position(|one| one.stopped == reading.stopped && one.regions == reading.regions).map(|at| readings.remove(at));
    let first = match found {
        None => reading,
        Some(found) => Reading { count: found.count + reading.count, ..found },
    };
    readings.insert(0, first);
}

fn refused(error: String) -> String {
    format!("the record's readings section is not one this build reads: {error}")
}

/// A case's readings in its bytes, as `packed` lays them: each earlier one
/// against the newest, and the newest against the regions the landed index
/// holds of the case, or whole where the index holds none of it or where its
/// regions cost no more bytes.
fn packed(readings: &[Reading<'_>], there: Option<&Read<'_>>) -> Vec<u8> {
    let (newest, rest) = readings.split_first().unwrap_or_else(|| unreachable!());
    let earlier: Vec<Stored> = rest.iter().map(|reading| Stored { count: reading.count, stopped: reading.stopped, ..against(&reading.regions, &newest.regions) }).collect();
    let whole = StoredView { count: newest.count, stopped: newest.stopped, regions: Some(&newest.regions), ..StoredView::default() };
    let whole = case_bytes_of(readings.len(), std::iter::once(whole).chain(earlier.iter().map(Stored::view)));
    let Some(there) = there else { return whole };
    let differing = Stored { count: newest.count, stopped: newest.stopped, ..against(&newest.regions, &there.regions) };
    let differing = case_bytes_of(readings.len(), std::iter::once(differing.view()).chain(earlier.iter().map(Stored::view)));
    if differing.len() <= whole.len() { differing } else { whole }
}

/// A case's stored readings in full, as `expanded` reads them: the newest
/// over `base`, each earlier one over the newest; absent where the newest
/// holds no regions and `base` is absent.
fn expanded<'a>(stored: &[Stored<'a>], base: Option<&[Region<'a>]>) -> Option<Vec<Reading<'a>>> {
    let first = stored.first()?;
    if first.regions.is_none() && base.is_none() {
        return None;
    }
    let newest = applied(first, base.unwrap_or_default());
    // The older readings are applied over the newest first, so the newest is moved in last rather than copied.
    let rest: Vec<Reading> = stored[1..].iter().map(|reading| Reading { count: reading.count, stopped: reading.stopped, regions: applied(reading, &newest) }).collect();
    Some(std::iter::once(Reading { count: first.count, stopped: first.stopped, regions: newest }).chain(rest).collect())
}

/// Every module a case's readings entered, as often as its regions name it in a row.
fn entered<'a, 's>(read: Option<&'a Read<'s>>, readings: &'a [Reading<'s>]) -> impl Iterator<Item = &'s str> + 'a {
    let mut last: Option<&str> = None;
    let regions = readings.iter().flat_map(|reading| reading.regions.iter().map(|region| region.module)).filter(move |module| {
        let again = last.is_some_and(|last| same_str(last, module));
        last = Some(module);
        !again
    });
    read.into_iter().flat_map(|read| read.modules.iter().copied()).chain(regions)
}

/// Whether two strings are the one string of one table: the same bytes at the same place.
fn same_str(one: &str, other: &str) -> bool {
    std::ptr::eq(one, other)
}

fn alike(reading: &Reading<'_>, read: Option<&Read<'_>>) -> bool {
    read.is_some_and(|read| reading.stopped == read.stopped && reading.regions == read.regions)
}

/// Every reading `section` keeps of case `id`, newest first, the newest read
/// off `index` where it is stored as its difference from it; absent when the
/// section keeps none of the case. Each reading is handed to `each`, since
/// its strings are borrowed from what this reads.
pub(crate) fn readings_of<T>(section: &[u8], index: Option<&[u8]>, id: &str, each: impl Fn(Reading<'_>) -> T) -> Result<Option<Vec<T>>, String> {
    let section = read_readings(section).map_err(refused)?;
    let Some((_, bytes)) = section.cases.iter().find(|(case, _)| case == id) else { return Ok(None) };
    let stored = decode_case(bytes).map_err(refused)?;
    let opened = match (stored.first(), index) {
        (Some(first), Some(index)) if first.regions.is_none() => open(index)?,
        _ => None,
    };
    let base = opened.as_ref().map(|index| index.reads(&HashSet::from([id]))).transpose()?.and_then(|mut reads| reads.remove(id)).map(|read| read.regions);
    Ok(expanded(&stored, Some(base.as_deref().unwrap_or_default())).map(|readings| readings.into_iter().map(each).collect()))
}

/// The first `limit` cases, in code-unit order of id, that `section` keeps both
/// a passing and a throwing reading of, with the runs each side counts, and
/// how many such cases it keeps; a case `skip` names is neither. One pass over
/// the section: the count and the end of a stored reading need no index.
/// Its passed and threw are `compareOutcomes`'s (`story/outcomes.ts`); change both together.
pub(crate) fn ran_both_ways(section: &[u8], limit: usize, skip: &HashSet<&str>) -> Result<(Vec<(String, u64, u64)>, usize), String> {
    let section = read_readings(section).map_err(refused)?;
    let (mut found, mut total) = (Vec::new(), 0);
    for (case, bytes) in section.cases.iter() {
        if skip.contains(&case[..]) {
            continue;
        }
        let (mut passed, mut threw) = (0, 0);
        for stored in decode_case(bytes).map_err(refused)? {
            match stored.stopped {
                Some(false) => passed += stored.count,
                Some(true) => threw += stored.count,
                None => {}
            }
        }
        if passed > 0 && threw > 0 {
            total += 1;
            if found.len() < limit {
                found.push((case.to_string(), passed, threw));
            }
        }
    }
    Ok((found, total))
}

#[cfg(test)]
#[path = "case_readings_lay_tests.rs"]
mod tests;
