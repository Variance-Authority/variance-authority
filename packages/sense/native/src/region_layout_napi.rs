//! One module's regions laid by line, as the Node side asks them.

use std::cell::OnceCell;

use napi_derive::napi;

use crate::region_holders::{RanLayout, RanRegion};
use crate::region_layout::{LaidRegion, RegionLayout as Layout};

/// One region's lines and kind, as a journey file's block spells them.
#[napi(object)]
pub struct RegionSpan {
    pub kind: String,
    pub start_line: u32,
    pub end_line: u32,
    pub source: bool,
    /// The function it is written in, and whether the case entered it: `ran_on` reads them.
    pub function: Option<String>,
    pub entered: Option<bool>,
}

/// Where the case stands on a line, by the regions' places in the module: `Ran`
/// in `region_holders.rs` says what each is.
#[napi(object)]
pub struct RanRows {
    pub entered: Option<u32>,
    pub unowned: Option<u32>,
    pub passed: Option<u32>,
    pub partly: bool,
}

/// The rows a range of lines charges.
#[napi(object)]
pub struct ChargedRows {
    /// By their place in the module, in the order the lines charged them.
    pub rows: Vec<u32>,
    /// False when a line of the range is in no region with source.
    pub held: bool,
}

/// The regions of one module, kept for the lines asked of them. Each reading of
/// them is made when first asked, so a caller pays for the one it asks.
#[napi]
pub struct RegionLayout {
    regions: Vec<LaidRegion>,
    /// Each region's function, and whether it was entered.
    ran: Vec<(Option<String>, Option<bool>)>,
    /// Whether every region says if it was entered.
    entered_known: bool,
    layout: OnceCell<Layout>,
    ran_layout: OnceCell<RanLayout>,
}

#[napi]
impl RegionLayout {
    /// bound: in, one module's regions
    #[napi(constructor)]
    pub fn new(regions: Vec<RegionSpan>) -> Self {
        let laid = |region: &RegionSpan| LaidRegion::new(&region.kind, region.start_line, region.end_line, region.source);
        Self {
            regions: regions.iter().map(laid).collect(),
            entered_known: regions.iter().all(|region| region.entered.is_some()),
            ran: regions.into_iter().map(|region| (region.function, region.entered)).collect(),
            layout: OnceCell::new(),
            ran_layout: OnceCell::new(),
        }
    }

    fn layout(&self) -> &Layout {
        self.layout.get_or_init(|| Layout::of(&self.regions))
    }

    /// What each line of `start..=end` charges, up to the first no region with source holds.
    /// The lines are `f64`, so one past 32 bits stays past every region: a `u32` argument would wrap.
    /// bound: one module's regions
    #[napi]
    pub fn charge_range(&self, start: f64, end: f64) -> ChargedRows {
        let charged = self.layout().charge_range(start as u32, end as u32);
        ChargedRows { rows: charged.rows.into_iter().map(|row| row as u32).collect(), held: charged.held }
    }

    /// Where the case stands on `line`, by the regions with source that hold it but for the module's own.
    #[napi]
    pub fn ran_on(&self, line: f64) -> napi::Result<RanRows> {
        if !self.entered_known {
            return Err(napi::Error::from_reason("what ran on a line is asked of regions that say whether each was entered"));
        }
        let ran = self.ran_layout.get_or_init(|| {
            let ran = self.regions.iter().zip(&self.ran);
            let ran = ran.map(|(laid, (function, entered))| RanRegion { laid: *laid, function: function.as_deref(), entered: *entered == Some(true) });
            RanLayout::of(&ran.collect::<Vec<_>>())
        });
        let ran = ran.of_line(line as u32);
        let row = |row: Option<usize>| row.map(|row| row as u32);
        Ok(RanRows { entered: row(ran.entered), unowned: row(ran.unowned), passed: row(ran.passed), partly: ran.partly })
    }

    /// Whether a region other than the module's own holds both lines.
    #[napi]
    pub fn inside(&self, start: f64, end: f64) -> bool {
        self.layout().inside(start as u32, end as u32)
    }
}
