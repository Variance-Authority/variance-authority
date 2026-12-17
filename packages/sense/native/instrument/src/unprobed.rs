//! The functions of one text that get no probes of their own: each one that
//! leaves the realm (`crossing.rs`), and each one a comment leaves out
//! (`left_out.rs`). The walk and every reader of what it wrote ask here, so a
//! reader never expects a probe the walk did not place.

use std::collections::HashSet;

use oxc_ast::ast::Program;

use crate::left_out::LeftOut;

/// Whose guards the walk passes through the tap, of one function.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Passes {
    /// Its own, and each nested function's as that one's.
    Own,
    /// None of its own, as a generator's, which hands nothing; each nested function's as that one's.
    Nested,
    /// Nothing in its text.
    Nothing,
}

#[derive(Debug, Default)]
pub struct Unprobed {
    /// The functions whose text leaves this realm, by span.
    crossing: HashSet<(u32, u32)>,
    /// What the author's comments leave out.
    pub(crate) left: LeftOut,
}

impl Unprobed {
    pub fn read(program: &Program) -> Self {
        Self::of(crate::crossing::crossing(program), LeftOut::read(program))
    }

    pub(crate) fn of(crossing: HashSet<(u32, u32)>, left: LeftOut) -> Self {
        Self { crossing, left }
    }

    /// Whether every function of the text has its probes: the usual text.
    pub(crate) fn none(&self) -> bool {
        self.crossing.is_empty() && self.left.spans.is_empty()
    }

    /// Whether the function spanning `span` has no probes of its own.
    pub fn function(&self, span: (u32, u32)) -> bool {
        self.crossing.contains(&span) || self.left.holds(span.0)
    }

    /// Whether a function starting or binding its parameters at `offset` is left out by a comment, or a value read there is.
    pub fn left_out(&self, offset: u32) -> bool {
        self.left.holds(offset)
    }

    /// [`Passes`] of the function spanning `span`.
    pub fn passes(&self, span: (u32, u32), generator: bool) -> Passes {
        if self.function(span) {
            Passes::Nothing
        } else if generator {
            Passes::Nested
        } else {
            Passes::Own
        }
    }
}
