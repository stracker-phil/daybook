//! The debug build's demo seed (ADR 0033): generic settings on the scratch vault when the debug data folder
//! is empty, and `daybook dev seed --yes [--vault <dir>]` to start over, with a demo vault and a day under way
//! when a folder is given. Only compiled into debug builds.

mod day;
mod settings;

use std::path::{Path, PathBuf};

use chrono::NaiveDate;

use crate::store::json_file::JsonFile;

pub use settings::SANDBOX;

const SETTINGS: &str = "settings.json";
const USAGE: &str = "Usage: daybook dev seed --yes [--vault <dir>]";

/// Seeds `config_dir` when it has no settings yet, on the scratch vault.
pub fn seed_first_run(config_dir: &Path, home: &Path) {
    if config_dir.join(SETTINGS).exists() {
        return;
    }
    if let Err(e) = seed(config_dir, &Seed::Sandbox { home }, today()) {
        eprintln!("Couldn't seed the debug data: {e}");
    }
}

/// What the seed fills in besides the settings.
pub enum Seed<'a> {
    /// Only settings, on `~/Obsidian/Sandbox`.
    Sandbox { home: &'a Path },
    /// A demo vault written into `vault` and the state of a day under way.
    DemoDay { vault: &'a Path },
}

/// Replaces the data files in `config_dir` with the seed for `today`.
pub fn seed(config_dir: &Path, seed: &Seed, today: NaiveDate) -> std::io::Result<()> {
    std::fs::create_dir_all(config_dir)?;
    for entry in std::fs::read_dir(config_dir)? {
        let path = entry?.path();
        if path.extension().is_some_and(|ext| ext == "json") {
            std::fs::remove_file(path)?;
        }
    }
    let settings = match seed {
        Seed::Sandbox { home } => settings::settings(&home.join(SANDBOX), "Sandbox"),
        Seed::DemoDay { vault } => {
            day::write_vault(vault, today)?;
            for (name, value) in day::state(today) {
                save(&config_dir.join(name), &value)?;
            }
            settings::settings(vault, "Demo")
        }
    };
    save(&config_dir.join(SETTINGS), &settings)
}

fn save(path: &Path, value: &serde_json::Value) -> std::io::Result<()> {
    JsonFile::new(path)
        .save(value)
        .map_err(|e| std::io::Error::other(e.to_string()))
}

/// Runs `dev seed …` from the command line arguments after the program name; `None` for any other
/// command. The exit code says whether it worked.
pub fn run_cli(args: &[String], config_dir: &Path, home: &Path) -> Option<i32> {
    let ["dev", "seed", rest @ ..] = &args.iter().map(String::as_str).collect::<Vec<_>>()[..]
    else {
        return None;
    };
    let outcome = parse_seed(rest).and_then(|vault| {
        // Held while seeding, so an app starting meanwhile can't open the data half written.
        let _lock = crate::instance::lock_instance(config_dir)
            .map_err(|e| format!("Couldn't lock the debug data: {e}"))?
            .ok_or_else(|| "Quit the debug app first: scripts/stop-app.sh".to_string())?;
        let what = match &vault {
            Some(vault) => Seed::DemoDay { vault },
            None => Seed::Sandbox { home },
        };
        seed(config_dir, &what, today()).map_err(|e| format!("Couldn't seed the debug data: {e}"))
    });
    Some(match outcome {
        Ok(()) => {
            println!("Seeded {}", config_dir.display());
            0
        }
        Err(message) => {
            eprintln!("{message}");
            2
        }
    })
}

/// The demo vault folder, if any; `--yes` is required, since the seed replaces the debug data.
fn parse_seed(args: &[&str]) -> Result<Option<PathBuf>, String> {
    let mut yes = false;
    let mut vault = None;
    let mut args = args.iter();
    while let Some(arg) = args.next() {
        match *arg {
            "--yes" => yes = true,
            "--vault" => vault = Some(PathBuf::from(args.next().ok_or(USAGE)?)),
            _ => return Err(USAGE.to_string()),
        }
    }
    if yes {
        Ok(vault)
    } else {
        Err(USAGE.to_string())
    }
}

fn today() -> NaiveDate {
    chrono::Local::now().date_naive()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::settings::{Settings, SettingsStore};
    use crate::test_support::temp_config_dir;

    fn day() -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 3, 18).unwrap()
    }

    fn loaded(config: &Path) -> Settings {
        SettingsStore::open(config).get()
    }

    fn json_files(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".json"))
            .collect();
        names.sort();
        names
    }

    fn read_json(path: &Path) -> serde_json::Value {
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    fn args(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn the_sandbox_seed_uses_the_scratch_vault_under_home() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        seed(config.path(), &Seed::Sandbox { home: home.path() }, day()).unwrap();

        let settings = loaded(config.path());
        assert_eq!(
            settings.vault.path,
            Some(
                home.path()
                    .join("Obsidian/Sandbox")
                    .to_string_lossy()
                    .into_owned()
            )
        );
        assert_eq!(settings.vault.name, "Sandbox");
    }

    #[test]
    fn the_sandbox_seed_has_generic_projects_links_and_everything_external_off() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        seed(config.path(), &Seed::Sandbox { home: home.path() }, day()).unwrap();

        let settings = loaded(config.path());
        let projects: Vec<&str> = settings.projects.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(projects, ["Internal", "Acme", "Globex"]);
        let links: Vec<&str> = settings.links.iter().map(|l| l.title.as_str()).collect();
        assert_eq!(
            links,
            [
                "Team board",
                "Acme design system",
                "Standup notes",
                "Quarterly report draft"
            ]
        );
        assert_eq!(settings.slack.channel, "");
        assert!(!settings.api.enabled);
        assert!(!settings.launch_at_login);
        assert_eq!(settings.timetracker.path, "");
    }

    #[test]
    fn the_sandbox_seed_writes_no_day_state() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        seed(config.path(), &Seed::Sandbox { home: home.path() }, day()).unwrap();

        assert_eq!(json_files(config.path()), ["settings.json"]);
    }

    #[test]
    fn seeding_removes_other_json_files_and_keeps_other_files() {
        let config = temp_config_dir();
        let home = temp_config_dir();
        std::fs::write(config.path().join("action-log.json"), "[]").unwrap();
        std::fs::write(config.path().join("daybook.lock"), "").unwrap();

        seed(config.path(), &Seed::Sandbox { home: home.path() }, day()).unwrap();

        assert!(!config.path().join("action-log.json").exists());
        assert!(config.path().join("daybook.lock").exists());
    }

    #[test]
    fn the_demo_day_writes_the_vault_notes() {
        let config = temp_config_dir();
        let vault = temp_config_dir();

        seed(
            config.path(),
            &Seed::DemoDay {
                vault: vault.path(),
            },
            day(),
        )
        .unwrap();

        let today_note =
            std::fs::read_to_string(vault.path().join("1-Journal/2026-03-18.md")).unwrap();
        assert!(today_note.contains("## Focus"));
        for note in [
            "1-Journal/2026-03-16.md",
            "2-Work/Standup.md",
            "2-Work/Globex report.md",
            "2-Work/Onboarding ideas.md",
        ] {
            assert!(vault.path().join(note).is_file(), "{note}");
        }
    }

    #[test]
    fn the_demo_day_writes_the_state_of_the_day_and_points_settings_at_the_vault() {
        let config = temp_config_dir();
        let vault = temp_config_dir();

        seed(
            config.path(),
            &Seed::DemoDay {
                vault: vault.path(),
            },
            day(),
        )
        .unwrap();

        assert_eq!(
            json_files(config.path()),
            [
                "activity.json",
                "context.json",
                "routines.json",
                "settings.json",
                "status-memory.json",
                "ui_state.json"
            ]
        );
        assert_eq!(
            read_json(&config.path().join("status-memory.json"))["date"],
            "2026-03-18"
        );
        assert_eq!(
            read_json(&config.path().join("routines.json"))["date"],
            "2026-03-18"
        );
        assert_eq!(
            read_json(&config.path().join("activity.json"))["day"],
            "2026-03-18"
        );
        let settings = loaded(config.path());
        assert_eq!(
            settings.vault.path,
            Some(vault.path().to_string_lossy().into_owned())
        );
        assert_eq!(settings.vault.name, "Demo");
    }

    #[test]
    fn the_first_run_seeds_an_empty_folder() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        seed_first_run(config.path(), home.path());

        assert_eq!(loaded(config.path()).vault.name, "Sandbox");
    }

    #[test]
    fn the_first_run_leaves_existing_settings_untouched() {
        let config = temp_config_dir();
        let home = temp_config_dir();
        let existing = r#"{ "vault": { "name": "Mine" } }"#;
        std::fs::write(config.path().join("settings.json"), existing).unwrap();

        seed_first_run(config.path(), home.path());

        assert_eq!(
            std::fs::read_to_string(config.path().join("settings.json")).unwrap(),
            existing
        );
    }

    #[test]
    fn other_commands_are_not_handled() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        for given in [&["status"][..], &["dev"], &[]] {
            assert_eq!(
                run_cli(&args(given), config.path(), home.path()),
                None,
                "{given:?}"
            );
        }
    }

    #[test]
    fn a_seed_command_without_yes_or_with_bad_flags_fails_and_writes_nothing() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        for given in [
            &["dev", "seed"][..],
            &["dev", "seed", "--vault", "/tmp/x"],
            &["dev", "seed", "--yes", "--nope"],
            &["dev", "seed", "--yes", "--vault"],
        ] {
            assert_eq!(
                run_cli(&args(given), config.path(), home.path()),
                Some(2),
                "{given:?}"
            );
            assert_eq!(json_files(config.path()), Vec::<String>::new(), "{given:?}");
        }
    }

    #[test]
    fn a_confirmed_seed_command_seeds_the_folder() {
        let config = temp_config_dir();
        let home = temp_config_dir();

        let code = run_cli(&args(&["dev", "seed", "--yes"]), config.path(), home.path());

        assert_eq!(code, Some(0));
        assert_eq!(loaded(config.path()).vault.name, "Sandbox");
    }

    #[test]
    fn a_seed_command_with_a_vault_writes_the_demo_vault() {
        let config = temp_config_dir();
        let home = temp_config_dir();
        let vault = temp_config_dir();
        let vault_arg = vault.path().to_string_lossy().into_owned();

        let code = run_cli(
            &args(&["dev", "seed", "--yes", "--vault", &vault_arg]),
            config.path(),
            home.path(),
        );

        assert_eq!(code, Some(0));
        assert!(vault.path().join("2-Work/Standup.md").is_file());
        assert_eq!(loaded(config.path()).vault.name, "Demo");
        assert!(config.path().join("context.json").is_file());
    }

    #[test]
    fn a_fresh_folder_has_no_running_instance() {
        let config = temp_config_dir();

        assert!(
            crate::instance::lock_instance(config.path())
                .unwrap()
                .is_some()
        );
    }
}
