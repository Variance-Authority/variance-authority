//! The attempts of a run's retried cases as readings: one reading an attempt,
//! the last first, in the section the record keeps readings in, so a lay
//! takes them as the run's readings of those cases.

use std::collections::{HashMap, HashSet};

use super::{merged, open, Reading};
use crate::case_readings::{case_bytes_of, StoredView};
use crate::record_parts::write_readings;

/// The readings section of `cases`, each a case's id and the ids its attempts
/// hold in `index`, in the order they ran: each attempt's regions whole, equal
/// attempts one reading with their count.
pub(crate) fn section(index: &[u8], cases: &[(String, Vec<String>)]) -> Result<Vec<u8>, String> {
    let opened = open(index)?.ok_or_else(|| "an attempts fold wrote an index it cannot open".to_owned())?;
    let wanted: HashSet<&str> = cases.iter().flat_map(|(_, attempts)| attempts.iter().map(String::as_str)).collect();
    let mut reads = opened.reads(&wanted)?;
    let mut laid = Vec::with_capacity(cases.len());
    for (id, attempts) in cases {
        let mut readings: Vec<Reading> = Vec::new();
        for attempt in attempts {
            // An attempt that crossed nothing lies in no region, and reads as nothing.
            let (stopped, regions) = reads.remove(attempt).map_or((None, Vec::new()), |read| (read.stopped, read.regions));
            merged(&mut readings, Reading { count: 1, stopped, regions });
        }
        let views = readings.iter().map(|reading| StoredView { count: reading.count, stopped: reading.stopped, regions: Some(&reading.regions), ..StoredView::default() });
        laid.push((id.as_str(), case_bytes_of(readings.len(), views)));
    }
    Ok(write_readings(laid, &HashMap::new()))
}

/// The readings `section` holds of each case, newest first.
pub(crate) fn read(section: &[u8]) -> Result<HashMap<String, Vec<Reading<'_>>>, String> {
    let section = crate::record_parts::read_readings(section).map_err(super::refused)?;
    let mut read = HashMap::with_capacity(section.cases.len());
    for (id, bytes) in section.cases {
        let stored = crate::case_readings::decode_case(bytes).map_err(super::refused)?;
        if let Some(readings) = super::expanded(&stored, None) {
            read.insert(id, readings);
        }
    }
    Ok(read)
}
