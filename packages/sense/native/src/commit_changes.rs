//! The commits a revision range names, each with the paths it touched, as
//! `git log` prints them: `commit-changes.ts` says which ranges are asked and
//! why. This is the log's one parser. [`commits_touching`] turns the same read
//! round for a caller that holds files and wants each one's commits: every
//! path in the log is looked up once, however many files are asked.

// compass: variance-authority.reach

use std::collections::HashMap;

use napi_derive::napi;

use crate::git::plainly;

/// Around a commit's token. Lines part its fields: an author and a subject may
/// hold any other character, and neither holds a newline.
const FIELD: char = '\u{1}';

/// One commit, and the paths it touched, spelled from the root asked at.
#[napi(object)]
#[derive(Debug, PartialEq)]
pub struct CommitChange {
    pub commit: String,
    pub author: String,
    /// Its subject line, as `git log` prints `%s`.
    pub subject: String,
    /// Whether it has a parent. A root, or a shallow clone's oldest, diffs as the whole tree.
    pub compared: bool,
    pub files: Vec<String>,
}

/// A commit that changed a file asked about.
#[napi(object)]
#[derive(Clone, Debug, PartialEq)]
pub struct TouchingCommit {
    pub commit: String,
    pub subject: String,
}

/// A commit's token read whole, or `None` for a path: a path may hold the
/// character around the fields, and only a NUL ends one.
fn header(token: &str) -> Option<CommitChange> {
    let mut fields = token.strip_prefix(FIELD)?.strip_suffix(FIELD)?.splitn(4, '\n');
    let (commit, author, parents, subject) = (fields.next()?, fields.next()?, fields.next()?, fields.next()?);
    let named = |id: &str| (40..=64).contains(&id.len()) && id.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
    let read = named(commit) && parents.split_whitespace().all(named);
    read.then(|| CommitChange { commit: commit.to_owned(), author: author.to_owned(), subject: subject.to_owned(), compared: !parents.is_empty(), files: Vec::new() })
}

/// `-z` ends the format and each path with a NUL, and puts a newline before a commit's first path.
fn commits_in(log: &str) -> Vec<CommitChange> {
    let mut commits: Vec<CommitChange> = Vec::new();
    for token in log.split('\0').filter(|token| !token.is_empty()) {
        if let Some(commit) = header(token) {
            commits.push(commit);
        } else if let Some(CommitChange { files, .. }) = commits.last_mut() {
            let path = if files.is_empty() { token.strip_prefix('\n').unwrap_or(token) } else { token };
            files.push(path.to_owned());
        }
    }
    commits
}

/// The commits `revisions` name, each compared with its first parent, or git's reason.
fn commits(root: &str, revisions: &[&str], paths: &[&str]) -> Result<Vec<CommitChange>, String> {
    let format = format!("--format={FIELD}%H%n%an%n%P%n%s{FIELD}");
    let asked = ["--literal-pathspecs", "log", "-z", "--no-show-signature", "--diff-merges=first-parent", "--no-renames", "--name-only", "--relative", &format];
    let args: Vec<&str> = asked.iter().chain(revisions).chain(&["--"]).chain(paths).copied().collect();
    Ok(commits_in(&String::from_utf8_lossy(&plainly(root, &args, None)?)))
}

/// `files[at]`'s commits among `line`, in the line's order.
fn touching(line: &[CommitChange], files: &[String]) -> Vec<Vec<TouchingCommit>> {
    let mut asked: HashMap<&str, Vec<usize>> = HashMap::new();
    for (at, file) in files.iter().enumerate() {
        asked.entry(file).or_default().push(at);
    }
    let mut found = vec![Vec::new(); files.len()];
    for one in line {
        for file in &one.files {
            for at in asked.get(file.as_str()).into_iter().flatten() {
                found[*at].push(TouchingCommit { commit: one.commit.clone(), subject: one.subject.clone() });
            }
        }
    }
    found
}

/// The commits `revisions` name that touched `paths`, or any path when none is given.
/// bound: the commits in the range the caller names, each with the files it touched
#[napi(js_name = "commitChanges", catch_unwind)]
pub fn commit_changes_napi(root: String, revisions: Vec<String>, paths: Vec<String>) -> napi::Result<Vec<CommitChange>> {
    let revisions: Vec<&str> = revisions.iter().map(String::as_str).collect();
    let paths: Vec<&str> = paths.iter().map(String::as_str).collect();
    commits(&root, &revisions, &paths).map_err(napi::Error::from_reason)
}

/// The commits on `to`'s first-parent line that `from` does not hold and that
/// changed `files[at]`, newest first.
/// bound: one list per file asked, of the commits that changed it
#[napi(js_name = "commitsTouching", catch_unwind)]
pub fn commits_touching_napi(root: String, from: String, to: String, files: Vec<String>) -> napi::Result<Vec<Vec<TouchingCommit>>> {
    let line = commits(&root, &["--first-parent", &format!("{from}..{to}")], &[]).map_err(napi::Error::from_reason)?;
    Ok(touching(&line, &files))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use crate::git_fixture::{commit, git, repository, write};

    fn changed(root: &std::path::Path, revisions: &[&str]) -> Vec<(String, bool, Vec<String>)> {
        commits(root.to_str().unwrap(), revisions, &[]).unwrap().into_iter().map(|one| (one.subject, one.compared, one.files)).collect()
    }

    #[test]
    fn an_author_is_read_whole_whatever_characters_the_name_holds() {
        let root = repository("commit-changes-author", &[("a.ts", b"a")]);
        write(&root, "b.ts", b"b");
        git(&root, &["add", "-A"]);
        git(&root, &["commit", "--quiet", "--author", "A\u{1}B <a@example.invalid>", "-m", "s\u{1}t"]);

        let read = commits(root.to_str().unwrap(), &["HEAD"], &[]).unwrap();
        assert_eq!((read.len(), read[0].author.as_str(), read[0].subject.as_str()), (2, "A\u{1}B", "s\u{1}t"));
        assert_eq!(read[0].files, ["b.ts"]);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_path_is_read_whole_whatever_characters_it_holds() {
        let odd = "\u{1}odd\u{1}\nname.ts";
        let root = repository("commit-changes-odd", &[("a.ts", b"a")]);
        write(&root, odd, b"odd");
        write(&root, "caf\u{e9}.ts", b"e");
        commit(&root);
        git(&root, &["commit", "--quiet", "--allow-empty", "--allow-empty-message", "-m", ""]);

        assert_eq!(
            changed(&root, &["HEAD"]),
            [(String::new(), true, vec![]), ("step".to_owned(), true, vec![odd.to_owned(), "caf\u{e9}.ts".to_owned()]), ("step".to_owned(), false, vec!["a.ts".to_owned()])]
        );
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_subject_holding_the_character_around_the_fields_is_read_whole() {
        let subject = "one\u{1}two";
        let root = repository("commit-changes-subject", &[("a.ts", b"a")]);
        git(&root, &["commit", "--quiet", "--allow-empty", "-m", subject]);
        assert_eq!(changed(&root, &["HEAD"])[0], (subject.to_owned(), true, vec![]));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_file_is_given_the_commits_of_the_first_parent_line_that_changed_it() {
        let root = repository("commit-changes-touching", &[("a.ts", b"a"), ("b.ts", b"b")]);
        let from = git(&root, &["rev-parse", "HEAD"]);
        git(&root, &["switch", "--quiet", "-c", "side"]);
        write(&root, "a.ts", b"a2");
        commit(&root);
        git(&root, &["switch", "--quiet", "main"]);
        write(&root, "b.ts", b"b2");
        commit(&root);
        let second = git(&root, &["rev-parse", "HEAD"]);
        git(&root, &["merge", "--quiet", "--no-ff", "-m", "merge side", "side"]);
        let merge = git(&root, &["rev-parse", "HEAD"]);

        let asked = ["b.ts", "absent.ts", "a.ts", "b.ts"].map(String::from).to_vec();
        let found = commits_touching_napi(root.to_string_lossy().into_owned(), from, "HEAD".to_owned(), asked).unwrap();

        let by_step = vec![TouchingCommit { commit: second, subject: "step".to_owned() }];
        assert_eq!(found, [by_step.clone(), vec![], vec![TouchingCommit { commit: merge, subject: "merge side".to_owned() }], by_step]);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_range_git_cannot_read_is_refused_with_its_reason() {
        let root = repository("commit-changes-refused", &[("a.ts", b"a")]);
        let refused = commits(root.to_str().unwrap(), &["nowhere..HEAD"], &[]).unwrap_err();
        assert!(refused.contains("nowhere..HEAD"), "{refused}");
        std::fs::remove_dir_all(&root).unwrap();
    }
}
