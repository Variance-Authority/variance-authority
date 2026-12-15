//! The walk's slicing: rows, kept flags and targets stay on their own file.

use super::*;

type Row = (String, Option<u8>);

/// Each file's row, kept flag and targets come from that file, in the wave's
/// order, whether the wave is one slice, a few, or slices that do not divide it;
/// each slice is settled whole, from where it starts in the wave.
#[test]
fn a_sliced_wave_keeps_every_file_on_its_own_row() {
    let wave: Vec<String> = (0..7).map(|n| format!("f{n}.ts")).collect();
    let oids: Vec<Option<Oid>> = (0..7u8).map(|n| (n % 2 == 0).then_some([n; 20])).collect();
    let expected: Vec<Row> = wave.iter().zip(0u8..).map(|(file, n)| (file.clone(), (n % 2 == 0).then_some(n))).collect();
    for slice in [1, 3, 7, 16] {
        let reading = |files: &[String], oids: Vec<Option<Oid>>| {
            assert_eq!(files.len(), oids.len());
            let rows: Vec<Row> = files.iter().zip(&oids).map(|(file, oid)| (file.clone(), oid.map(|oid| oid[0]))).collect();
            (rows, oids.iter().map(Option::is_some).collect())
        };
        let resolving = |files: &[String], rows: &[Row]| {
            files.iter().zip(rows).map(|(file, (row, _))| vec![format!("{file} read {row}")]).collect()
        };
        // Each slice is settled once it is resolved, knowing where it starts in the wave.
        let settling = |start: usize, files: &[String], rows: Vec<Row>, kept: &[bool], targets: Vec<Vec<String>>| {
            assert_eq!(files, &wave[start..start + files.len()], "slice {slice}");
            assert_eq!((rows.len(), kept.len(), targets.len()), (files.len(), files.len(), files.len()), "slice {slice}");
            (rows, kept.to_vec(), targets)
        };
        let settled = read_resolved(&wave, slice, oids.clone(), reading, resolving, settling);
        let (mut read, mut kept, mut targets) = (Vec::new(), Vec::new(), Vec::new());
        for (rows, flags, reached) in settled {
            read.extend(rows);
            kept.extend(flags);
            targets.extend(reached);
        }
        assert_eq!(read, expected, "slice {slice}");
        assert_eq!(kept, oids.iter().map(Option::is_some).collect::<Vec<_>>(), "slice {slice}");
        assert_eq!(targets, wave.iter().map(|file| vec![format!("{file} read {file}")]).collect::<Vec<_>>(), "slice {slice}");
    }
}

/// macOS spells every temporary directory through a link, and the resolver
/// answers through links: a walk from a linked root lands its imports and
/// spells its alias candidates as from the canonical root.
#[cfg(unix)]
#[test]
fn a_walk_from_a_linked_root_lands_as_from_its_canonical_root() {
    let base = std::env::temp_dir().join(format!("sense-walk-linked-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&base);
    let real = base.join("real");
    let files = [
        ("tsconfig.json", r#"{ "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["src/*"] } } }"#),
        ("src/a.ts", "import './b';\nimport type { Missing } from '@app/missing';\n"),
        ("src/b.ts", "export {};\n"),
    ];
    for (file, text) in files {
        std::fs::create_dir_all(real.join(file).parent().unwrap()).unwrap();
        std::fs::write(real.join(file), text).unwrap();
    }
    let root = base.join("linked");
    std::os::unix::fs::symlink(&real, &root).unwrap();
    let known: HashMap<String, u32> = files.iter().map(|(file, _)| (*file).to_owned()).zip(0..).collect();
    let parsing = |paths: &[&str]| {
        let held = |path: &str| files.iter().find(|(file, _)| *file == path).map(|(_, text)| *text);
        paths.iter().map(|path| held(path).map(|text| crate::read_any::read_file(path, text, &oxc_allocator::Allocator::default(), true))).collect()
    };
    let texting = |_: &str| None;
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let options = GraphOptions {
        root: root.to_string_lossy().into_owned(),
        seeds: vec!["src/a.ts".to_owned()],
        largest_file: None,
        readers: None,
        tsconfig: crate::resolve::Tsconfig::from_js(None),
        condition_names: None,
        include_parses: false,
    };
    let walked = walk_beyond(options, &HashMap::new(), &[], Arc::new(Listing::default()), &world, &Neighbours::default(), &|_| true, &|_, _| None, &FromBlob::default(), &TreeObjects::default());
    let _ = std::fs::remove_dir_all(&base);
    assert_eq!(walked.targets[0].first, ["src/b.ts", ""]);
    assert!(walked.targets[0].candidates.contains(&"src/missing".to_owned()), "{:?}", walked.targets[0].candidates);
}

/// A Java name that lands nowhere is a candidate in each root that already
/// holds its package, so a file added there makes the importer's record be
/// read again, and in no other root: a root count must not multiply a miss.
#[cfg(feature = "grammars")]
#[test]
fn a_java_name_that_lands_nowhere_is_witnessed_only_where_its_package_already_is() {
    // Forty modules hold `com` but not `com.acme.app`: a miss in the app's
    // package must not keep a path per root that could hold it.
    let mut files: Vec<(String, String)> = vec![
        ("app/src/main/java/com/acme/app/Service.java".to_owned(), "package com.acme.app;\nclass Service {}\n".to_owned()),
        ("app/src/test/java/com/acme/app/ServiceTest.java".to_owned(), "package com.acme.app;\nclass ServiceTest { Helper helper; }\n".to_owned()),
    ];
    files.extend((0..40).map(|at| (format!("m{at}/src/main/java/com/acme/m{at}/Other.java"), format!("package com.acme.m{at};\nclass Other {{}}\n"))));
    let root = std::env::temp_dir().join(format!("sense-walk-jvm-tried-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (file, text) in &files {
        std::fs::create_dir_all(root.join(file).parent().unwrap()).unwrap();
        std::fs::write(root.join(file), text).unwrap();
    }
    let known: HashMap<String, u32> = files.iter().map(|(file, _)| file.clone()).zip(0..).collect();
    let held = |path: &str| files.iter().find(|(file, _)| file == path).map(|(_, text)| text.as_str());
    let parsing = |paths: &[&str]| {
        paths.iter().map(|path| held(path).map(|text| crate::read_any::read_file(path, text, &oxc_allocator::Allocator::default(), true))).collect()
    };
    let texting = |path: &str| held(path).map(str::to_owned);
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let options = GraphOptions {
        root: root.to_string_lossy().into_owned(),
        seeds: vec![files[1].0.clone()],
        largest_file: None,
        readers: None,
        tsconfig: crate::resolve::Tsconfig::from_js(None),
        condition_names: None,
        include_parses: false,
    };
    let walked = walk_beyond(options, &HashMap::new(), &[], Arc::new(Listing::default()), &world, &Neighbours::default(), &|_| true, &|_, _| None, &FromBlob::default(), &TreeObjects::default());
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(walked.targets[0].candidates, ["app/src/main/java/com/acme/app/Helper.java", "app/src/test/java/com/acme/app/Helper.java"]);
}

/// A warm update walks round after round over one tree: the world it is
/// handed reads every `.rs` file for Rust's module tree once, not per round.
#[cfg(feature = "grammars")]
#[test]
fn rounds_over_one_world_read_the_module_tree_once() {
    use std::sync::Mutex;
    let files = [("src/lib.rs", "mod a;\nmod b;\n"), ("src/a.rs", "use crate::b;\n"), ("src/b.rs", "pub fn b() {}\n")];
    let root = std::env::temp_dir().join(format!("sense-walk-rounds-{}", std::process::id()));
    for (file, text) in files {
        std::fs::create_dir_all(root.join(file).parent().unwrap()).unwrap();
        std::fs::write(root.join(file), text).unwrap();
    }
    let known: HashMap<String, u32> = files.iter().map(|(file, _)| (*file).to_owned()).zip(0..).collect();
    let asked = Mutex::new(Vec::<String>::new());
    let parsing = |paths: &[&str]| {
        asked.lock().unwrap().extend(paths.iter().map(|path| (*path).to_owned()));
        let held = |path: &str| files.iter().find(|(file, _)| *file == path).map(|(_, text)| *text);
        paths.iter().map(|path| held(path).map(|text| crate::read_any::read_file(path, text, &oxc_allocator::Allocator::default(), true))).collect()
    };
    let texting = |_: &str| None;
    let world = World::new(Some(&known), None).reading(&parsing, &texting);
    let round = |seed: &str| {
        let options = GraphOptions {
            root: root.to_string_lossy().into_owned(),
            seeds: vec![seed.to_owned()],
            largest_file: None,
            readers: None,
            tsconfig: crate::resolve::Tsconfig::from_js(None),
            condition_names: None,
            include_parses: false,
        };
        let listing = Arc::new(Listing::default());
        walk_beyond(options, &HashMap::new(), &[], listing, &world, &Neighbours::default(), &|_| true, &|_, _| None, &FromBlob::default(), &TreeObjects::default())
    };
    let (first, second) = (round("src/lib.rs"), round("src/a.rs"));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(first.targets[0].first, ["src/a.rs", "src/b.rs"]);
    assert_eq!(second.targets[0].first, ["src/b.rs"]);
    let mut asked = asked.into_inner().unwrap();
    asked.sort_unstable();
    assert_eq!(asked, ["src/a.rs", "src/b.rs", "src/lib.rs"]);
}

#[test]
fn an_empty_wave_reads_and_resolves_nothing() {
    let settled = read_resolved(
        &[],
        SLICE,
        Vec::new(),
        |_: &[String], _| -> (Vec<Row>, Vec<bool>) { panic!("nothing to read") },
        |_: &[String], _: &[Row]| -> Vec<Vec<String>> { panic!("nothing to resolve") },
        |_: usize, _: &[String], _: Vec<Row>, _: &[bool], _: Vec<Vec<String>>| -> Vec<Row> { panic!("nothing to settle") },
    );
    assert!(settled.is_empty());
}

/// A parse kept for a file the checkout leaves out stands for it only where
/// git's objects hold its blob: a `blob:none` clone that never fetched it
/// records it as not held, whatever another checkout's parse a cache holds.
#[test]
fn a_kept_parse_of_a_file_whose_blob_is_not_held_is_read_again_as_not_held() {
    use crate::git_fixture::{git, repository};
    let root = repository("walk-kept-not-held", &[("in.ts", b"export const kept = 1;\n"), ("out.ts", b"export const left = 2;\n")]);
    git(&root, &["update-index", "--skip-worktree", "out.ts"]);
    std::fs::remove_file(root.join("out.ts")).unwrap();
    let hex = git(&root, &["rev-parse", "HEAD:out.ts"]);
    std::fs::remove_file(root.join(".git/objects").join(&hex[..2]).join(&hex[2..])).unwrap();
    let kept = |_: &str, file: &str| Some(crate::read_any::read_file(file, "export const left = 2;\n", &oxc_allocator::Allocator::default(), true));

    let (read, answered) = read_held(
        root.to_str().unwrap(),
        &TreeObjects::default(),
        &["out.ts".to_owned()],
        &[format!("git:{hex}")],
        None,
        Some(true),
        None,
        &kept,
    );
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(answered, [false], "the kept parse does not stand for a blob git does not hold");
    assert!(read[0].0.unknown.as_deref().is_some_and(|unknown| unknown.contains("out.ts is not held")), "{:?}", read[0].0.unknown);
}

/// Each file of a slice gets its own answer, in the slice's order, however
/// many readers check the kept parses: a kept parse stands where the working
/// bytes are the blob it is kept under, or where the disk lacks the file and
/// git holds the blob, and a file whose bytes moved, or that nothing kept, is
/// read off the disk.
#[test]
fn kept_parses_are_checked_against_each_file_and_answered_in_the_slices_order() {
    use crate::git_fixture::{git, repository};
    let text = |n: usize| format!("export const v{n} = {n};\n");
    let files: Vec<String> = (0..24).map(|n| format!("f{n:02}.ts")).collect();
    let texts: Vec<String> = (0..files.len()).map(text).collect();
    let committed: Vec<(&str, &[u8])> = files.iter().zip(&texts).map(|(file, text)| (file.as_str(), text.as_bytes())).collect();
    let root = repository("walk-kept-order", &committed);
    let oids: Vec<Option<Oid>> = files.iter().map(|file| git::parse_oid(git(&root, &["rev-parse", &format!("HEAD:{file}")]).as_bytes())).collect();
    for (n, file) in files.iter().enumerate() {
        match n % 4 {
            1 => std::fs::write(root.join(file), format!("export const moved{n} = {n};\n")).unwrap(),
            2 => {
                git(&root, &["update-index", "--skip-worktree", file]);
                std::fs::remove_file(root.join(file)).unwrap();
            }
            _ => {}
        }
    }
    let parse = |file: &str, text: &str| crate::read_any::read_file(file, text, &oxc_allocator::Allocator::default(), true);
    let json = |read: &crate::read::Read| serde_json::to_string(read).unwrap();
    let kept = |_: &str, file: &str| (file[1..3].parse::<usize>().unwrap() % 4 != 3).then(|| parse(file, "export const kept = 0;\n"));
    let root_text = root.to_str().unwrap().to_owned();

    let (read, answered) = read_kept(&root_text, &TreeObjects::default(), &files, oids, None, Some(true), Some(4), &kept, &FromBlob::default());
    let disk: Vec<Option<String>> = files.iter().map(|file| std::fs::read_to_string(root.join(file)).ok()).collect();
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(read.len(), files.len());
    for (n, file) in files.iter().enumerate() {
        let stands = n % 4 == 0 || n % 4 == 2;
        assert_eq!(answered[n], stands, "{file}");
        let expected = if stands { parse(file, "export const kept = 0;\n") } else { parse(file, disk[n].as_deref().unwrap()) };
        assert_eq!(json(&read[n].0), json(&expected), "{file}");
    }
}
