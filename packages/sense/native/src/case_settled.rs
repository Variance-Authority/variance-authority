//! How a case settled: the states a record keeps and how two shards' say join.

/// The `tests.stopped` column's three states, as `execution-set-format.ts`
/// spells them: a producer that cannot see a case settle says nothing.
pub const UNSETTLED: u8 = 0;
pub const FINISHED: u8 = 1;
pub const STOPPED: u8 = 2;

/// One case's settling across two frames or shards: one attempt that finished
/// is a whole journey, so it stopped only when every attempt that spoke stopped.
pub fn settled_across(first: u8, second: u8) -> u8 {
    if first == FINISHED || second == FINISHED {
        FINISHED
    } else if first == STOPPED || second == STOPPED {
        STOPPED
    } else {
        UNSETTLED
    }
}
