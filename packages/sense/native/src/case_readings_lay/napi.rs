//! The case readings lay and reader as TypeScript reaches them: buffers in and
//! out, the work done in [`super`].

use std::collections::{HashMap, HashSet};

use napi::bindgen_prelude::Buffer;
use napi_derive::napi;

use super::visited::Visited;
use super::{lay, open, ran_both_ways, readings_of, Announced, Region, Run};

/// Lay a run's case readings over the record's; see `layReadings`. `same` is
/// every file the run recorded from the text the landed index holds it at,
/// and `inputs` each test file's inputs as `[file, digest]`.
#[napi(catch_unwind)]
#[allow(clippy::too_many_arguments)]
pub fn lay_readings(
    kept: Option<Buffer>,
    previous: Option<Buffer>,
    landed: Option<Buffer>,
    cases: Vec<String>,
    fresh: Option<Buffer>,
    announced: Vec<String>,
    same: Vec<String>,
    inputs: Option<Vec<Vec<String>>>,
) -> napi::Result<Option<Buffer>> {
    let inputs = inputs
        .map(|pairs| pairs.into_iter().map(|pair| match <[String; 2]>::try_from(pair) {
            Ok([file, digest]) => Ok((file, digest)),
            Err(_) => Err(napi::Error::from_reason("an input is a file and its digest")),
        }).collect::<napi::Result<HashMap<_, _>>>())
        .transpose()?;
    let run = fresh.as_deref().map(|fresh| Run { fresh, announced: Announced::Cases(announced.into_iter().collect()), same: same.into_iter().collect(), inputs, attempts: None });
    let cases: HashSet<String> = cases.into_iter().collect();
    lay(kept.as_deref(), previous.as_deref(), landed.as_deref(), &cases, run.as_ref()).map(|bytes| bytes.map(Buffer::from)).map_err(napi::Error::from_reason)
}

/// One recorded run of one case, as `Reading` names it.
#[napi(object)]
pub struct CaseReading {
    pub count: f64,
    pub stopped: Option<bool>,
    pub regions: Vec<CaseRegion>,
}

/// One region a reading crossed, as `ReadRegion` names it.
#[napi(object)]
pub struct CaseRegion {
    pub module: String,
    pub name: String,
    pub path: String,
    pub start: f64,
    pub end: f64,
    pub value: Option<f64>,
}

/// The readings of case `id`; see `readingsOf`.
#[napi(catch_unwind)]
pub fn readings_of_case(section: Buffer, index: Option<Buffer>, id: String) -> napi::Result<Option<Vec<CaseReading>>> {
    readings_of(&section, index.as_deref(), &id, |reading| CaseReading {
        count: reading.count as f64,
        stopped: reading.stopped,
        regions: reading.regions.into_iter().map(region).collect(),
    })
    .map_err(napi::Error::from_reason)
}

/// A case `section` keeps both a passing and a throwing reading of.
#[napi(object)]
pub struct RanBothWays {
    pub id: String,
    pub passed: f64,
    pub threw: f64,
}

/// The first cases `section` keeps both a passing and a throwing reading of, and how many it keeps.
#[napi(object)]
pub struct CasesRanBothWays {
    pub cases: Vec<RanBothWays>,
    pub total: f64,
}

/// The first `limit` cases `section` keeps both a passing and a throwing reading of, apart from `skip`; see `ranBothWays`.
/// bound: the `limit` the caller names
#[napi(catch_unwind)]
pub fn cases_ran_both_ways(section: Buffer, limit: u32, skip: Vec<String>) -> napi::Result<CasesRanBothWays> {
    let skip: HashSet<&str> = skip.iter().map(String::as_str).collect();
    ran_both_ways(&section, limit as usize, &skip)
        .map(|(found, total)| CasesRanBothWays {
            cases: found.into_iter().map(|(id, passed, threw)| RanBothWays { id, passed: passed as f64, threw: threw as f64 }).collect(),
            total: total as f64,
        })
        .map_err(napi::Error::from_reason)
}

/// The regions case `id` crossed as `index` holds its newest run; see `newestRegions`.
#[napi(catch_unwind)]
pub fn newest_regions_of_case(index: Buffer, id: String) -> napi::Result<Option<Vec<CaseRegion>>> {
    let Some(index) = open(&index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let read = index.reads(&HashSet::from([id.as_str()])).map_err(napi::Error::from_reason)?.remove(&id);
    Ok(read.map(|read| read.regions.into_iter().map(region).collect()))
}

/// The paths a case visited, and each region it crossed beside the visits it ran on.
#[napi(object)]
pub struct CaseVisited {
    pub paths: Vec<String>,
    pub regions: Vec<VisitedRegion>,
}

/// One region, and the visits it ran on by their place in `paths`; none where no visit holds it.
#[napi(object)]
pub struct VisitedRegion {
    pub region: CaseRegion,
    pub on: Vec<u32>,
}

/// The paths case `id` visited as `index` holds its newest run; see `visitedRegions`.
/// bound: the paths and the regions of the one case named
#[napi(catch_unwind)]
pub fn visited_regions_of_case(index: Buffer, id: String) -> napi::Result<Option<CaseVisited>> {
    let Some(index) = open(&index).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let Some(visited) = Visited::of(index, &id).map_err(napi::Error::from_reason)? else { return Ok(None) };
    let regions = visited.regions().map_err(napi::Error::from_reason)?;
    let regions = regions.into_iter().map(|(held, on)| VisitedRegion { region: region(held), on }).collect();
    Ok(Some(CaseVisited { paths: visited.paths, regions }))
}

fn region(region: Region<'_>) -> CaseRegion {
    CaseRegion {
        module: region.module.to_string(),
        name: region.name.to_string(),
        path: region.path.to_string(),
        start: region.start as f64,
        end: region.end as f64,
        value: region.value.map(|value| value as f64),
    }
}

/// One retried case: its id, and the ids its attempts hold in an index, in the order they ran.
#[napi(object)]
pub struct CaseAttempts {
    pub id: String,
    pub attempts: Vec<String>,
}

/// The readings section of each case's attempts in `index`, the last attempt
/// first, for a driver that joins its attempts outside the case journals.
/// bound: the cases one test file's run retried, and each one's attempts
#[napi(catch_unwind)]
pub fn attempt_readings(index: Buffer, cases: Vec<CaseAttempts>) -> napi::Result<Buffer> {
    let cases: Vec<(String, Vec<String>)> = cases.into_iter().map(|case| (case.id, case.attempts)).collect();
    super::attempts::section(&index, &cases).map(Buffer::from).map_err(napi::Error::from_reason)
}
