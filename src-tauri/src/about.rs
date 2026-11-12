//! What Settings → About and Privacy & Data show: the version and where Daybook keeps its data.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use ts_rs::TS;

use crate::error::{AppError, AppResult};

#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct AboutInfo {
    pub name: String,
    pub version: String,
    /// Settings and Daybook's own state files.
    pub config_dir: String,
    pub log_dir: String,
    /// The login Keychain's service the tokens are stored under, and their accounts.
    pub keychain_service: String,
    pub keychain_accounts: Vec<String>,
    /// Every host Daybook talks to (`net::HOST_USES`).
    pub hosts: Vec<HostUse>,
}

#[derive(Serialize, Clone, Debug, PartialEq, TS)]
#[ts(export, export_to = "src/api/types.gen.ts")]
#[serde(rename_all = "camelCase")]
pub struct HostUse {
    pub host: String,
    /// What Daybook sends there.
    pub sends: String,
}

pub fn about_info_at(config_dir: String, log_dir: String) -> AboutInfo {
    AboutInfo {
        name: crate::APP_NAME.into(),
        version: env!("CARGO_PKG_VERSION").into(),
        config_dir,
        log_dir,
        keychain_service: crate::IDENTIFIER.into(),
        keychain_accounts: vec![
            crate::slack::token::ACCOUNT.into(),
            crate::http_api::token::ACCOUNT.into(),
        ],
        hosts: crate::net::HOST_USES
            .iter()
            .map(|(host, sends)| HostUse {
                host: (*host).into(),
                sends: (*sends).into(),
            })
            .collect(),
    }
}

fn shown(dir: tauri::Result<PathBuf>) -> AppResult<String> {
    dir.map(|dir| dir.to_string_lossy().into_owned())
        .map_err(|e| AppError::Io(e.to_string()))
}

#[tauri::command]
pub fn about_info(app: AppHandle) -> AppResult<AboutInfo> {
    let path = app.path();
    Ok(about_info_at(
        shown(path.app_config_dir())?,
        shown(path.app_log_dir())?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn about_names_this_build_its_folders_tokens_and_hosts() {
        let about = about_info_at("/config".into(), "/logs".into());

        assert_eq!(about.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(about.name, crate::APP_NAME);
        assert_eq!(about.config_dir, "/config");
        assert_eq!(about.log_dir, "/logs");
        assert_eq!(about.keychain_service, crate::IDENTIFIER);
        assert_eq!(about.keychain_accounts, ["slack-token", "api-token"]);
        let hosts: Vec<&str> = about.hosts.iter().map(|h| h.host.as_str()).collect();
        assert_eq!(hosts, crate::net::HOSTS);
        for host in &about.hosts {
            assert!(!host.sends.is_empty(), "{}", host.host);
        }
    }
}
