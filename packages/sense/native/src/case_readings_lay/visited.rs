// compass: variance-authority.reach.crossings
//! The paths one case visited, and the visits each region it crossed ran on.

use crate::case_readings::Region;
use crate::case_regions::regions_of;
use crate::case_shard::string;
use crate::case_visits;

use super::{row_bytes, Index};

/// One case of an index whose regions are read with the set of visits they ran on in place of their line.
pub(super) struct Visited {
    index: Index,
    row: u32,
    pub paths: Vec<String>,
    sets: Vec<Vec<u32>>,
}

impl Visited {
    /// Case `id` of `index`; absent where the index holds no such case or kept no paths of it.
    pub(super) fn of(mut index: Index, id: &str) -> Result<Option<Self>, String> {
        let Some(row) = index.ids.iter().rposition(|held| string(&index.strings, *held).is_ok_and(|held| held == id)) else { return Ok(None) };
        let bytes = row_bytes(&index.visits, row as u32)?;
        let Some(visits) = case_visits::read(bytes)? else { return Ok(None) };
        let values = bytes[visits.tail..].to_vec();
        let mut offsets = vec![0; index.ids.len() + 1];
        offsets[row + 1..].fill(values.len() as u32);
        index.lines = Some((values, offsets));
        Ok(Some(Visited { index, row: row as u32, paths: visits.paths, sets: visits.sets }))
    }

    /// Each region the case crossed, with the visits it ran on by their place in `paths`; none where no visit holds it.
    pub(super) fn regions(&self) -> Result<Vec<(Region<'_>, Vec<u32>)>, String> {
        let regions = regions_of(&self.index, &[self.row])?.swap_remove(0);
        regions
            .into_iter()
            .map(|region| {
                let Some(set) = region.value.and_then(|value| value.checked_sub(1)) else { return Ok((region, Vec::new())) };
                let on = self.sets.get(set as usize).ok_or("a case names a set of visits it does not hold")?.clone();
                Ok((region, on))
            })
            .collect()
    }
}
