//! What a process says of the memory it holds: nothing under half its limit,
//! one warning past it, and a stop at the limit.

use super::{limit, said, Said};

const GIB: u64 = 1024 * 1024 * 1024;

#[test]
fn says_nothing_of_the_memory_a_large_checkout_needs() {
    assert_eq!(said("variance index --wait", 5 * GIB, 20 * 1024, false), Said::Nothing);
}

#[test]
fn warns_once_past_half_its_limit_naming_the_command_and_what_it_holds() {
    assert_eq!(
        said("variance index --wait", 10 * GIB, 20 * 1024, false),
        Said::Warn(
            "variance index --wait: holds 10240 MiB of memory, past half its limit of 20480 MiB; it stops itself at the limit \
             (VARIANCE_AUTHORITY_MEMORY_LIMIT). This is a defect in variance, not in your project.\n"
                .into()
        )
    );
    assert_eq!(said("variance index --wait", 15 * GIB, 20 * 1024, true), Said::Nothing);
}

#[test]
fn stops_at_its_limit_naming_the_limit_and_what_it_reached() {
    assert_eq!(
        said("variance index --wait", 20 * GIB + GIB / 2, 20 * 1024, true),
        Said::Stop(
            "variance index --wait: stopped itself holding 20992 MiB of memory, past its limit of 20480 MiB \
             (VARIANCE_AUTHORITY_MEMORY_LIMIT). This is a defect in variance, not in your project.\n"
                .into()
        )
    );
}

#[test]
fn reads_its_limit_in_mib_and_holds_20_gib_unless_told_another() {
    assert_eq!(limit(None), Ok(20 * 1024));
    assert_eq!(limit(Some("512")), Ok(512));
    assert_eq!(limit(Some("20G")), Err("VARIANCE_AUTHORITY_MEMORY_LIMIT is `20G`, not a whole number of MiB above 0.".into()));
    assert_eq!(limit(Some("0")), Err("VARIANCE_AUTHORITY_MEMORY_LIMIT is `0`, not a whole number of MiB above 0.".into()));
}
