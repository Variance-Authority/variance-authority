use std::ffi::OsString;
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::{self, Command};

fn main() {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    // Before anything is answered or handed on: this process is the index
    // worker too, and Node, once handed the command, starts its own.
    let command = std::iter::once("variance".into()).chain(args.iter().map(|arg| arg.to_string_lossy())).collect::<Vec<_>>().join(" ");
    if let Err(refused) = sense_native::memory_ceiling::guard(&command) {
        eprintln!("variance: {refused}");
        process::exit(2);
    }
    if let Some((status, error)) = sense_native::cli::index_answer(
        &args,
        |note| {
            let _ = io::stderr().lock().write_all(note.as_bytes());
        },
        |report| {
            write_answer(io::stdout().lock(), report);
        },
    ) {
        if !error.is_empty() {
            write_answer(io::stderr().lock(), &format!("{error}{}", skill_line()));
        }
        process::exit(status);
    }
    let mut caught_up = None;
    answer_native(&args, &mut caught_up, true);
    if let Err(error) = forward(&args, caught_up) {
        if error.kind() == io::ErrorKind::NotFound && args.first().is_some_and(|command| command == "select") {
            answer_native(&args, &mut caught_up, false);
        }
        eprintln!("variance: {error}");
        process::exit(127);
    }
}

fn answer_native(args: &[OsString], caught_up: &mut Option<bool>, optional_node: bool) {
    if let Some((status, mut text)) = sense_native::cli::answer(args, |note| {
        let _ = io::stderr().lock().write_all(note.as_bytes());
    }, caught_up, optional_node) {
        if status != 0 {
            text.push_str(&skill_line());
        }
        if status == 0 {
            write_answer(io::stdout().lock(), &text);
        } else {
            write_answer(io::stderr().lock(), &text);
        }
        process::exit(status);
    }
}

fn write_answer(mut output: impl Write, text: &str) {
    if let Err(error) = output.write_all(text.as_bytes()) {
        if error.kind() != io::ErrorKind::BrokenPipe {
            eprintln!("variance: {error}");
            process::exit(1);
        }
    }
}

fn skill_line() -> String {
    let skill = || -> Option<PathBuf> {
        let dist = cli_dist().ok()?;
        let package = dist.parent()?;
        let at = package.join("skills/variance-authority/SKILL.md");
        at.is_file().then_some(at)
    };
    let Some(skill) = skill() else { return String::new() };
    let cwd = std::env::current_dir().ok();
    let shown = cwd
        .as_ref()
        .and_then(|cwd| skill.strip_prefix(cwd).ok())
        .filter(|near| !near.as_os_str().is_empty())
        .unwrap_or(&skill);
    format!("\nSee the skill at {}\n", shown.display())
}

fn forward(args: &[OsString], caught_up: Option<bool>) -> io::Result<()> {
    let companion = cli_dist()?.join("bin.js");
    let mut node = Command::new("node");
    node.arg(companion).args(args);
    // `configless.ts` reads it instead of asking the daemon a second time.
    if let Some(caught_up) = caught_up {
        node.env("VARIANCE_DAEMON_CAUGHT_UP", if caught_up { "yes" } else { "no" });
    }
    hand_off(node).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => io::Error::new(error.kind(), "this command needs `node`, which was not found on PATH (or is not runnable); install Node or add it to PATH"),
        _ => error,
    })
}

fn cli_dist() -> io::Result<PathBuf> {
    let executable = std::env::current_exe()?.canonicalize()?;
    executable.parent().map(ToOwned::to_owned).ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
}

#[cfg(unix)]
fn hand_off(mut node: Command) -> io::Result<()> {
    use std::os::unix::process::CommandExt;
    Err(node.exec())
}

#[cfg(not(unix))]
fn hand_off(mut node: Command) -> io::Result<()> {
    let status = node.status()?;
    process::exit(status.code().unwrap_or(1));
}
