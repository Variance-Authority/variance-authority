// compass: variance-authority.reach.source-index

use std::path::Path;
use std::process::Command;

use super::finished;

/// The values Git gives each attribute for each file, without fetching objects.
pub(crate) fn check_attr<const N: usize>(root: &Path, files: &[&str], attributes: [&str; N]) -> Option<Vec<[String; N]>> {
    let (values, _) = check_attr_in(&mut Command::new("git").current_dir(root), files, attributes)?;
    Some(values.into_iter().map(|row| row.map(|bytes| String::from_utf8_lossy(&bytes).into_owned())).collect())
}

/// Read Git's raw attribute values and any diagnostics against the caller's index.
pub(crate) fn check_attr_in<const N: usize>(
    command: &mut Command, files: &[&str], attributes: [&str; N],
) -> Option<(Vec<[Vec<u8>; N]>, Vec<u8>)> {
    command.args(["check-attr", "-z", "--stdin"]).args(attributes).env("GIT_NO_LAZY_FETCH", "1");
    let asked = files.iter().flat_map(|file| file.bytes().chain([0])).collect();
    let output = finished(command, Some(asked)).ok()?;
    output.status.success().then_some(())?;
    let mut fields = output.stdout.split(|byte| *byte == 0);
    let mut answered = Vec::with_capacity(files.len());
    for file in files {
        let mut values = std::array::from_fn(|_| Vec::new());
        for (attribute, value) in attributes.iter().zip(&mut values) {
            if fields.next()? != file.as_bytes() || fields.next()? != attribute.as_bytes() {
                return None;
            }
            *value = fields.next()?.to_vec();
        }
        answered.push(values);
    }
    (fields.next()? == b"" && fields.next().is_none()).then_some((answered, output.stderr))
}
