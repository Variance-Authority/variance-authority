//! One module's regions laid by line, as the Node side asks them.

use std::cell::OnceCell;

use napi_derive::napi;

use crate::region_holders::{RanRegion, RegionHolders};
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

/// The regions that say what ran on a line, by their place in the module.
#[napi(object)]
pub struct RanRows {
    /// Those holding the line that hold no other region that does, in row order.
    pub innermost: Vec<u32>,
    /// The widest one holding it that was not entered.
    pub passed: Option<u32>,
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
/// them is made when first asked: what ran on a line needs no layout unless it was passed by.
#[napi]
pub struct RegionLayout {
    regions: Vec<LaidRegion>,
    /// Each region's function, and whether it was entered.
    ran: Vec<(Option<String>, bool)>,
    layout: OnceCell<Layout>,
    holders: OnceCell<RegionHolders>,
}

#[napi]
impl RegionLayout {
    /// bound: in, one module's regions
    #[napi(constructor)]
    pub fn new(regions: Vec<RegionSpan>) -> Self {
        let laid = |region: &RegionSpan| LaidRegion::new(&region.kind, region.start_line, region.end_line, region.source);
        Self {
            regions: regions.iter().map(laid).collect(),
            ran: regions.into_iter().map(|region| (region.function, region.entered.unwrap_or(false))).collect(),
            layout: OnceCell::new(),
            holders: OnceCell::new(),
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

    /// Which regions say what ran on `line`: those with source that hold it, but for the module's own.
    /// bound: one module's regions
    #[napi]
    pub fn ran_on(&self, line: f64) -> RanRows {
        let holders = self.holders.get_or_init(|| {
            let ran = self.regions.iter().zip(&self.ran);
            let ran = ran.map(|(laid, (function, entered))| RanRegion { laid: *laid, function: function.as_deref(), entered: *entered });
            RegionHolders::of(&ran.collect::<Vec<_>>())
        });
        let (innermost, passed) = holders.of_line(line as u32);
        RanRows { innermost: innermost.iter().map(|row| *row as u32).collect(), passed: passed.map(|row| row as u32) }
    }

    /// Whether a region other than the module's own holds both lines.
    #[napi]
    pub fn inside(&self, start: f64, end: f64) -> bool {
        self.layout().inside(start as u32, end as u32)
    }
}
