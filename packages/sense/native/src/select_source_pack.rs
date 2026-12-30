// compass: variance-authority.reach.source-index

use std::collections::HashSet;
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};

use rustix::fs::{openat, Mode, OFlags};

use super::{Stage, Worktree};

// Below this crossover the extra Git processes cost more than the loose writes.
const MIN_NAMES: usize = 128;
const MAX_BLOB: u64 = 512 * 1024;
const MAX_BYTES: u64 = 32 * 1024 * 1024;

/// Git still stages the named files under its normal policy. A pack of raw
/// blobs only saves writes when Git independently arrives at the same objects.
pub(super) fn take(ordinary: &Stage<'_>, names: &[&str], input: &Path) -> Option<Worktree> {
    take_after_preparation(ordinary, names, input, seed)
}

fn take_after_preparation(
    ordinary: &Stage<'_>, names: &[&str], input: &Path, prepare: impl FnOnce(&Stage<'_>, &[&str]) -> Option<PathBuf>,
) -> Option<Worktree> {
    if names.len() < MIN_NAMES {
        return None;
    }
    let before = policy(ordinary, names)?;
    let packed = Stage::copy(ordinary.root, &ordinary.index, ordinary.writing.clone()).ok()?;
    let pack_index = prepare(&packed, names)?;
    let pack_objects = object_listing(&ordinary.git(&["show-index"], File::open(pack_index).ok()?.into()).ok()?, b'\n')?;
    let packed_objects: HashSet<_> = pack_objects.iter().map(Vec::as_slice).collect();
    if index_objects(ordinary)?.iter().any(|id| packed_objects.contains(id.as_slice())) || policy(ordinary, names)? != before {
        return None;
    }
    packed.add_names(input).ok()?;
    // Only canonical objects of the named stage may become visible to readers.
    // Raw blobs left over from conversions or late edits need the ordinary path.
    let staged_objects: HashSet<_> = index_objects(&packed)?.into_iter().collect();
    if !pack_objects.iter().all(|id| staged_objects.contains(id)) {
        return None;
    }
    let tree = packed.finish(true, None).ok()?;
    // A lasting policy change invalidates this capture even if Git staged it.
    (policy(ordinary, names)? == before).then_some(tree)
}

fn seed(stage: &Stage<'_>, names: &[&str]) -> Option<PathBuf> {
    let mut stream = tempfile::tempfile_in(stage.scratch.path()).ok()?;
    {
        let root = File::open(stage.root).ok()?;
        let mut script = BufWriter::new(&stream);
        let mut bytes = Vec::new();
        let mut remaining = MAX_BYTES;
        let mut count = 0;
        for name in names {
            let Some(file) = inside(&root, Path::new(name)) else { continue };
            let metadata = file.metadata().ok()?;
            if !metadata.is_file() || metadata.len() > MAX_BLOB {
                continue;
            }
            bytes.clear();
            file.take(MAX_BLOB.min(remaining) + 1).read_to_end(&mut bytes).ok()?;
            let len = bytes.len() as u64;
            if len > remaining {
                return None;
            }
            if len > MAX_BLOB {
                continue;
            }
            write!(script, "blob\ndata {len}\n").ok()?;
            script.write_all(&bytes).ok()?;
            script.write_all(b"\n").ok()?;
            remaining -= len;
            count += 1;
        }
        if count < MIN_NAMES {
            return None;
        }
        script.write_all(b"done\n").ok()?;
        script.flush().ok()?;
    }
    std::io::Seek::rewind(&mut stream).ok()?;
    import(stage, stream)
}

/// Fast-import can write crash reports beside its repository's config. Give it
/// a bare repository in scratch, with only the real repository's object format.
fn import(stage: &Stage<'_>, stream: File) -> Option<PathBuf> {
    let output = stage.git(&["rev-parse", "--show-object-format"], Stdio::null()).ok()?;
    output.status.success().then_some(())?;
    let format = match output.stdout.as_slice() {
        b"sha1\n" => "--object-format=sha1",
        b"sha256\n" => "--object-format=sha256",
        _ => return None,
    };
    let git = || {
        let mut command = Command::new("git");
        command.current_dir(stage.scratch.path());
        for key in ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE",
            "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_QUARANTINE_PATH",
            "GIT_CONFIG", "GIT_CONFIG_COUNT", "GIT_CONFIG_PARAMETERS"] {
            command.env_remove(key);
        }
        command.env("GIT_CONFIG_GLOBAL", "/dev/null").env("GIT_CONFIG_NOSYSTEM", "1");
        command
    };
    if !git().args(["init", "--quiet", "--bare", "--template=", format]).output().ok()?.status.success() {
        return None;
    }
    let output = git().args(["--git-dir=.", "-c", "fastimport.unpackLimit=0", "fast-import", "--quiet", "--done"])
        .stdin(stream).output().ok()?;
    output.status.success().then_some(())?;
    let mut indexes = fs::read_dir(stage.objects.join("pack")).ok()?
        .filter_map(Result::ok).map(|entry| entry.path())
        .filter(|path| path.extension() == Some(OsStr::new("idx")));
    let index = indexes.next()?;
    indexes.next().is_none().then_some(index)
}

/// A speculative blob must never satisfy an object the starting index already
/// references. It could hide a missing object, including an attribute blob.
fn index_objects(stage: &Stage<'_>) -> Option<Vec<Vec<u8>>> {
    object_listing(&stage.git(&["ls-files", "-z", "--stage"], Stdio::null()).ok()?, 0)
}

/// The object name is the second field of both git's stage and pack listings.
fn object_listing(output: &std::process::Output, separator: u8) -> Option<Vec<Vec<u8>>> {
    output.status.success().then_some(())?;
    output.stdout.split(|byte| *byte == separator).filter(|row| !row.is_empty())
        .map(|row| row.split(|byte| *byte == b' ').nth(1).map(<[u8]>::to_vec)).collect()
}

/// Refuse symlinks at every component and avoid waiting on a replaced FIFO.
fn inside(root: &File, path: &Path) -> Option<File> {
    let mut directory = None;
    let mut parts = path.components().peekable();
    while let Some(Component::Normal(name)) = parts.next() {
        let parent = directory.as_ref().unwrap_or(root);
        let flags = OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK;
        if parts.peek().is_none() {
            return openat(parent, name, flags, Mode::empty()).ok().map(File::from);
        }
        directory = Some(File::from(openat(parent, name, flags | OFlags::DIRECTORY, Mode::empty()).ok()?));
    }
    None
}

/// External commands could observe the speculative objects. Ask with the
/// ordinary private index, after removals, and repeat once the pack is complete.
fn policy(stage: &Stage<'_>, names: &[&str]) -> Option<(String, Vec<[String; 1]>)> {
    // An alternate attribute tree or replacement can read a blob outside the index.
    if std::env::var_os("GIT_ATTR_SOURCE").is_some() || crate::git_inputs::replaced(stage.root)? {
        return None;
    }
    let config = stage.command(&[
        "config", "--includes", "--null", "--get-regexp",
        r"^(attr\.tree|filter\..*\.(clean|process)|hook\..*\.event|core\.fsmonitor|extensions\.partialclone|remote\..*\.promisor)$",
    ]).env_remove("GIT_CONFIG").stdin(Stdio::null()).output().ok()?;
    if !matches!(config.status.code(), Some(0 | 1)) || !config.stderr.is_empty() {
        return None;
    }
    let config = String::from_utf8(config.stdout).ok()?;
    let mut drivers = Vec::new();
    for (key, value) in crate::git_inputs::config_entries(&config) {
        if let Some(driver) = crate::git_inputs::filter_driver(key) {
            drivers.push(driver);
        } else if !(key.starts_with("hook.") && value.is_some_and(|event| event != "post-index-change")) {
            return None;
        }
    }

    let hook = stage.git(&["rev-parse", "--path-format=absolute", "--git-path", "hooks/post-index-change"], Stdio::null()).ok()?;
    let path = hook.stdout.strip_suffix(b"\n")?;
    if !hook.status.success() || !hook.stderr.is_empty() || !Path::new(OsStr::from_bytes(path)).is_absolute()
        || !fs::symlink_metadata(OsStr::from_bytes(path)).is_err_and(|error| error.kind() == std::io::ErrorKind::NotFound)
    {
        return None;
    }
    let attrs = if drivers.is_empty() {
        Vec::new()
    } else {
        let (values, diagnostics) = crate::git::check_attr_in(&mut stage.command(&[]), names, ["filter"])?;
        if !diagnostics.is_empty() {
            return None;
        }
        let mut attrs = Vec::with_capacity(values.len());
        for [value] in values {
            let driver = String::from_utf8(value).ok()?;
            if drivers.contains(&driver.as_str()) {
                return None;
            }
            attrs.push([driver]);
        }
        attrs
    };
    Some((config, attrs))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_fixture::{git, temporary_repository, write};

    #[test]
    fn fast_import_failure_writes_its_crash_report_only_in_scratch() {
        let repository = temporary_repository("select-packed-crash", &[("base.ts", b"export {};\n")]);
        let root = repository.path();
        let stage = Stage::copy(root, &root.join(".git/index"), root.join(".git/objects").into_os_string()).unwrap();
        let mut stream = tempfile::tempfile_in(stage.scratch.path()).unwrap();
        stream.write_all(b"invalid fast-import command\n").unwrap();
        std::io::Seek::rewind(&mut stream).unwrap();
        assert!(import(&stage, stream).is_none());
        let crash_report = |path: &Path| fs::read_dir(path).unwrap().any(|entry| {
            entry.unwrap().file_name().to_string_lossy().starts_with("fast_import_crash_")
        });
        assert!(crash_report(stage.scratch.path()));
        assert!(!crash_report(&root.join(".git")));
    }

    #[test]
    fn new_edits_and_policy_after_preparation_are_visible() {
        let repository = temporary_repository("select-packed-late", &[(".gitattributes", b"*.ts filter=late\n")]);
        let root = repository.path();
        let objects = root.join(".git/objects").into_os_string();
        let ordinary = Stage::copy(root, &root.join(".git/index"), objects).unwrap();
        let files: Vec<_> = (0..MIN_NAMES).map(|id| format!("edit-{id:03}.ts")).collect();
        let names: Vec<_> = files.iter().map(String::as_str).collect();
        for name in &names {
            write(root, name, name.as_bytes());
        }
        let input = ordinary.names(&names).unwrap();
        let declined = take_after_preparation(&ordinary, &names, &input, |stage, names| {
            let index = seed(stage, names)?;
            git(root, &["config", "filter.late.clean", "echo observed > filter-ran; cat"]);
            Some(index)
        });
        assert!(declined.is_none());
        assert!(!root.join("filter-ran").exists());
        git(root, &["config", "--unset", "filter.late.clean"]);

        let declined = take_after_preparation(&ordinary, &names, &input, |stage, names| {
            let index = seed(stage, names)?;
            write(root, names[0], b"edit after fast-import\n");
            Some(index)
        });
        assert!(declined.is_none());
        let ordinary = Worktree::staged(root, &root.join(".git/index"), None, None).unwrap();
        assert!(ordinary.diff("HEAD", None).unwrap().contains("+edit after fast-import"));
    }
}
