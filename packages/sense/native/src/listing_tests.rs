use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Barrier};

use super::Listing;

#[test]
fn a_workspace_beneath_the_root_is_read_once_however_many_ask_at_once() {
    let files = HashMap::from([("app/package.json".to_owned(), 0)]);
    let listing = Listing::of(Arc::new(files), Arc::new(vec![true]), &[]);
    let root = Path::new("/nothing-is-here");
    listing.hold_links(&[]);
    let asking = 8;
    let reads = AtomicUsize::new(0);
    let together = Barrier::new(asking);
    std::thread::scope(|scope| {
        for _ in 0..asking {
            scope.spawn(|| {
                together.wait();
                listing.links_at(root, "app", || {
                    reads.fetch_add(1, Ordering::SeqCst);
                    std::thread::sleep(std::time::Duration::from_millis(50));
                    Some(br#"{ "name": "app" }"#.to_vec())
                })
            });
        }
    });
    assert_eq!(reads.into_inner(), 1, "one caller reads the manifest, the others take its answer");
}
