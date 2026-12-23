//! How far a record's cases got into a range, and the one word it is painted
//! with: the rule `covering`, the review and the marks of `ask uses` share.

// compass: variance-authority.reach

use napi_derive::napi;

/// How far cases got into a range, first match first: `Reach` in `range-state.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reach {
    /// A case called in.
    Entered,
    /// A case ran it in a text an edit wrote over, so which case is not known.
    Overwritten,
    /// A comment leaves code of it out of the recording.
    LeftOut,
    /// It ran only while its module evaluated.
    Loaded,
    /// Nobody was in, and whether a case that could have been stopped first was not recorded.
    Unknown,
    /// Nobody was in, and each case that could have been finished.
    Unwalked,
    /// Nobody was in, and a case that could have been stopped first.
    Hole,
}

/// What a record holds of one range.
#[derive(Clone, Copy)]
pub(crate) struct Crossed {
    /// How many cases called in.
    pub(crate) called: u32,
    /// Whether a case may have run it in a text an edit wrote over.
    pub(crate) overwritten: bool,
    pub(crate) left_out: bool,
    pub(crate) loaded: bool,
    /// Whether a case that could have reached it stopped first. None when that was not recorded.
    pub(crate) stopped: Option<bool>,
}

impl Crossed {
    pub(crate) fn reach(self) -> Reach {
        match self {
            Self { called: 1.., .. } => Reach::Entered,
            Self { overwritten: true, .. } => Reach::Overwritten,
            Self { left_out: true, .. } => Reach::LeftOut,
            Self { loaded: true, .. } => Reach::Loaded,
            Self { stopped: None, .. } => Reach::Unknown,
            Self { stopped: Some(false), .. } => Reach::Unwalked,
            Self { stopped: Some(true), .. } => Reach::Hole,
        }
    }

    /// `RangeState` in `range-state.ts`.
    pub(crate) fn state(self) -> Option<&'static str> {
        match self.reach() {
            Reach::Overwritten | Reach::LeftOut | Reach::Unknown => None,
            Reach::Entered if self.called > 1 || self.overwritten || self.left_out => Some("walked"),
            Reach::Entered => self.stopped.map(|stopped| if stopped { "walked" } else { "alone" }),
            reach => Some(reach.word()),
        }
    }
}

impl Reach {
    fn word(self) -> &'static str {
        match self {
            Self::Entered => "entered",
            Self::Overwritten => "overwritten",
            Self::LeftOut => "left-out",
            Self::Loaded => "loaded",
            Self::Unknown => "unknown",
            Self::Unwalked => "unwalked",
            Self::Hole => "hole",
        }
    }

    /// Whether nothing recorded says it ran, or that it may have.
    pub(crate) fn nobody(self) -> bool { matches!(self, Self::Unknown | Self::Unwalked | Self::Hole) }
}

/// The word for how far cases got into a range.
#[napi]
pub fn range_reach(called: u32, overwritten: bool, left_out: bool, loaded: bool, stopped: Option<bool>) -> String {
    Crossed { called, overwritten, left_out, loaded, stopped }.reach().word().to_owned()
}

/// The word a range is painted with, or `null`.
#[napi]
pub fn range_state(called: u32, overwritten: bool, left_out: bool, loaded: bool, stopped: Option<bool>) -> Option<String> {
    Crossed { called, overwritten, left_out, loaded, stopped }.state().map(str::to_owned)
}
