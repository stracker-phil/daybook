//! Lock access that survives poisoning (Burrow's `lock`; panics unwind, ADR 0005), and the guard that
//! clears a busy flag.

use std::sync::atomic::{AtomicBool, Ordering};

pub use burrow_core::lock::*;

/// Clears a busy flag when dropped, so a task that panics or stops halfway never leaves it set.
pub struct ClearOnDrop<'a>(pub &'a AtomicBool);

impl Drop for ClearOnDrop<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_busy_flag_is_cleared_when_its_task_panics() {
        let busy = AtomicBool::new(true);

        let result = std::panic::catch_unwind(|| {
            let _busy = ClearOnDrop(&busy);
            panic!("stopped halfway");
        });

        assert!(result.is_err());
        assert!(!busy.load(Ordering::SeqCst));
    }
}
