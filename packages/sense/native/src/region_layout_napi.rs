//! One module's regions laid by line, as the Node side asks them.

use std::cell::OnceCell;

use napi_derive::napi;

use crate::region_holders::RegionHolders;
use crate::region_layout::{LaidRegion, RegionLayout as Layout};

/// One region's lines and kind, as a journey file's block spells them.
#[napi(object)]
pub struct RegionSpan {
    pub kind: String,
    pub start_line: u32,
    pub end_line: u32,
    pub source: bool,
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
/// them is made when first asked: a line the regions hold needs no layout.
#[napi]
pub struct RegionLayout {
    regions: Vec<LaidRegion>,
    layout: OnceCell<Layout>,
    holders: OnceCell<RegionHolders>,
}

#[napi]
impl RegionLayout {
    /// bound: in, one module's regions
    #[napi(constructor)]
    pub fn new(regions: Vec<RegionSpan>) -> Self {
        let laid = |region: &RegionSpan| LaidRegion::new(&region.kind, region.start_line, region.end_line, region.source);
        Self { regions: regions.iter().map(laid).collect(), layout: OnceCell::new(), holders: OnceCell::new() }
    }

    fn layout(&self) -> &Layout {
        self.layout.get_or_init(|| Layout::of(self.regions.clone()))
    }

    /// What each line of `start..=end` charges, up to the first no region with source holds.
    /// The lines are `f64`, so one past 32 bits stays past every region: a `u32` argument would wrap.
    /// bound: one module's regions
    #[napi]
    pub fn charge_range(&self, start: f64, end: f64) -> ChargedRows {
        let charged = self.layout().charge_range(start as u32, end as u32);
        ChargedRows { rows: charged.rows.into_iter().map(|row| row as u32).collect(), held: charged.held }
    }

    /// The regions with source that hold `line`, but for the module's own, by their place in it.
    /// bound: one module's regions
    #[napi]
    pub fn holding(&self, line: f64) -> Vec<u32> {
        let holders = self.holders.get_or_init(|| RegionHolders::of(&self.regions));
        holders.of_line(line as u32).into_iter().map(|row| row as u32).collect()
    }

    /// Whether a region other than the module's own holds both lines.
    #[napi]
    pub fn inside(&self, start: f64, end: f64) -> bool {
        self.layout().inside(start as u32, end as u32)
    }
}
