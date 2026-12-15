//! Lock access that survives poisoning and the guard that clears a busy flag (Burrow's `lock`; panics unwind,
//! ADR 0005).

pub use burrow_core::lock::*;
