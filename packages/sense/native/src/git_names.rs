//! How many file names one git command is handed. A command line has a limit in
//! bytes, not in names, so a list is cut by its length.

// compass: variance-authority.reach.source-scan

use crate::git::NAMED_BYTES;

/// `names` in order, in runs that each fit one command line. A name longer than that is a run of its own.
pub(crate) fn per_command<N: AsRef<str>>(mut names: &[N]) -> impl Iterator<Item = &[N]> {
    std::iter::from_fn(move || {
        let mut length = 0;
        let fit = names.iter().take_while(|name| {
            length += name.as_ref().len() + 1;
            length <= NAMED_BYTES
        });
        let (run, rest) = names.split_at(fit.count().max(1).min(names.len()));
        names = rest;
        (!run.is_empty()).then_some(run)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_is_cut_by_its_length_and_loses_no_name() {
        let names: Vec<String> = [100, 15_000, 900, 20_000, 1].iter().map(|length| "a".repeat(*length)).collect();
        let runs: Vec<Vec<usize>> = per_command(&names).map(|run| run.iter().map(String::len).collect()).collect();
        assert_eq!(runs, [vec![100, 15_000], vec![900], vec![20_000], vec![1]]);
        assert_eq!(per_command::<String>(&[]).count(), 0);
    }
}
