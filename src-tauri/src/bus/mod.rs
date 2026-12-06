//! Every action is a command with an id. Menus, global shortcuts, the palette and automation run commands
//! by id, so callers never import the features; each feature registers its commands here.
//!
//! The bus is Burrow's, generic over its host (the app, or a test double). Daybook adds two facts per
//! command (`Flags`): whether it needs a vault, which the bus's guard checks before every run, and
//! whether it only navigates, which decides what a link may run.

pub mod app;
mod commands;

pub use app::{Commands, spawn};
pub use burrow_core::bus::{ArgChoice, CommandStatus, FromWords, Guard};
pub use commands::{register, register_aliases};

use std::ops::{Deref, DerefMut};

use crate::error::AppError;

/// A command of Daybook's bus: `Command::new(id, title)`, its flags, then its work.
pub type Command<H> = burrow_core::bus::Command<H, AppError>;
/// Commands that share a prefix and take the rest of the id as their argument.
pub type Family<H> = burrow_core::bus::Family<H, AppError>;
/// What help, menus and the palette know about a command.
pub type Info<H> = burrow_core::bus::Info<H, &'static str>;

/// What the bus needs from the app around it.
pub trait Host: Clone + Send + Sync + 'static {
    fn has_vault(&self) -> bool;
    /// What a command that needs a vault does without one: open Settings to choose it.
    fn choose_vault(&self);
    /// A command run from a menu or a shortcut failed; nobody else can show it.
    fn report_failure(&self, id: &str, error: &AppError);
}

/// Daybook's facts about a command, attached with `.with(Flags::…)` before `run` or `family`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Flags {
    /// Without a vault the command opens Settings instead.
    pub needs_vault: bool,
    /// Only shows a window, a page or a form, and writes nothing: a `daybook://` link may run it.
    pub navigates: bool,
}

impl Flags {
    pub const NAVIGATES: Self = Self {
        needs_vault: false,
        navigates: true,
    };
    pub const NEEDS_VAULT: Self = Self {
        needs_vault: true,
        navigates: false,
    };

    /// These flags, and the command needs a vault too.
    pub const fn needs_vault(self) -> Self {
        Self {
            needs_vault: true,
            ..self
        }
    }

    pub fn of<H>(info: &Info<H>) -> Self {
        info.meta::<Self>().copied().unwrap_or_default()
    }
}

/// Burrow's bus with Daybook's report (the host tells the owner) and vault guard.
pub struct CommandBus<H>(burrow_core::bus::CommandBus<H, AppError>);

impl<H: Host> Default for CommandBus<H> {
    fn default() -> Self {
        let mut bus = burrow_core::bus::CommandBus::new(|host: &H, id: &str, error: &AppError| {
            host.report_failure(id, error);
        });
        bus.guard(|host: &H, _id: &str, info: &Info<H>| {
            if Flags::of(info).needs_vault && !host.has_vault() {
                host.choose_vault();
                return Ok(Guard::Handled);
            }
            Ok(Guard::Run)
        });
        Self(bus)
    }
}

impl<H: Host> CommandBus<H> {
    /// The command `id` runs, without a family's argument, which can be the owner's text (a topic, a
    /// title); for log lines.
    pub fn command_name<'a>(&self, id: &'a str) -> &'a str {
        let known = self
            .infos()
            .map(|(known, _)| known)
            .filter(|known| *known == id || (self.family(known).is_some() && id.starts_with(known)))
            .max_by_key(|known| known.len());
        known.map_or("An unknown command", |known| &id[..known.len()])
    }
}

impl<H> Deref for CommandBus<H> {
    type Target = burrow_core::bus::CommandBus<H, AppError>;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl<H> DerefMut for CommandBus<H> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.0
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use super::*;
    use crate::error::ErrorKind;
    use burrow_core::bus::BusError;

    #[derive(Clone)]
    struct TestHost {
        vault: bool,
        runs: Arc<AtomicUsize>,
        vault_prompts: Arc<AtomicUsize>,
        failures: Arc<Mutex<Vec<(String, ErrorKind)>>>,
    }

    impl TestHost {
        fn new(vault: bool) -> Self {
            Self {
                vault,
                runs: Arc::default(),
                vault_prompts: Arc::default(),
                failures: Arc::default(),
            }
        }

        fn runs(&self) -> usize {
            self.runs.load(Ordering::SeqCst)
        }

        fn vault_prompts(&self) -> usize {
            self.vault_prompts.load(Ordering::SeqCst)
        }
    }

    impl Host for TestHost {
        fn has_vault(&self) -> bool {
            self.vault
        }

        fn choose_vault(&self) {
            self.vault_prompts.fetch_add(1, Ordering::SeqCst);
        }

        fn report_failure(&self, id: &str, error: &AppError) {
            self.failures
                .lock()
                .unwrap()
                .push((id.to_string(), error.kind()));
        }
    }

    fn counting(id: &'static str, flags: Option<Flags>) -> Command<TestHost> {
        let spec = Command::new(id, "Title");
        let spec = match flags {
            Some(flags) => spec.with(flags),
            None => spec,
        };
        spec.run(|host: TestHost| async move {
            host.runs.fetch_add(1, Ordering::SeqCst);
            Ok(())
        })
    }

    fn bus_with(command: Command<TestHost>) -> CommandBus<TestHost> {
        let mut bus = CommandBus::default();
        bus.add(command);
        bus
    }

    #[tokio::test]
    async fn a_command_that_needs_a_vault_does_not_run_without_one_and_asks_to_choose_it() {
        let bus = bus_with(counting("daily:open", Some(Flags::NEEDS_VAULT)));
        let host = TestHost::new(false);

        let result = bus.run_or_err(host.clone(), "daily:open").await;

        assert!(result.is_ok());
        assert_eq!(host.runs(), 0);
        assert_eq!(host.vault_prompts(), 1);
    }

    #[tokio::test]
    async fn a_command_that_needs_a_vault_runs_with_one() {
        let bus = bus_with(counting("daily:open", Some(Flags::NEEDS_VAULT)));
        let host = TestHost::new(true);

        bus.run_or_err(host.clone(), "daily:open").await.unwrap();

        assert_eq!(host.runs(), 1);
        assert_eq!(host.vault_prompts(), 0);
    }

    #[tokio::test]
    async fn a_command_without_the_flag_runs_without_a_vault() {
        let bus = bus_with(counting("hub:open", None));
        let host = TestHost::new(false);

        bus.run_or_err(host.clone(), "hub:open").await.unwrap();

        assert_eq!(host.runs(), 1);
        assert_eq!(host.vault_prompts(), 0);
    }

    #[test]
    fn a_command_without_flags_neither_navigates_nor_needs_a_vault() {
        let bus = bus_with(counting("hub:open", None));

        assert_eq!(Flags::of(bus.info("hub:open").unwrap()), Flags::default());
    }

    #[test]
    fn a_command_gives_back_the_flags_it_was_registered_with() {
        let bus = bus_with(counting(
            "search:open",
            Some(Flags::NAVIGATES.needs_vault()),
        ));

        assert_eq!(
            Flags::of(bus.info("search:open").unwrap()),
            Flags {
                needs_vault: true,
                navigates: true
            }
        );
    }

    #[tokio::test]
    async fn a_failed_run_reaches_the_hosts_failure_report() {
        let bus = bus_with(
            Command::new("notes:fail", "Fail")
                .run(|_: TestHost| async { Err(AppError::NotFound("gone".into())) }),
        );
        let host = TestHost::new(true);

        bus.run(host.clone(), "notes:fail").await;

        assert_eq!(
            *host.failures.lock().unwrap(),
            [(
                "notes:fail".to_string(),
                AppError::NotFound(String::new()).kind()
            )]
        );
    }

    fn named_bus() -> CommandBus<TestHost> {
        let mut bus = bus_with(counting("hub:open", None));
        bus.add_family(
            Command::new("mode:", "Switch")
                .family("<context>")
                .run(|_: TestHost, _| async { Ok(()) }),
        );
        bus
    }

    #[test]
    fn a_family_member_is_named_by_its_prefix_not_its_argument() {
        assert_eq!(named_bus().command_name("mode:Deep work"), "mode:");
    }

    #[test]
    fn a_plain_command_is_named_by_its_exact_id() {
        assert_eq!(named_bus().command_name("hub:open"), "hub:open");
    }

    #[test]
    fn an_unknown_id_gets_the_fallback_name() {
        let bus = named_bus();

        for id in ["nope:nothing", "hub:openx", ""] {
            assert_eq!(bus.command_name(id), "An unknown command", "{id}");
        }
    }

    #[test]
    fn the_buss_refusals_become_app_errors_that_keep_their_text() {
        let unknown = AppError::from(BusError::Unknown("a:b".into()));
        let disabled = AppError::from(BusError::Disabled("a:b".into()));

        assert_eq!(unknown.kind(), AppError::NotFound(String::new()).kind());
        assert_eq!(
            unknown.to_string(),
            BusError::Unknown("a:b".into()).to_string()
        );
        assert_eq!(
            disabled.kind(),
            AppError::InvalidInput(String::new()).kind()
        );
        assert_eq!(
            disabled.to_string(),
            BusError::Disabled("a:b".into()).to_string()
        );
    }
}
