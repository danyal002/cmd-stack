//! Running scripts from a temporary file
//!
//! Typing a script into a terminal would run each line separately in the user's shell, so that
//! errors do not stop it and `exit` closes the shell. Instead, the script is written to a file
//! along with a launcher, which runs the script and then deletes both of them.

use std::{
    fs, io,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::Duration,
};
use tempfile::TempDir;

const DIR_PREFIX: &str = "cmdstack-script-";
// These start with a dot so that they are never the same as the name of the script
const SCRIPT_DIR: &str = ".script";
pub(crate) const PID_FILE: &str = ".pid";

const LEFTOVER_AGE: Duration = Duration::from_secs(24 * 60 * 60);

/// Writes a script to a private temporary directory, and returns the path of the launcher to run.
///
/// The name is used for the file, so that the user can recognize it in the terminal.
pub fn prepare_script(script: &str, name: Option<&str>) -> io::Result<PathBuf> {
    let dir = create_dir()?;
    let file_name = file_name(name.unwrap_or_default());
    let script = normalize(script);

    let script_dir = dir.path().join(SCRIPT_DIR);
    fs::create_dir(&script_dir)?;
    let script_path = script_dir.join(&file_name);
    write_executable(&script_path, &script)?;

    let launcher_path = dir.path().join(&file_name);
    let interpreter = if script.starts_with("#!") {
        ""
    } else {
        "bash "
    };
    write_executable(
        &launcher_path,
        &format!(
            r#"#!/bin/sh
# Runs a script from CmdStack, then deletes it
trap 'rm -rf {dir}' EXIT
# The script also receives these. Wait for it to stop, instead of exiting before cleaning up
trap : INT QUIT
trap 'exit 129' HUP
trap 'exit 143' TERM
echo $$ > {pid}
{interpreter}{script}
exit $?
"#,
            // The path is within single quotes in the trap
            dir = quote(dir.path()).replace('\'', r"'\''"),
            pid = quote(&dir.path().join(PID_FILE)),
            script = quote(&script_path),
        ),
    )?;

    // From now on, the launcher is responsible for deleting the directory
    let _ = dir.keep();
    Ok(launcher_path)
}

/// Writes a script to a private temporary directory, and returns the path to use with `source`.
///
/// The script runs in the user's own shell, so that it can change the directory and variables.
pub fn prepare_sourced_script(script: &str, name: Option<&str>) -> io::Result<PathBuf> {
    let dir = create_dir()?;
    let path = dir.path().join(file_name(name.unwrap_or_default()));

    // The script deletes itself first, since nothing runs after it if it exits or is interrupted.
    // The shell can still read the file, as it is already open. This is on the first line to keep
    // the line numbers in errors correct.
    let script = normalize(script);
    let separator = if script.starts_with('#') { " " } else { "; " };
    let delete = format!("command rm -rf {}", quote(dir.path()));
    write_executable(&path, &format!("{delete}{separator}{script}"))?;

    let _ = dir.keep();
    Ok(path)
}

pub(crate) fn create_dir() -> io::Result<TempDir> {
    remove_leftovers(&std::env::temp_dir(), LEFTOVER_AGE);

    // The script may contain sensitive values, so only the current user can access the directory
    tempfile::Builder::new()
        .prefix(DIR_PREFIX)
        .permissions(fs::Permissions::from_mode(0o700))
        .tempdir()
}

/// The interpreter line is only valid at the start of the file, and without a carriage return
fn normalize(script: &str) -> String {
    script.trim().replace("\r\n", "\n") + "\n"
}

/// The suggested name of the file when saving a script. ex. `deploy-service.sh`
pub fn export_file_name(script: &str, name: Option<&str>) -> String {
    let extension = extension(script);
    let name = name.unwrap_or_default();
    // The name may already be the name of a file
    file_name(name.strip_suffix(extension).unwrap_or(name)) + extension
}

fn extension(script: &str) -> &'static str {
    let first_line = script.trim_start().lines().next().unwrap_or_default();
    let Some(interpreter) = first_line.strip_prefix("#!") else {
        return ".sh";
    };
    // ex. "/bin/bash -e" or "/usr/bin/env python3"
    interpreter
        .split_whitespace()
        .map(|word| word.rsplit('/').next().unwrap_or(word))
        .find_map(|program| match program {
            "sh" | "bash" | "dash" | "ksh" => Some(".sh"),
            "zsh" => Some(".zsh"),
            "node" => Some(".js"),
            "ruby" => Some(".rb"),
            "perl" => Some(".pl"),
            _ if program.starts_with("python") => Some(".py"),
            _ => None,
        })
        .unwrap_or_default()
}

/// Saves a script as a file which can be run directly
pub fn export_script(path: &Path, script: &str) -> io::Result<()> {
    let mut script = normalize(script);
    if !script.starts_with("#!") {
        // Otherwise, the user's shell would choose what to run it with
        script.insert_str(0, "#!/usr/bin/env bash\n");
    }
    fs::write(path, script)?;

    // Whoever can read the file can also run it
    let mode = fs::metadata(path)?.permissions().mode();
    fs::set_permissions(path, fs::Permissions::from_mode(mode | (mode & 0o444) >> 2))
}

/// Deletes a script which was prepared, but could not be run
pub fn discard_script(path: &Path) {
    if let Some(dir) = path.parent() {
        let _ = fs::remove_dir_all(dir);
    }
}

/// Quotes a path so that it can be used in a shell command
pub fn quote(path: &Path) -> String {
    format!("'{}'", path.to_string_lossy().replace('\'', r"'\''"))
}

fn write_executable(path: &Path, contents: &str) -> io::Result<()> {
    fs::write(path, contents)?;
    fs::set_permissions(path, fs::Permissions::from_mode(0o700))
}

/// ex. "Deploy service!" becomes "deploy-service"
fn file_name(name: &str) -> String {
    let words: Vec<_> = name
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect();
    let mut file_name = words.join("-").to_lowercase();
    file_name.truncate(40);

    if file_name.is_empty() {
        "script".to_string()
    } else {
        file_name
    }
}

/// Deletes old scripts which the launcher could not delete, ex. because the computer crashed
fn remove_leftovers(temp_dir: &Path, min_age: Duration) {
    let Ok(entries) = fs::read_dir(temp_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let is_script = entry.file_name().to_string_lossy().starts_with(DIR_PREFIX);
        let is_old = entry
            .metadata()
            .and_then(|m| m.modified())
            .is_ok_and(|modified| modified.elapsed().is_ok_and(|age| age >= min_age));

        if is_script && is_old && !is_running(&entry.path()) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

fn is_running(script_dir: &Path) -> bool {
    let Ok(pid) = fs::read_to_string(script_dir.join(PID_FILE)) else {
        return false;
    };
    Command::new("kill")
        .args(["-0", pid.trim()])
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        os::unix::process::CommandExt,
        process::{Child, Output},
        sync::{Mutex, MutexGuard},
        thread::sleep,
        time::Instant,
    };

    /// Linux cannot execute a file while it is open for writing, which includes being inherited by
    /// a process that is started at the same time by another test
    fn lock() -> MutexGuard<'static, ()> {
        static LOCK: Mutex<()> = Mutex::new(());
        LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn dir_of(launcher: &Path) -> &Path {
        launcher.parent().unwrap()
    }

    fn run(script: &str) -> Output {
        let launcher = prepare_script(script, Some("Test script")).unwrap();
        let output = Command::new(&launcher).output().unwrap();
        assert!(!dir_of(&launcher).exists(), "{script}");
        output
    }

    fn wait_until(condition: impl Fn() -> bool) {
        let start = Instant::now();
        while !condition() {
            assert!(start.elapsed() < Duration::from_secs(10), "timed out");
            sleep(Duration::from_millis(10));
        }
    }

    /// Starts a script in its own process group, like a terminal does, and waits for it to run
    fn start(script: &str) -> (PathBuf, Child) {
        let launcher = prepare_script(&format!("touch \"$0.started\"\n{script}"), None).unwrap();
        let child = Command::new(&launcher).process_group(0).spawn().unwrap();
        let started = dir_of(&launcher).join(SCRIPT_DIR).join("script.started");
        wait_until(|| started.exists());
        (launcher, child)
    }

    fn signal_group(child: &Child, signal: &str) {
        let group = format!("-{}", child.id());
        let status = Command::new("kill")
            .args(["-s", signal, "--", &group])
            .status();
        assert!(status.unwrap().success());
    }

    #[test]
    fn test_script_runs_as_a_unit() {
        let _lock = lock();
        let output = run("set -e\necho \"it's one\"\nfalse\necho two");
        assert_eq!(output.stdout, b"it's one\n");
        assert_eq!(output.status.code(), Some(1));

        assert_eq!(run("echo a\nexit 7\necho b").status.code(), Some(7));
        assert_eq!(run("echo a\necho b").status.code(), Some(0));
    }

    #[test]
    fn test_interpreter() {
        let _lock = lock();
        let bash = run("words=(a b)\n[[ -n $BASH_VERSION ]] && echo ${words[1]}");
        assert_eq!(bash.stdout, b"b\n");

        // Leading blank lines and Windows line endings would otherwise break the first line
        let python = "\n#!/usr/bin/env python3\r\nimport sys\r\nprint(1 + 1)\r\nsys.exit(3)";
        let output = run(python);
        assert_eq!(output.stdout, b"2\n");
        assert_eq!(output.status.code(), Some(3));
    }

    #[test]
    fn test_sourced_script() {
        let _lock = lock();
        let source = |script: &str, after: &str| {
            let path = prepare_sourced_script(script, Some("it's")).unwrap();
            // An alias must not prevent the script from being deleted
            let command = format!(
                "shopt -s expand_aliases\nalias rm=false\nsource {}\n{after}",
                quote(&path)
            );
            let output = Command::new("bash").args(["-c", &command]).output();
            assert!(!dir_of(&path).exists(), "{script}");
            output.unwrap()
        };

        // Changes to the shell are kept
        let output = source("#!/bin/bash\ncd /usr\nexport A='b c'", "echo \"$PWD $A\"");
        assert_eq!(output.stdout, b"/usr b c\n");
        let output = source("A=1; B=2\nC=3", "echo $A$B$C");
        assert_eq!(output.stdout, b"123\n");

        // Line numbers are not affected
        let output = source("echo $LINENO\necho $LINENO", "");
        assert_eq!(output.stdout, b"1\n2\n");

        let output = source("echo a\nexit 3", "echo not reached");
        assert_eq!(output.stdout, b"a\n");
        assert_eq!(output.status.code(), Some(3));
    }

    #[test]
    fn test_deleted_when_interrupted() {
        let _lock = lock();
        // INT is sent by Ctrl+C, and HUP is sent when the terminal is closed
        for signal in ["INT", "HUP", "TERM"] {
            let (launcher, mut child) = start("sleep 30\necho not reached");
            signal_group(&child, signal);
            assert!(!child.wait().unwrap().success());
            assert!(!dir_of(&launcher).exists(), "{signal}");
        }
    }

    #[test]
    fn test_script_can_handle_interrupts() {
        let _lock = lock();
        let (launcher, mut child) = start("trap 'exit 5' INT\nwhile true; do sleep 0.1; done");
        signal_group(&child, "INT");
        assert_eq!(child.wait().unwrap().code(), Some(5));
        assert!(!dir_of(&launcher).exists());
    }

    #[test]
    fn test_files_are_private() {
        let launcher = prepare_script("a\nb", Some("Deploy")).unwrap();
        assert!(launcher.ends_with("deploy"));
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(dir_of(&launcher)), 0o700);
        assert_eq!(mode(&launcher), 0o700);

        discard_script(&launcher);
        assert!(!dir_of(&launcher).exists());
    }

    #[test]
    fn test_remove_leftovers() {
        let _lock = lock();
        let temp_dir = tempfile::tempdir().unwrap();
        let create = |name: &str, pid: Option<u32>| {
            let path = temp_dir.path().join(name);
            fs::create_dir(&path).unwrap();
            if let Some(pid) = pid {
                fs::write(path.join(PID_FILE), pid.to_string()).unwrap();
            }
            path
        };
        let mut finished = Command::new("true").spawn().unwrap();
        finished.wait().unwrap();

        let never_run = create("cmdstack-script-a", None);
        let crashed = create("cmdstack-script-b", Some(finished.id()));
        let running = create("cmdstack-script-c", Some(std::process::id()));
        let unrelated = create("other", None);

        remove_leftovers(temp_dir.path(), LEFTOVER_AGE);
        assert!(never_run.exists() && crashed.exists());

        remove_leftovers(temp_dir.path(), Duration::ZERO);
        assert!(!never_run.exists() && !crashed.exists());
        assert!(running.exists() && unrelated.exists());
    }

    #[test]
    fn test_file_name() {
        for (name, expected) in [
            ("", "script"),
            ("  é ", "script"),
            ("Deploy service!", "deploy-service"),
            ("../../etc/passwd", "etc-passwd"),
            ("'; rm -rf ~", "rm-rf"),
        ] {
            assert_eq!(file_name(name), expected);
        }
        assert_eq!(file_name(&"a".repeat(100)).len(), 40);
    }

    #[test]
    fn test_quote() {
        assert_eq!(quote(Path::new("/a b/it's")), r"'/a b/it'\''s'");
    }

    #[test]
    fn test_export_file_name() {
        for (script, name, expected) in [
            ("ls\npwd", Some("Deploy service!"), "deploy-service.sh"),
            ("ls\npwd", None, "script.sh"),
            ("#!/bin/bash -e\nls", Some("deploy.sh"), "deploy.sh"),
            ("#!/usr/bin/env python3\n1", Some("Report"), "report.py"),
            ("#!/usr/bin/env -S python3.12 -u\n1", None, "script.py"),
            ("#!/bin/zsh\nls", None, "script.zsh"),
            ("#!/usr/bin/env unknown\nls", Some("a"), "a"),
            ("ls", Some("../../etc/passwd"), "etc-passwd.sh"),
        ] {
            assert_eq!(export_file_name(script, name), expected);
        }
    }

    #[test]
    fn test_exported_script_can_be_run() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("my script.sh");
        // Arrays are not supported by every shell
        export_script(&path, "a=(1 2)\r\necho \"${a[1]} $1\"").unwrap();
        let output = Command::new(&path).arg("x").output().unwrap();
        assert_eq!(String::from_utf8_lossy(&output.stdout), "2 x\n");

        // Replaces the whole file, and does not change who can read it
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        export_script(&path, "#!/bin/sh\necho hi").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "#!/bin/sh\necho hi\n");
        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
    }
}
