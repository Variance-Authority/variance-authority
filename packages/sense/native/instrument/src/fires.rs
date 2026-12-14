//! What each region of a transformed text fires, and the probes that say so.

use crate::walk::{Block, Kind, Walker};

/// The authored regions each region of a project's transformed text fires.
pub struct Fires {
    /// By transformed region, in the order its probe fires them.
    pub regions: Vec<Vec<u32>>,
    /// By transformed region, the authored function a function stands for.
    own: Vec<Option<u32>>,
}

impl Fires {
    /// A function may fire regions of code inlined into it. They go in front of
    /// its own, so what it hands over, noted at the last visit, stands on it.
    pub fn new(mut regions: Vec<Vec<u32>>, authored: &[Block], transformed: &[Block]) -> Self {
        let function = |it: u32| authored[it as usize].kind == Kind::Function;
        let holder = |mut at: u32| loop {
            match authored[at as usize].owner {
                Some(owner) if !function(at) => at = owner,
                _ => return at,
            }
        };
        let own = transformed.iter().zip(&mut regions).map(|(region, fired)| {
            if region.kind != Kind::Function {
                return None;
            }
            let functions = || fired.iter().copied().filter(|it| function(*it));
            let own = functions().find(|it| authored[*it as usize].name == region.name).or_else(|| functions().next())?;
            fired.sort_by_key(|it| holder(*it) == own);
            Some(own)
        });
        let own = own.collect();
        Self { regions, own }
    }
}

impl Walker<'_> {
    /// The probe expression for a region: `__va(n)` for its own ordinal, or, on
    /// a transformed text, one call for each authored region it fires — and
    /// `void 0` for a region it fires none of, which only the project wrote.
    pub(crate) fn probe(&self, ordinal: u32) -> String {
        let Some(fires) = &self.fires else { return format!("__va({ordinal})") };
        match fires.regions[ordinal as usize].as_slice() {
            [] => "void 0".to_string(),
            fired => fired.iter().map(|it| format!("__va({it})")).collect::<Vec<_>>().join(","),
        }
    }

    /// What wraps an `await`: `__vaR(` and `,n)` for its own ordinal, one
    /// wrapper for each authored region it fires on a transformed text, and a
    /// bare pair of parentheses for a resume only the project wrote.
    pub(crate) fn resume(&self, ordinal: u32) -> (String, String) {
        let fired = match &self.fires {
            None => vec![ordinal],
            Some(fires) => fires.regions[ordinal as usize].clone(),
        };
        match fired.as_slice() {
            [] => ("(".to_string(), ")".to_string()),
            _ => ("__vaR(".repeat(fired.len()), fired.iter().map(|it| format!(",{it})")).collect()),
        }
    }

    /// The region a function hands over under: its own, or nothing for one only
    /// the project's transform wrote, which no visit stands for.
    pub(crate) fn hands(&self, entry: u32) -> Option<u32> {
        self.fires.as_ref().map_or(Some(entry), |fires| fires.own[entry as usize])
    }
}
