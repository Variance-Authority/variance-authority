//! What the walk answers: the regions it opens, each a block of a kind, and
//! the insertions that place their probes.

/// What kind of region a block is, named for the construct that opens it.
/// `kind_name` spells each as `BlockKind` in `spliced.ts` does.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// A module's top level.
    Module = 0,
    /// A function body, from its parameters.
    Function = 1,
    /// An `if`'s `then` or `else`, a missing `else` included.
    Branch = 2,
    /// The statements after an `if`, `switch`, loop or `try`.
    Continuation = 3,
    /// Where an `await` returns.
    Resume = 4,
    /// A loop body.
    Loop = 5,
    /// A `switch` clause, `default` included, a missing one written in.
    Case = 6,
    /// A `catch` clause or a `finally` block.
    Handler = 7,
}

pub struct Block {
    pub kind: Kind,
    /// A declaration represented by a probe in the enclosing scope.
    pub(crate) declaration_probe: bool,
    pub owner: Option<u32>,
    pub name: String,
    pub path: String,
    pub start: u32,
    pub end: u32,
    /// A branch's: the condition of the `if` it is a side of, and the side.
    pub guard: Option<Guard>,
}

/// The span of an `if`'s condition, and the value of it that takes a branch:
/// `true` takes the `then`, `false` the `else`, a missing one included.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Guard {
    pub start: u32,
    pub end: u32,
    pub taken: bool,
}

/// One insertion: the offset, and the range of `Walker::texts` it inserts.
#[derive(Clone, Copy)]
pub struct Edit {
    pub at: u32,
    pub from: u32,
    pub to: u32,
}
