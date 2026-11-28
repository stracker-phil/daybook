//! Bounded reads of vault files: a huge or special file (a FIFO, `/dev/zero` behind a link) never fills
//! the memory or blocks a read.

use std::fs::File;
use std::io::{self, Read};
use std::path::Path;

/// Larger notes are neither read nor edited.
pub const MAX_NOTE_BYTES: u64 = 2 * 1024 * 1024;

/// The text of the regular file at `path`, when it has at most `cap` bytes.
pub fn read_text(path: &Path, cap: u64) -> io::Result<String> {
    let file = File::open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "not a regular file",
        ));
    }
    if metadata.len() > cap {
        return Err(too_large(cap));
    }
    let mut text = String::new();
    file.take(cap + 1).read_to_string(&mut text)?;
    if text.len() as u64 > cap {
        return Err(too_large(cap));
    }
    Ok(text)
}

fn too_large(cap: u64) -> io::Error {
    io::Error::new(
        io::ErrorKind::FileTooLarge,
        format!("larger than {} KiB", cap / 1024),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_up_to_the_cap_is_read() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("2026-03-14.md");
        std::fs::write(&file, "- [ ] Water the plants\n").unwrap();

        assert_eq!(read_text(&file, 23).unwrap(), "- [ ] Water the plants\n");
    }

    #[test]
    fn a_file_over_the_cap_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("2026-03-14.md");
        std::fs::write(&file, "- [ ] Water the plants\n").unwrap();

        let error = read_text(&file, 22).unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::FileTooLarge);
    }

    #[test]
    fn a_link_to_something_that_is_not_a_file_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let link = dir.path().join("2026-03-14.md");
        std::os::unix::fs::symlink("/dev/zero", &link).unwrap();

        let error = read_text(&link, MAX_NOTE_BYTES).unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }
}
