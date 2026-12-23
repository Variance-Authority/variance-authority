//! One module's regions laid by line, as the Node side asks them.

use napi_derive::napi;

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

/// The regions of one module, kept for the lines asked of them.
#[napi]
pub struct RegionLayout {
    layout: Layout,
}

#[napi]
impl RegionLayout {
    /// bound: in, one module's regions
    #[napi(constructor)]
    pub fn new(regions: Vec<RegionSpan>) -> Self {
        let laid = |region: &RegionSpan| LaidRegion::new(&region.kind, region.start_line, region.end_line, region.source);
        Self { layout: Layout::of(regions.iter().map(laid).collect()) }
    }

    /// What each line of `start..=end` charges, up to the first no region with source holds.
    /// bound: one module's regions
    #[napi]
    pub fn charge_range(&self, start: u32, end: u32) -> ChargedRows {
        let charged = self.layout.charge_range(start, end);
        ChargedRows { rows: charged.rows.into_iter().map(|row| row as u32).collect(), held: charged.held }
    }

    /// Whether a region other than the module's own holds both lines.
    #[napi]
    pub fn inside(&self, start: u32, end: u32) -> bool {
        self.layout.inside(start, end)
    }
}
