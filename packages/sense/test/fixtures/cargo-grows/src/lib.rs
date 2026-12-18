/// Each item once, in the order first seen: every item is looked for in what was kept before it.
pub fn dedupe(items: &[u32]) -> Vec<u32> {
    let mut seen = Vec::new();
    for item in items {
        if !contains(&seen, *item) {
            seen.push(*item);
        }
    }
    seen
}

fn contains(seen: &[u32], item: u32) -> bool {
    for each in seen {
        if *each == item {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    // One body run at three sizes, written once: one family, as one `it.each` body is.
    macro_rules! sizes {
        ($($name:ident: $n:expr),*) => {$(
            #[test]
            fn $name() {
                assert_eq!(super::dedupe(&(0..$n).collect::<Vec<u32>>()).len(), $n as usize);
            }
        )*};
    }

    sizes!(at_8: 8, at_16: 16, at_32: 32);
}
