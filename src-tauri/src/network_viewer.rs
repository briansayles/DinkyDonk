// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of DinkyDonk, free software licensed under the GNU Affero
// General Public License, version 3 or (at your option) any later version.
// It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
// <https://www.gnu.org/licenses/agpl-3.0.html> for details.

use std::net::Ipv4Addr;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{Manager, State};
use tiny_http::{Header, Method, Response, Server, StatusCode};

#[cfg(dev)]
include!(concat!(env!("OUT_DIR"), "/network_assets.rs"));

use crate::{
    AppData, PersistenceLock, TimerSettings, Tournament, TournamentChip, TournamentData,
    custom_audio, custom_background_image, database_path, read_app_data, storage,
};

const PREFERRED_NETWORK_PORT: u16 = 60884;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewerStatus {
    port: Option<u16>,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewerConnection {
    urls: Vec<String>,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerLevel {
    duration: Option<f64>,
    small_blind: Option<f64>,
    big_blind: Option<f64>,
    ante: Option<f64>,
    is_break: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerMysteryBounty {
    place: u32,
    timestamp: u64,
    amount: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerPrizePayout {
    player_name: String,
    place: u32,
    timestamp: u64,
    amount: Option<f64>,
    timer_generation: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerTournament {
    id: String,
    name: String,
    levels: Vec<ViewerLevel>,
    chips: Vec<TournamentChip>,
    running: bool,
    elapsed_ms: f64,
    timer_generation: u32,
    buyin_count: usize,
    rebuy_count: usize,
    addon_count: usize,
    bounty_count: usize,
    bustout_count: usize,
    rebuys_allowed: bool,
    addons_allowed: bool,
    bounties_enabled: bool,
    bounty_mandatory: bool,
    bounty_cost: Option<f64>,
    mystery_bounty_enabled: bool,
    mystery_bounty_trigger: Option<String>,
    mystery_bounty_level: Option<u32>,
    mystery_bounty_players: Option<u32>,
    revealed_mystery_bounties: Vec<ViewerMysteryBounty>,
    revealed_prize_payouts: Vec<ViewerPrizePayout>,
    buyin_cost: Option<f64>,
    rebuy_cost: Option<f64>,
    addon_cost: Option<f64>,
    starting_chipstack: Option<f64>,
    rebuy_chipstack: Option<f64>,
    addon_chipstack: Option<f64>,
    other_prize_pool: f64,
    other_chipstack: f64,
    percent_paid: f64,
    payout_model: String,
    allow_payout_override: bool,
    payout_places: u32,
    payouts: Vec<f64>,
    payout_round_to: Option<f64>,
    max_players_per_table: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerAudioSettings {
    alarm_sound: String,
    alarm_custom_audio: Option<custom_audio::CustomAudio>,
    spoken_announcement_enabled: bool,
    announcement_voice: String,
    announcement_speed: f64,
    announcement: String,
    countdown_warning_seconds: u32,
    countdown_warning_sound: String,
    countdown_warning_custom_audio: Option<custom_audio::CustomAudio>,
    countdown_warning_speech_enabled: bool,
    countdown_warning_announcement: String,
    payout_sound: String,
    payout_custom_audio: Option<custom_audio::CustomAudio>,
    payout_speech_enabled: bool,
    mystery_bounty_sound: String,
    mystery_bounty_custom_audio: Option<custom_audio::CustomAudio>,
    mystery_bounty_speech_enabled: bool,
    timer_start_sound: String,
    timer_start_custom_audio: Option<custom_audio::CustomAudio>,
    timer_pause_sound: String,
    timer_pause_custom_audio: Option<custom_audio::CustomAudio>,
    timer_background: String,
    timer_background_color: String,
    timer_background_image: Option<custom_background_image::CustomBackgroundImage>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ViewerSnapshot {
    tournament: Option<ViewerTournament>,
    show_network_viewer_qr: bool,
    audio_settings: Option<ViewerAudioSettings>,
}

#[tauri::command]
pub fn get_network_viewer_status(status: State<'_, ViewerStatus>) -> ViewerConnection {
    viewer_connection(&status)
}

fn viewer_connection(status: &ViewerStatus) -> ViewerConnection {
    let Some(port) = status.port else {
        return ViewerConnection {
            urls: Vec::new(),
            error: status.error.clone(),
        };
    };
    match if_addrs::get_if_addrs() {
        Ok(interfaces) => {
            #[cfg(target_os = "android")]
            let interfaces = {
                let is_emulator = interfaces.iter().any(|interface| {
                    is_android_emulator_interface(&interface.name, interface.ip())
                });
                if is_emulator {
                    return ViewerConnection {
                        urls: vec![format!("http://127.0.0.1:{port}/")],
                        error: None,
                    };
                }
                let has_wireless = interfaces.iter().any(|interface| {
                    is_mobile_wireless_interface(&interface.name)
                });
                interfaces
                    .into_iter()
                    .filter(|interface| {
                        !has_wireless || is_mobile_wireless_interface(&interface.name)
                    })
                    .collect::<Vec<_>>()
            };
            let mut urls: Vec<_> = interfaces
                .into_iter()
                .filter_map(|interface| match interface.ip() {
                    std::net::IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => {
                        Some(format!("http://{ip}:{port}/"))
                    }
                    _ => None,
                })
                .collect();
            urls.sort();
            urls.dedup();
            ViewerConnection { urls, error: None }
        }
        Err(error) => ViewerConnection {
            urls: Vec::new(),
            error: Some(format!("Could not find network addresses: {error}")),
        },
    }
}

#[cfg(target_os = "android")]
fn is_mobile_wireless_interface(name: &str) -> bool {
    name.starts_with("wlan") || name.starts_with("wifi") || name.contains("wireless")
}

#[cfg(target_os = "android")]
fn is_android_emulator_interface(name: &str, address: std::net::IpAddr) -> bool {
    name.starts_with("eth") && address == std::net::IpAddr::V4(Ipv4Addr::new(10, 0, 2, 15))
}

#[tauri::command]
pub fn get_network_app_url(status: State<'_, ViewerStatus>) -> Result<String, String> {
    let port = status.port.ok_or_else(|| {
        status.error.clone().unwrap_or_else(|| "The network server is not running.".to_string())
    })?;
    Ok(format!("http://127.0.0.1:{port}/app"))
}

fn snapshot(app: &tauri::AppHandle, tournament_id: Option<&str>) -> Result<ViewerSnapshot, String> {
    let persistence = app.state::<PersistenceLock>();
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    let data = read_app_data(app)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read system clock: {error}"))?
        .as_millis() as f64;
    Ok(viewer_response(data, now, tournament_id))
}

fn viewer_response(data: AppData, now: f64, tournament_id: Option<&str>) -> ViewerSnapshot {
    let show_network_viewer_qr = data
        .timer_settings
        .as_ref()
        .map(|settings| settings.show_network_viewer_qr)
        .unwrap_or(true);
    let audio_settings = data
        .timer_settings
        .as_ref()
        .map(|settings| ViewerAudioSettings {
            alarm_sound: settings.alarm_sound.clone(),
            alarm_custom_audio: settings.alarm_custom_audio.clone(),
            spoken_announcement_enabled: settings.spoken_announcement_enabled,
            announcement_voice: settings.announcement_voice.clone(),
            announcement_speed: settings.announcement_speed,
            announcement: settings.announcement.clone(),
            countdown_warning_seconds: settings.countdown_warning_seconds,
            countdown_warning_sound: settings.countdown_warning_sound.clone(),
            countdown_warning_custom_audio: settings.countdown_warning_custom_audio.clone(),
            countdown_warning_speech_enabled: settings.countdown_warning_speech_enabled,
            countdown_warning_announcement: settings.countdown_warning_announcement.clone(),
            payout_sound: settings.payout_sound.clone(),
            payout_custom_audio: settings.payout_custom_audio.clone(),
            payout_speech_enabled: settings.payout_speech_enabled,
            mystery_bounty_sound: settings.mystery_bounty_sound.clone(),
            mystery_bounty_custom_audio: settings.mystery_bounty_custom_audio.clone(),
            mystery_bounty_speech_enabled: settings.mystery_bounty_speech_enabled,
            timer_start_sound: settings.timer_start_sound.clone(),
            timer_start_custom_audio: settings.timer_start_custom_audio.clone(),
            timer_pause_sound: settings.timer_pause_sound.clone(),
            timer_pause_custom_audio: settings.timer_pause_custom_audio.clone(),
            timer_background: settings.timer_background.clone(),
            timer_background_color: settings.timer_background_color.clone(),
            timer_background_image: settings.timer_background_image.clone(),
        });
    let tournament = viewer_snapshot(data, now, tournament_id);
    ViewerSnapshot {
        tournament,
        show_network_viewer_qr,
        audio_settings,
    }
}

fn viewer_snapshot(
    data: AppData,
    now: f64,
    tournament_id: Option<&str>,
) -> Option<ViewerTournament> {
    let selected_id = tournament_id.or(data.active_tournament_id.as_deref());
    let Some(tournament) = data
        .tournaments
        .into_iter()
        .find(|tournament| Some(tournament.id.as_str()) == selected_id)
    else {
        return None;
    };
    let running = tournament.timer_is_running && tournament.timer_started_at.is_some();
    let elapsed_ms = (tournament.timer_elapsed_ms.unwrap_or(0.0)
        + if running {
            now - tournament.timer_started_at.unwrap_or(now)
        } else {
            0.0
        })
    .max(0.0);
    let revealed_mystery_bounties =
        if tournament.bounties_enabled && tournament.mystery_bounty_enabled {
            tournament.mystery_bounty_payouts.as_ref().map(|payouts| {
                tournament.bustouts.iter().rev().filter_map(|bustout| {
                    let place = bustout.place?;
                    let index = usize::try_from(place.checked_sub(2)?).ok()?;
                    Some(ViewerMysteryBounty {
                        place,
                        timestamp: bustout.timestamp,
                        amount: *payouts.get(index)?,
                    })
                }).collect()
            }).unwrap_or_default()
        } else {
            Vec::new()
        };
    let revealed_prize_payouts = tournament.bustouts.iter().rev().filter_map(|bustout| {
        let place = bustout.place.filter(|place| *place > 0)?;
        Some(ViewerPrizePayout {
            player_name: bustout.name.clone(),
            place,
            timestamp: bustout.timestamp,
            amount: bustout.payout,
            timer_generation: bustout.timer_generation,
        })
    }).collect();
    Some(ViewerTournament {
        id: tournament.id,
        name: tournament.name,
        levels: tournament
            .levels
            .into_iter()
            .map(|level| ViewerLevel {
                duration: level.duration,
                small_blind: level.small_blind,
                big_blind: level.big_blind,
                ante: level.ante,
                is_break: level.is_break,
            })
            .collect(),
        chips: tournament.chips,
        running,
        elapsed_ms,
        timer_generation: tournament.timer_generation,
        buyin_count: tournament.buyins.len(),
        rebuy_count: tournament.rebuys.len(),
        addon_count: tournament.addons.len(),
        bounty_count: tournament.bounties.len(),
        bustout_count: tournament.bustouts.len(),
        rebuys_allowed: tournament.rebuys_allowed,
        addons_allowed: tournament.addons_allowed,
        bounties_enabled: tournament.bounties_enabled,
        bounty_mandatory: tournament.bounty_mandatory,
        bounty_cost: tournament.bounty_cost,
        mystery_bounty_enabled: tournament.mystery_bounty_enabled,
        mystery_bounty_trigger: tournament.mystery_bounty_trigger,
        mystery_bounty_level: tournament.mystery_bounty_level,
        mystery_bounty_players: tournament.mystery_bounty_players,
        revealed_mystery_bounties,
        revealed_prize_payouts,
        buyin_cost: tournament.buyin_cost,
        rebuy_cost: tournament.rebuy_cost,
        addon_cost: tournament.addon_cost,
        starting_chipstack: tournament.starting_chipstack,
        rebuy_chipstack: tournament.rebuy_chipstack,
        addon_chipstack: tournament.addon_chipstack,
        other_prize_pool: tournament.other_prize_pool,
        other_chipstack: tournament.other_chipstack,
        percent_paid: tournament.percent_paid,
        payout_model: tournament.payout_model,
        allow_payout_override: tournament.allow_payout_override,
        payout_places: tournament.payout_places,
        payouts: tournament.payouts,
        payout_round_to: tournament.payout_round_to,
        max_players_per_table: tournament.max_players_per_table,
    })
}

fn response(status: u16, content_type: &str, body: Vec<u8>) -> Response<std::io::Cursor<Vec<u8>>> {
    Response::from_data(body)
        .with_status_code(StatusCode(status))
        .with_header(Header::from_bytes("Content-Type", content_type).expect("valid content type"))
        .with_header(Header::from_bytes("Cache-Control", "no-store").expect("valid cache header"))
        .with_header(Header::from_bytes("X-Content-Type-Options", "nosniff").expect("valid header"))
        .with_header(Header::from_bytes(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        ).expect("valid security policy"))
}

#[derive(Deserialize)]
struct DirectorUpdate {
    expected: Tournament,
    tournament: Tournament,
}

#[derive(Deserialize)]
struct DirectorVolume {
    expected: Option<TimerSettings>,
    volume: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManagerUpdate {
    changes: Vec<storage::TournamentChange>,
    active_change: Option<storage::ActiveTournamentChange>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManagerReconcile {
    expected_tournaments: Vec<Tournament>,
    bustout_payouts: Vec<Vec<Option<f64>>>,
}

#[derive(Deserialize)]
struct AppSettingsUpdate {
    expected: Option<TimerSettings>,
    settings: TimerSettings,
}

#[derive(Deserialize)]
struct AudioUpload {
    name: String,
    bytes: Vec<u8>,
}

#[derive(Deserialize)]
struct ImageUpload {
    name: String,
    bytes: Vec<u8>,
}

fn valid_bundled_audio_filename(filename: &str) -> bool {
    filename.bytes().next().is_some_and(|first|
        first.is_ascii_alphanumeric() || matches!(first, b'_' | b'-'))
        && (filename.ends_with(".wav") || filename.ends_with(".mp3"))
        && filename.bytes().all(|byte|
            byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b' '))
}

fn valid_alarm_sound(sound: &str) -> bool {
    let sounds = ["single-ding", "double-ding", "triple-ding", "alarm-clock",
        "hockey-horn", "train-whistle", "ship-horn", "off", "custom"];
    sounds.contains(&sound) || sound.strip_prefix("bundled:").is_some_and(valid_bundled_audio_filename)
}

fn execute_app_settings(
    connection: &mut rusqlite::Connection,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    match method {
        &Method::Get => {
            let settings = storage::load(connection).map_err(|e| (500, e))?.timer_settings;
            serde_json::to_vec(&settings).map_err(|e| (500, e.to_string()))
        }
        &Method::Post => {
            let update: AppSettingsUpdate = serde_json::from_slice(body)
                .map_err(|e| (400, format!("Invalid request: {e}")))?;
            let settings = &update.settings;
            if !valid_alarm_sound(&settings.alarm_sound)
                || !valid_alarm_sound(&settings.countdown_warning_sound)
                || !valid_alarm_sound(&settings.payout_sound)
                || !valid_alarm_sound(&settings.mystery_bounty_sound)
                || !valid_alarm_sound(&settings.timer_start_sound)
                || !valid_alarm_sound(&settings.timer_pause_sound)
                || settings.timer_start_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || settings.timer_pause_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || settings.alarm_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || settings.countdown_warning_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || settings.payout_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || settings.mystery_bounty_custom_audio.as_ref().is_some_and(|audio| !custom_audio::valid_id(&audio.id))
                || !settings.volume.is_finite() || !(0.0..=1.0).contains(&settings.volume)
                || !settings.announcement_speed.is_finite()
                || !(0.5..=2.0).contains(&settings.announcement_speed)
                || !(1..=3600).contains(&settings.countdown_warning_seconds)
                || !["cycle", "green", "blue", "navy", "burgundy", "poker-table", "custom-color", "custom-image"]
                    .contains(&settings.timer_background.as_str())
                || settings.timer_background_color.len() != 7
                || !settings.timer_background_color.starts_with('#')
                || !settings.timer_background_color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
                || settings.timer_background_image.as_ref()
                    .is_some_and(|image| !custom_background_image::valid_id(&image.id))
            {
                return Err((400, "Invalid timer settings.".into()));
            }
            storage::update_timer_settings(connection, &update.expected, settings)
                .map_err(|e| (if e.starts_with("Conflict:") { 409 } else { 500 }, e))?;
            Ok(b"null".to_vec())
        }
        _ => Err((405, "Method not allowed.".into())),
    }
}

fn app_settings(
    app: &tauri::AppHandle,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    let persistence = app.state::<PersistenceLock>();
    let _guard = persistence.0.lock().map_err(|e| (500, format!("Could not lock app data: {e}")))?;
    let mut connection =
        storage::open(&database_path(app).map_err(|e| (500, e))?).map_err(|e| (500, e))?;
    execute_app_settings(&mut connection, method, body)
}

fn execute_manager(
    connection: &mut rusqlite::Connection,
    path: &str,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    let encode = |value| serde_json::to_vec(&value).map_err(|e| (500, e.to_string()));
    match (path, method) {
        ("/api/tournaments", &Method::Get) => {
            let data = storage::load(connection).map_err(|e| (500, e))?;
            encode(serde_json::json!({
                "tournaments": data.tournaments,
                "activeTournamentId": data.active_tournament_id,
            }))
        }
        ("/api/tournaments", &Method::Post) => {
            let update: ManagerUpdate =
                serde_json::from_slice(body).map_err(|e| (400, format!("Invalid request: {e}")))?;
            let saved =
                storage::apply_changes(connection, &update.changes, update.active_change.as_ref())
                    .map_err(|e| (if e.starts_with("Conflict:") { 409 } else { 500 }, e))?;
            serde_json::to_vec(&saved).map_err(|e| (500, e.to_string()))
        }
        ("/api/tournaments/reconcile", &Method::Post) => {
            let update: ManagerReconcile =
                serde_json::from_slice(body).map_err(|e| (400, format!("Invalid request: {e}")))?;
            let saved = storage::reconcile(
                connection,
                &update.expected_tournaments,
                &update.bustout_payouts,
            )
            .map_err(|e| (500, e))?;
            encode(serde_json::json!(saved))
        }
        ("/api/tournaments/default", &Method::Get) => {
            serde_json::to_vec(&crate::default_tournament_structure())
                .map_err(|e| (500, e.to_string()))
        }
        _ => Err((405, "Method not allowed.".into())),
    }
}

fn manager_response(
    app: &tauri::AppHandle,
    path: &str,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    let persistence = app.state::<PersistenceLock>();
    let _guard = persistence
        .0
        .lock()
        .map_err(|e| (500, format!("Could not lock app data: {e}")))?;
    let mut connection =
        storage::open(&database_path(app).map_err(|e| (500, e))?).map_err(|e| (500, e))?;
    execute_manager(&mut connection, path, method, body)
}

fn director_settings(
    app: &tauri::AppHandle,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    let persistence = app.state::<PersistenceLock>();
    let _guard = persistence
        .0
        .lock()
        .map_err(|e| (500, format!("Could not lock app data: {e}")))?;
    let mut connection =
        storage::open(&database_path(app).map_err(|e| (500, e))?).map_err(|e| (500, e))?;
    execute_director_settings(&mut connection, method, body)
}

fn execute_director_settings(
    connection: &mut rusqlite::Connection,
    method: &Method,
    body: &[u8],
) -> Result<Vec<u8>, (u16, String)> {
    let current = storage::load(connection)
        .map_err(|e| (500, e))?
        .timer_settings;
    if method == &Method::Get {
        return serde_json::to_vec(&current).map_err(|e| (500, e.to_string()));
    }
    let update: DirectorVolume =
        serde_json::from_slice(body).map_err(|e| (400, format!("Invalid request: {e}")))?;
    if !update.volume.is_finite() || !(0.0..=1.0).contains(&update.volume) {
        return Err((400, "Invalid volume.".into()));
    }
    let mut settings: TimerSettings = match &update.expected {
        Some(settings) => serde_json::from_value(
            serde_json::to_value(settings).map_err(|e| (500, e.to_string()))?,
        )
        .map_err(|e| (500, e.to_string()))?,
        None => serde_json::from_value(serde_json::json!({
            "alarmSound": "triple-ding", "volume": 0.5,
            "spokenAnnouncementEnabled": true, "announcementSpeed": 1.0,
            "countdownWarningSeconds": 10, "countdownWarningSound": "single-ding",
            "countdownWarningSpeechEnabled": false,
            "countdownWarningAnnouncement": "{seconds} seconds remaining.",
            "announcement": "The blinds are now {smallBlind} and {bigBlind}{antePhrase}."
        }))
        .map_err(|e| (500, e.to_string()))?,
    };
    settings.volume = update.volume;
    storage::update_timer_settings(connection, &update.expected, &settings)
        .map_err(|e| (if e.starts_with("Conflict:") { 409 } else { 500 }, e))?;
    serde_json::to_vec(&settings).map_err(|e| (500, e.to_string()))
}

fn director_data(data: AppData, tournament_id: Option<&str>) -> TournamentData {
    let selected = tournament_id
        .map(str::to_owned)
        .or(data.active_tournament_id);
    let tournaments: Vec<_> = data
        .tournaments
        .into_iter()
        .filter(|t| Some(&t.id) == selected.as_ref())
        .collect();
    TournamentData {
        active_tournament_id: if tournaments.is_empty() {
            None
        } else {
            selected
        },
        tournaments,
    }
}

fn validate_director_update(update: &DirectorUpdate) -> Result<(), String> {
    let mut before = serde_json::to_value(&update.expected).map_err(|e| e.to_string())?;
    let mut after = serde_json::to_value(&update.tournament).map_err(|e| e.to_string())?;
    for field in [
        "buyins",
        "playerTracking",
        "rebuys",
        "addons",
        "bounties",
        "mysteryBountyPayouts",
        "mysteryBountyError",
        "mysteryBountyNotice",
        "otherPrizePool",
        "otherChipstack",
        "bustouts",
        "payoutPlaces",
        "payouts",
        "payoutRoundTo",
        "maxPlayersPerTable",
        "timerIsRunning",
        "timerStartedAt",
        "timerElapsedMs",
        "timerGeneration",
    ] {
        before.as_object_mut().unwrap().remove(field);
        after.as_object_mut().unwrap().remove(field);
    }
    if before != after {
        return Err("Only tournament controls can be changed.".into());
    }
    let t = &update.tournament;
    let valid_player_id = |id: &Option<String>| {
        id.as_ref().is_some_and(|value| {
            !value.is_empty() && value.len() <= 100 &&
                value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
        })
    };
    if t.buyins
        .iter()
        .chain(&t.rebuys)
        .chain(&t.addons)
        .chain(&t.bounties)
        .any(|entry| !entry.name.trim().is_empty() && entry.name.trim() != entry.name)
        || t.buyins
            .iter()
            .any(|entry| entry.name.len() > 100 || entry.table_number == Some(0) || entry.seat_number == Some(0))
    {
        return Err("Invalid player details.".into());
    }
    if t.player_tracking && t.buyins.iter().any(|entry| entry.name.trim().is_empty() || !valid_player_id(&entry.player_id)) {
        return Err("Tracked players require a name and ID.".into());
    }
    let player_ids: Vec<_> = t
        .buyins
        .iter()
        .filter_map(|entry| entry.player_id.as_deref())
        .collect();
    if player_ids
        .iter()
        .enumerate()
        .any(|(index, id)| player_ids[..index].contains(id))
    {
        return Err("Player IDs must be unique.".into());
    }
    if t.player_tracking
        && t.rebuys
            .iter()
            .chain(&t.addons)
            .chain(&t.bounties)
            .any(|entry| entry.player_id.as_deref().is_none_or(|id| !player_ids.contains(&id)))
    {
        return Err("Tracked entries must reference an entered player ID.".into());
    }
    if t.player_tracking
        && t.bustouts
            .iter()
            .any(|entry| entry.player_id.as_deref().is_none_or(|id| !player_ids.contains(&id)))
    {
        return Err("Tracked bustouts must reference an entered player ID.".into());
    }
    if [
        t.buyins.len(),
        t.rebuys.len(),
        t.addons.len(),
        t.bounties.len(),
        t.bustouts.len(),
    ]
    .iter()
    .any(|n| *n > 100_000)
        || (t.bustouts.len() > update.expected.bustouts.len() && t.bustouts.len() > t.buyins.len())
        || t.payout_places > 1000
        || t.payouts.len() > 1000
        || [t.other_prize_pool, t.other_chipstack]
            .iter()
            .any(|n| !n.is_finite() || *n < 0.0)
        || t.payouts.iter().any(|n| !n.is_finite() || *n < 0.0)
        || t.payout_round_to.is_some_and(|n| {
            let cents = n * 100.0;
            !n.is_finite() || n <= 0.0 || cents > 9_007_199_254_740_991.0
                || cents < 1.0 || (cents - cents.round()).abs() > 0.000001
        })
        || t.mystery_bounty_payouts.as_ref().is_some_and(|payouts| {
            payouts.len() > 100_000 || payouts.iter().any(|n| !n.is_finite() || *n < 0.0)
        })
        || t.timer_elapsed_ms
            .is_some_and(|n| !n.is_finite() || n < 0.0)
        || t.timer_started_at
            .is_some_and(|n| !n.is_finite() || n < 0.0)
        || t.timer_is_running != t.timer_started_at.is_some()
    {
        return Err("Invalid tournament control values.".into());
    }
    if update.expected.mystery_bounty_payouts.is_some()
        && t.mystery_bounty_payouts != update.expected.mystery_bounty_payouts
        && !(t.mystery_bounty_payouts.is_none()
            && t.buyins.is_empty() && t.rebuys.is_empty() && t.addons.is_empty()
            && t.bounties.is_empty() && t.bustouts.is_empty())
        && !(t.mystery_bounty_payouts.is_none()
            && t.timer_elapsed_ms == Some(0.0)
            && !t.timer_is_running
            && t.timer_generation != update.expected.timer_generation)
    {
        return Err("Mystery bounty payouts can only be cleared by resetting entries.".into());
    }
    if !t.allow_payout_override
        && (t.payout_places != update.expected.payout_places
            || t.payouts != update.expected.payouts
            || t.payout_round_to != update.expected.payout_round_to)
    {
        return Err("Payout overrides are disabled.".into());
    }
    Ok(())
}

fn director_response(
    app: &tauri::AppHandle,
    method: &Method,
    body: &[u8],
    tournament_id: Option<&str>,
) -> Result<Vec<u8>, (u16, String)> {
    let persistence = app.state::<PersistenceLock>();
    let _guard = persistence
        .0
        .lock()
        .map_err(|e| (500, format!("Could not lock app data: {e}")))?;
    let mut connection =
        storage::open(&database_path(app).map_err(|e| (500, e))?).map_err(|e| (500, e))?;
    execute_director(&mut connection, method, body, tournament_id)
}

fn execute_director(
    connection: &mut rusqlite::Connection,
    method: &Method,
    body: &[u8],
    tournament_id: Option<&str>,
) -> Result<Vec<u8>, (u16, String)> {
    let data = if method == &Method::Get {
        director_data(
            storage::load(connection).map_err(|e| (500, e))?,
            tournament_id,
        )
    } else {
        let update: DirectorUpdate =
            serde_json::from_slice(body).map_err(|e| (400, format!("Invalid request: {e}")))?;
        validate_director_update(&update).map_err(|e| (400, e))?;
        let id = update.expected.id.clone();
        if tournament_id.is_some_and(|selected| selected != id) {
            return Err((
                400,
                "Tournament ID does not match the requested tournament.".into(),
            ));
        }
        let active = storage::ActiveTournamentChange {
            expected: Some(id.clone()),
            value: Some(id),
        };
        let saved = storage::apply_changes(
            connection,
            &[storage::TournamentChange::Update {
                expected: update.expected,
                tournament: update.tournament,
            }],
            if tournament_id.is_some() {
                None
            } else {
                Some(&active)
            },
        )
        .map_err(|e| (if e.starts_with("Conflict:") { 409 } else { 500 }, e))?;
        director_data(
            AppData {
                tournaments: saved.tournaments,
                active_tournament_id: saved.active_tournament_id,
                timer_settings: None,
            },
            tournament_id,
        )
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| (500, e.to_string()))?
        .as_millis() as u64;
    serde_json::to_vec(&serde_json::json!({ "data": data, "hostTime": now }))
        .map_err(|e| (500, e.to_string()))
}

fn requested_tournament(url: &str) -> Result<Option<String>, String> {
    let url = tauri::Url::parse(&format!("http://localhost{url}"))
        .map_err(|_| "Invalid request URL.".to_string())?;
    let mut ids = url.query_pairs().filter(|(key, _)| key == "tournament");
    let id = ids.next().map(|(_, value)| value.into_owned());
    if ids.next().is_some() || id.as_deref() == Some("") {
        return Err("Invalid tournament ID.".into());
    }
    Ok(id)
}

fn director_host_allowed(host: &str, port: u16) -> bool {
    let Some((name, port_text)) = host.rsplit_once(':') else {
        return false;
    };
    if port_text.parse::<u16>().ok() != Some(port) {
        return false;
    }
    if name == "localhost" {
        return true;
    }
    let Ok(ip) = name.parse::<Ipv4Addr>() else {
        return false;
    };
    if ip.is_loopback() {
        return true;
    }
    if_addrs::get_if_addrs()
        .map(|interfaces| {
            interfaces
                .iter()
                .any(|i| i.ip() == std::net::IpAddr::V4(ip))
        })
        .unwrap_or(false)
}

fn handle_director_request(
    mut request: tiny_http::Request,
    port: u16,
    run: impl FnOnce(&Method, &[u8]) -> Result<Vec<u8>, (u16, String)>,
) {
    let header = |name: &'static str| {
        request
            .headers()
            .iter()
            .find(|h| h.field.equiv(name))
            .map(|h| h.value.as_str().to_string())
    };
    let host = header("Host").unwrap_or_default();
    let origin = header("Origin");
    let content_type = header("Content-Type").unwrap_or_default();
    let method = request.method().clone();
    let result = if !director_host_allowed(&host, port) {
        response(403, "text/plain; charset=utf-8", b"Invalid host".to_vec())
    } else if method != Method::Get && method != Method::Post {
        response(
            405,
            "text/plain; charset=utf-8",
            b"Method not allowed".to_vec(),
        )
    } else if method == Method::Post
        && (origin.as_deref() != Some(format!("http://{host}").as_str())
            || !content_type
                .split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("application/json"))
    {
        response(
            403,
            "text/plain; charset=utf-8",
            b"Invalid request origin or content type".to_vec(),
        )
    } else {
        use std::io::Read;
        const MAX_BODY: u64 = 32 * 1024 * 1024;
        let mut body = Vec::new();
        let read = request
            .as_reader()
            .take(MAX_BODY + 1)
            .read_to_end(&mut body);
        if read.is_err() || body.len() as u64 > MAX_BODY {
            response(
                413,
                "text/plain; charset=utf-8",
                b"Request is too large or could not be read".to_vec(),
            )
        } else {
            match run(&method, &body) {
                Ok(body) => response(200, "application/json; charset=utf-8", body),
                Err((status, error)) => {
                    if status >= 500 {
                        eprintln!("Network app: {error}");
                    }
                    let message = if status >= 500 {
                        "Could not complete the network request"
                    } else {
                        &error
                    };
                    response(
                        status,
                        "text/plain; charset=utf-8",
                        message.as_bytes().to_vec(),
                    )
                }
            }
        }
    };
    if let Err(error) = request.respond(result) {
        eprintln!("Network app: could not send response: {error}");
    }
}

fn handle_request(
    request: tiny_http::Request,
    load_snapshot: impl FnOnce(Option<&str>) -> Result<ViewerSnapshot, String>,
    load_asset: impl FnOnce(&str) -> Option<Vec<u8>>,
) {
    let result = if request.method() != &Method::Get {
        response(
            405,
            "text/plain; charset=utf-8",
            b"Method not allowed".to_vec(),
        )
    } else {
        match request.url().split('?').next().unwrap_or("") {
            "/" => {
                response(302, "text/plain; charset=utf-8", Vec::new())
                    .with_header(Header::from_bytes("Location", "/app").expect("valid redirect"))
            }
            "/api/timer" => match requested_tournament(request.url()) {
                Err(error) => response(400, "text/plain; charset=utf-8", error.into_bytes()),
                Ok(id) => match load_snapshot(id.as_deref()).and_then(|value| {
                    serde_json::to_vec(&value)
                        .map_err(|error| format!("Could not encode timer: {error}"))
                }) {
                    Ok(body) => response(200, "application/json; charset=utf-8", body),
                    Err(error) => {
                        eprintln!("Network viewer: {error}");
                        response(
                            500,
                            "text/plain; charset=utf-8",
                            b"Could not load the timer".to_vec(),
                        )
                    }
                },
            },
            path => match viewer_asset(&decode_audio_path(path)).and_then(|(asset, content_type)| {
                load_asset(asset).map(|body| response(200, content_type, body))
            }) {
                Some(response) => response,
                None => response(404, "text/plain; charset=utf-8", b"Not found".to_vec()),
            },
        }
    };
    if let Err(error) = request.respond(result) {
        eprintln!("Network viewer: could not send response: {error}");
    }
}

fn handle_audio_request(request: tiny_http::Request, app: &tauri::AppHandle, id: &str) {
    let result = if request.method() != &Method::Get {
        response(405, "text/plain; charset=utf-8", b"Method not allowed".to_vec())
    } else if !custom_audio::valid_id(id) {
        response(404, "text/plain; charset=utf-8", b"Not found".to_vec())
    } else {
        match custom_audio::read_for_app(app, id) {
            Ok(bytes) => response(200, if id.ends_with(".wav") { "audio/wav" } else { "audio/mpeg" }, bytes),
            Err(error) => {
                eprintln!("Could not load custom audio: {error}");
                response(404, "text/plain; charset=utf-8", b"Audio file not found".to_vec())
            }
        }
    };
    if let Err(error) = request.respond(result) {
        eprintln!("Could not send custom audio: {error}");
    }
}

fn handle_background_request(request: tiny_http::Request, app: &tauri::AppHandle, id: &str) {
    let result = if request.method() != &Method::Get {
        response(405, "text/plain; charset=utf-8", b"Method not allowed".to_vec())
    } else if !custom_background_image::valid_id(id) {
        response(404, "text/plain; charset=utf-8", b"Not found".to_vec())
    } else {
        match custom_background_image::read_for_app(app, id) {
            Ok(bytes) => {
                let content_type = if id.ends_with(".png") {
                    "image/png"
                } else if id.ends_with(".jpg") {
                    "image/jpeg"
                } else {
                    "image/webp"
                };
                response(200, content_type, bytes)
            }
            Err(error) => {
                eprintln!("Could not load custom background image: {error}");
                response(404, "text/plain; charset=utf-8", b"Image not found".to_vec())
            }
        }
    };
    if let Err(error) = request.respond(result) {
        eprintln!("Could not send custom background image: {error}");
    }
}

// Browsers percent-encode spaces in bundled audio filenames.
fn decode_audio_path(path: &str) -> std::borrow::Cow<'_, str> {
    if !path.starts_with("/audio/") || !path.contains('%') {
        return path.into();
    }
    let bytes = path.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        let escaped = bytes
            .get(index + 1..index + 3)
            .filter(|_| bytes[index] == b'%')
            .and_then(|hex| std::str::from_utf8(hex).ok())
            .and_then(|hex| u8::from_str_radix(hex, 16).ok());
        match escaped {
            Some(byte) => {
                decoded.push(byte);
                index += 3;
            }
            None => {
                decoded.push(bytes[index]);
                index += 1;
            }
        }
    }
    String::from_utf8(decoded).map(Into::into).unwrap_or_else(|_| path.into())
}

fn viewer_asset(path: &str) -> Option<(&str, &'static str)> {
    match path {
        "/app" | "/app/" => Some(("app.html", "text/html; charset=utf-8")),
        "/tournaments" | "/tournaments/" => Some(("tournaments.html", "text/html; charset=utf-8")),
        "/tournament-print.html" => Some(("tournament-print.html", "text/html; charset=utf-8")),
        "/favicon.ico" => Some(("favicon.ico", "image/x-icon")),
        "/logo.png" | "/Poker%20Table.png" | "/Poker Table.png" |
        "/qr-homepage.png" | "/qr-buymecoffee.png" | "/tauri.svg" |
        "/react.svg" | "/vite.svg" => {
            let asset = match path {
                "/Poker%20Table.png" => "Poker Table.png",
                path => &path[1..],
            };
            Some((asset, if path.ends_with(".svg") { "image/svg+xml" } else { "image/png" }))
        }
        _ => {
            if let Some(filename) = path.strip_prefix("/audio/") {
                if !valid_bundled_audio_filename(filename) {
                    return None;
                }
                return Some((&path[1..], if filename.ends_with(".wav") { "audio/wav" } else { "audio/mpeg" }));
            }
            if let Some(tournament_path) = path.strip_prefix("/tournament/") {
                let mut parts = tournament_path.split('/');
                let id = parts.next()?;
                if id.is_empty() || id == "." || id == ".." {
                    return None;
                }
                return match (parts.next(), parts.next()) {
                    (None | Some(""), None) => {
                        Some(("network-viewer.html", "text/html; charset=utf-8"))
                    }
                    (Some("td"), None | Some("")) if parts.next().is_none() => {
                        Some(("td.html", "text/html; charset=utf-8"))
                    }
                    _ => None,
                };
            }
            let filename = path.strip_prefix("/assets/")?;
            if filename.is_empty()
                || !filename
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
            {
                return None;
            }
            let content_type = if filename.ends_with(".js") {
                "text/javascript; charset=utf-8"
            } else if filename.ends_with(".css") {
                "text/css; charset=utf-8"
            } else {
                return None;
            };
            Some((&path[1..], content_type))
        }
    }
}

fn bind_network_server(preferred_port: u16) -> Result<Server, String> {
    match Server::http((Ipv4Addr::UNSPECIFIED, preferred_port)) {
        Ok(server) => Ok(server),
        Err(preferred_error) => {
            eprintln!(
                "Could not bind network viewer to preferred port {preferred_port}: {preferred_error}. Trying an available port."
            );
            Server::http((Ipv4Addr::UNSPECIFIED, 0)).map_err(|fallback_error| {
                format!(
                    "Could not bind preferred port {preferred_port} ({preferred_error}) or an available port ({fallback_error})."
                )
            })
        }
    }
}

pub fn start(app: tauri::AppHandle) -> ViewerStatus {
    let server = match bind_network_server(PREFERRED_NETWORK_PORT) {
        Ok(server) => server,
        Err(error) => {
            return ViewerStatus {
                port: None,
                error: Some(format!("Could not start network viewer: {error}")),
            };
        }
    };
    let Some(address) = server.server_addr().to_ip() else {
        return ViewerStatus {
            port: None,
            error: Some("Could not determine network viewer port.".to_string()),
        };
    };
    let port = address.port();
    match std::thread::Builder::new()
        .name("network-viewer".to_string())
        .spawn(move || {
            for request in server.incoming_requests() {
                let path = request.url().split('?').next().unwrap_or("").to_string();
                if let Some(id) = path.strip_prefix("/api/audio/") {
                    handle_audio_request(request, &app, id);
                    continue;
                }
                if let Some(id) = path.strip_prefix("/api/background/") {
                    handle_background_request(request, &app, id);
                    continue;
                }
                if path == "/api/app/audio" {
                    handle_director_request(request, port, |method, body| {
                        if method != &Method::Post {
                            return Err((405, "Method not allowed.".into()));
                        }
                        let upload: AudioUpload = serde_json::from_slice(body)
                            .map_err(|error| (400, format!("Invalid audio upload: {error}")))?;
                        let audio = custom_audio::import_for_app(&app, upload.name, &upload.bytes)
                            .map_err(|error| (400, error))?;
                        serde_json::to_vec(&audio).map_err(|error| (500, error.to_string()))
                    });
                    continue;
                }
                if path == "/api/app/background" {
                    handle_director_request(request, port, |method, body| {
                        if method != &Method::Post {
                            return Err((405, "Method not allowed.".into()));
                        }
                        let upload: ImageUpload = serde_json::from_slice(body)
                            .map_err(|error| (400, format!("Invalid image upload: {error}")))?;
                        let image = custom_background_image::import_for_app(
                            &app, upload.name, &upload.bytes,
                        ).map_err(|error| (400, error))?;
                        serde_json::to_vec(&image).map_err(|error| (500, error.to_string()))
                    });
                    continue;
                }
                if path == "/api/app/settings" || path == "/api/app/info" {
                    handle_director_request(request, port, |method, body| {
                        if path == "/api/app/settings" {
                            app_settings(&app, method, body)
                        } else if method != &Method::Get {
                            Err((405, "Method not allowed.".into()))
                        } else {
                            let connection = viewer_connection(&app.state::<ViewerStatus>());
                            let path = database_path(&app).map_err(|e| (500, e))?;
                            serde_json::to_vec(&serde_json::json!({
                                "connection": connection,
                                "databasePath": path.to_string_lossy(),
                            })).map_err(|e| (500, e.to_string()))
                        }
                    });
                    continue;
                }
                if matches!(
                    path.as_str(),
                    "/api/tournaments" | "/api/tournaments/default" | "/api/tournaments/reconcile"
                ) {
                    handle_director_request(request, port, |method, body| {
                        manager_response(&app, &path, method, body)
                    });
                    continue;
                }
                if path == "/api/td" || path == "/api/td/settings" {
                    let tournament_id = requested_tournament(request.url());
                    handle_director_request(request, port, |method, body| {
                        if path == "/api/td" {
                            let id = tournament_id.map_err(|error| (400, error))?;
                            director_response(&app, method, body, id.as_deref())
                        } else {
                            director_settings(&app, method, body)
                        }
                    });
                    continue;
                }
                handle_request(
                    request,
                    |id| snapshot(&app, id),
                    |path| {
                        let resolver = app.asset_resolver();
                        #[cfg(not(dev))]
                        if !resolver
                            .iter()
                            .any(|(key, _)| key.trim_start_matches('/') == path)
                        {
                            return None;
                        }
                        resolver
                            .get(path.to_string())
                            .map(|asset| asset.bytes)
                            .or_else(|| {
                                #[cfg(dev)]
                                {
                                    generated_asset(path).map(<[u8]>::to_vec)
                                }
                                #[cfg(not(dev))]
                                {
                                    None
                                }
                            })
                    },
                );
            }
            eprintln!("Network viewer stopped unexpectedly.");
        }) {
        Ok(_) => ViewerStatus {
            port: Some(port),
            error: None,
        },
        Err(error) => ViewerStatus {
            port: None,
            error: Some(format!("Could not start network viewer: {error}")),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpStream;

    #[cfg(dev)]
    #[test]
    fn debug_build_embeds_network_app_assets() {
        let app = String::from_utf8(
            generated_asset("app.html")
                .expect("embedded app page")
                .to_vec(),
        )
        .expect("UTF-8 app page");
        assert!(app.contains("<title>DinkyDonk - App</title>"));
        let script = app
            .split("src=\"/")
            .nth(1)
            .and_then(|value| value.split('"').next())
            .expect("bundled app script");
        assert!(generated_asset(script).is_some());
    }

    #[test]
    fn uses_an_available_port_when_the_preferred_port_is_unavailable() {
        let occupied = Server::http((Ipv4Addr::UNSPECIFIED, 0)).unwrap();
        let occupied_port = occupied.server_addr().to_ip().unwrap().port();
        let fallback = bind_network_server(occupied_port).unwrap();
        let fallback_port = fallback.server_addr().to_ip().unwrap().port();

        assert_ne!(fallback_port, occupied_port);
    }

    fn fixture_data() -> AppData {
        let tournament_data = crate::default_tournament_data();
        AppData {
            tournaments: tournament_data.tournaments,
            active_tournament_id: tournament_data.active_tournament_id,
            timer_settings: None,
        }
    }

    #[test]
    fn network_settings_are_validated_and_conflict_checked() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let original = execute_app_settings(&mut connection, &Method::Get, &[]).unwrap();
        assert_eq!(original, b"null");
        let legacy: crate::TimerSettings = serde_json::from_value(serde_json::json!({})).unwrap();
        assert_eq!(legacy.payout_sound, "single-ding");
        assert_eq!(legacy.mystery_bounty_sound, "single-ding");
        assert_eq!((legacy.timer_start_sound.as_str(), legacy.timer_pause_sound.as_str()), ("off", "off"));
        assert!(!legacy.payout_speech_enabled && !legacy.mystery_bounty_speech_enabled);
        let mut settings = serde_json::json!({
            "alarmSound": "triple-ding",
            "alarmCustomAudio": null,
            "volume": 0.5,
            "spokenAnnouncementEnabled": true,
            "announcementVoice": "",
            "announcementSpeed": 1.0,
            "countdownWarningSeconds": 10,
            "countdownWarningSound": "single-ding",
            "countdownWarningCustomAudio": null,
            "countdownWarningSpeechEnabled": false,
            "countdownWarningAnnouncement": "{seconds} seconds remaining.",
            "payoutSound": "custom",
            "payoutCustomAudio": {"id": "0123456789abcdef0123456789abcdef.wav", "name": "prize.wav"},
            "payoutSpeechEnabled": true,
            "mysteryBountySound": "bundled:bounty.mp3",
            "mysteryBountyCustomAudio": null,
            "mysteryBountySpeechEnabled": false,
            "timerStartSound": "bundled:start.wav",
            "timerStartCustomAudio": null,
            "timerPauseSound": "custom",
            "timerPauseCustomAudio": {"id": "0123456789abcdef0123456789abcdef.mp3", "name": "pause.mp3"},
            "announcement": "The blinds are now {smallBlind} and {bigBlind}.",
            "showNetworkViewerQr": true,
            "timerBackground": "cycle",
            "timerBackgroundColor": "#35654d",
            "timerBackgroundImage": null
        });
        let body = serde_json::to_vec(&serde_json::json!({ "expected": null, "settings": settings })).unwrap();
        execute_app_settings(&mut connection, &Method::Post, &body).unwrap();
        let loaded: serde_json::Value = serde_json::from_slice(
            &execute_app_settings(&mut connection, &Method::Get, &[]).unwrap(),
        ).unwrap();
        assert_eq!(loaded, settings);
        assert_eq!(execute_app_settings(&mut connection, &Method::Post, &body).unwrap_err().0, 409);

        let mut bundled = loaded.clone();
        bundled["alarmSound"] = "bundled:default end of round.wav".into();
        bundled["countdownWarningSound"] = "bundled:default end of round approaching.wav".into();
        bundled["payoutSound"] = "bundled:default payout award.wav".into();
        bundled["mysteryBountySound"] = "bundled:default mystery bounty award.wav".into();
        bundled["timerStartSound"] = "bundled:default timer start.wav".into();
        bundled["timerPauseSound"] = "bundled:default timer pause.wav".into();
        let body = serde_json::to_vec(&serde_json::json!({ "expected": loaded, "settings": bundled })).unwrap();
        execute_app_settings(&mut connection, &Method::Post, &body).unwrap();
        let invalid = serde_json::json!({ "alarmSound": "bundled:../secret.wav" });
        let mut invalid_settings = bundled.clone();
        invalid_settings["alarmSound"] = invalid["alarmSound"].clone();
        let body = serde_json::to_vec(&serde_json::json!({ "expected": bundled, "settings": invalid_settings })).unwrap();
        assert_eq!(execute_app_settings(&mut connection, &Method::Post, &body).unwrap_err().0, 400);
        let body = serde_json::to_vec(&serde_json::json!({ "expected": bundled, "settings": loaded })).unwrap();
        execute_app_settings(&mut connection, &Method::Post, &body).unwrap();

        settings["volume"] = 2.0.into();
        let invalid = serde_json::to_vec(&serde_json::json!({ "expected": loaded, "settings": settings })).unwrap();
        assert_eq!(execute_app_settings(&mut connection, &Method::Post, &invalid).unwrap_err().0, 400);
        settings["volume"] = 0.4.into();
        settings["countdownWarningSound"] = "invalid".into();
        let invalid = serde_json::to_vec(&serde_json::json!({ "expected": loaded, "settings": settings })).unwrap();
        assert_eq!(execute_app_settings(&mut connection, &Method::Post, &invalid).unwrap_err().0, 400);
        settings["countdownWarningSound"] = "single-ding".into();
        settings["alarmSound"] = "custom".into();
        settings["alarmCustomAudio"] = serde_json::json!({
            "id": "0123456789abcdef0123456789abcdef.wav", "name": "bell.wav"
        });
        let valid = serde_json::to_vec(&serde_json::json!({ "expected": loaded, "settings": settings })).unwrap();
        execute_app_settings(&mut connection, &Method::Post, &valid).unwrap();
        assert_eq!(storage::load(&mut connection).unwrap().timer_settings.unwrap().volume, 0.4);
        let saved: serde_json::Value = serde_json::from_slice(
            &execute_app_settings(&mut connection, &Method::Get, &[]).unwrap()
        ).unwrap();
        assert_eq!(saved["alarmCustomAudio"]["name"], "bell.wav");
        let mut invalid_settings = saved.clone();
        invalid_settings["alarmCustomAudio"]["id"] = "../secret.wav".into();
        let invalid = serde_json::to_vec(&serde_json::json!({ "expected": saved, "settings": invalid_settings })).unwrap();
        assert_eq!(execute_app_settings(&mut connection, &Method::Post, &invalid).unwrap_err().0, 400);
        for field in ["payoutSound", "mysteryBountySound", "timerStartSound", "timerPauseSound"] {
            let mut invalid_settings = saved.clone();
            invalid_settings[field] = "bundled:../secret.wav".into();
            let invalid = serde_json::to_vec(&serde_json::json!({ "expected": saved, "settings": invalid_settings })).unwrap();
            assert_eq!(execute_app_settings(&mut connection, &Method::Post, &invalid).unwrap_err().0, 400);
        }
        for field in ["payoutCustomAudio", "mysteryBountyCustomAudio", "timerStartCustomAudio", "timerPauseCustomAudio"] {
            let mut invalid_settings = saved.clone();
            invalid_settings[field] = serde_json::json!({"id": "../secret.wav", "name": "bad.wav"});
            let invalid = serde_json::to_vec(&serde_json::json!({ "expected": saved, "settings": invalid_settings })).unwrap();
            assert_eq!(execute_app_settings(&mut connection, &Method::Post, &invalid).unwrap_err().0, 400);
        }
    }

    #[test]
    fn bundled_audio_routes_accept_safe_wav_and_mp3_names_only() {
        assert_eq!(viewer_asset("/audio/round-end.wav"), Some(("audio/round-end.wav", "audio/wav")));
        assert_eq!(viewer_asset("/audio/warning.mp3"), Some(("audio/warning.mp3", "audio/mpeg")));
        assert_eq!(
            viewer_asset(&decode_audio_path("/audio/default%20end%20of%20round.wav")),
            Some(("audio/default end of round.wav", "audio/wav")),
        );
        assert!(viewer_asset(&decode_audio_path("/audio/%2e%2e/secret.wav")).is_none());
        assert!(viewer_asset(&decode_audio_path("/audio/..%2fsecret.wav")).is_none());
        for path in ["/audio/../secret.wav", "/audio/.hidden.mp3", "/audio/file.js", "/audio/nested/file.wav"] {
            assert!(viewer_asset(path).is_none());
        }
    }

    #[test]
    fn manager_supports_conflict_checked_create_edit_activate_and_delete() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let template = execute_manager(
            &mut connection,
            "/api/tournaments/default",
            &Method::Get,
            &[],
        )
        .unwrap();
        let mut tournament: serde_json::Value = serde_json::from_slice(&template).unwrap();
        tournament["id"] = "remote".into();
        let create = serde_json::to_vec(&serde_json::json!({
            "changes": [{ "kind": "create", "tournament": tournament }],
            "activeChange": null
        }))
        .unwrap();
        execute_manager(&mut connection, "/api/tournaments", &Method::Post, &create).unwrap();
        assert_eq!(
            execute_manager(&mut connection, "/api/tournaments", &Method::Post, &create)
                .unwrap_err()
                .0,
            409
        );

        let data = execute_manager(&mut connection, "/api/tournaments", &Method::Get, &[]).unwrap();
        let data: serde_json::Value = serde_json::from_slice(&data).unwrap();
        let expected = data["tournaments"][0].clone();
        let mut updated = expected.clone();
        updated["name"] = "Edited remotely".into();
        updated["mysteryBountyEnabled"] = true.into();
        updated["mysteryBountyTrigger"] = "inMoney".into();
        updated["mysteryBountyMin"] = 10.into();
        updated["mysteryBountyMax"] = 100.into();
        updated["mysteryBountySkew"] = serde_json::json!(1.1);
        let edit = serde_json::to_vec(&serde_json::json!({
            "changes": [{ "kind": "update", "expected": expected, "tournament": updated }],
            "activeChange": { "expected": null, "value": "remote" }
        }))
        .unwrap();
        let saved =
            execute_manager(&mut connection, "/api/tournaments", &Method::Post, &edit).unwrap();
        let saved: serde_json::Value = serde_json::from_slice(&saved).unwrap();
        assert_eq!(saved["activeTournamentId"], "remote");
        assert_eq!(saved["tournaments"][0]["name"], "Edited remotely");
        assert_eq!(saved["tournaments"][0]["mysteryBountyTrigger"], "inMoney");
        assert_eq!(saved["tournaments"][0]["mysteryBountyMin"], 10.0);
        assert_eq!(saved["tournaments"][0]["mysteryBountyMax"], 100.0);
        assert_eq!(saved["tournaments"][0]["mysteryBountySkew"], 1.1);
        assert_eq!(
            execute_manager(&mut connection, "/api/tournaments", &Method::Post, &edit)
                .unwrap_err()
                .0,
            409
        );

        let delete = serde_json::to_vec(&serde_json::json!({
            "changes": [{ "kind": "delete", "expected": saved["tournaments"][0] }],
            "activeChange": { "expected": "remote", "value": null }
        }))
        .unwrap();
        let saved =
            execute_manager(&mut connection, "/api/tournaments", &Method::Post, &delete).unwrap();
        let saved: serde_json::Value = serde_json::from_slice(&saved).unwrap();
        assert!(saved["tournaments"].as_array().unwrap().is_empty());
        assert!(saved["activeTournamentId"].is_null());
        assert_eq!(
            execute_manager(
                &mut connection,
                "/api/tournaments/default",
                &Method::Post,
                &[]
            )
            .unwrap_err()
            .0,
            405
        );
    }

    #[test]
    fn tournament_query_ids_are_decoded_and_unambiguous() {
        assert_eq!(requested_tournament("/api/timer").unwrap(), None);
        assert_eq!(
            requested_tournament("/api/timer?tournament=one%2Ftwo%20three").unwrap(),
            Some("one/two three".into())
        );
        assert!(requested_tournament("/api/timer?tournament=").is_err());
        assert!(requested_tournament("/api/timer?tournament=one&tournament=two").is_err());
    }

    #[test]
    fn scoped_viewer_and_director_target_an_inactive_tournament() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let initial = fixture_data();
        let active = &initial.tournaments[0];
        let mut other: Tournament =
            serde_json::from_value(serde_json::to_value(active).unwrap()).unwrap();
        other.id = "other".into();
        other.name = "Other tournament".into();
        storage::apply_changes(
            &mut connection,
            &[
                storage::TournamentChange::Create {
                    tournament: serde_json::from_value(serde_json::to_value(active).unwrap())
                        .unwrap(),
                },
                storage::TournamentChange::Create { tournament: other },
            ],
            Some(&storage::ActiveTournamentChange {
                expected: None,
                value: Some(active.id.clone()),
            }),
        )
        .unwrap();

        let data = storage::load(&mut connection).unwrap();
        assert_eq!(
            viewer_snapshot(data, 0.0, Some("other")).unwrap().name,
            "Other tournament"
        );
        let data = storage::load(&mut connection).unwrap();
        assert!(viewer_snapshot(data, 0.0, Some("missing")).is_none());
        let response = execute_director(&mut connection, &Method::Get, &[], Some("other")).unwrap();
        let response: serde_json::Value = serde_json::from_slice(&response).unwrap();
        assert_eq!(response["data"]["activeTournamentId"], "other");
        let expected = response["data"]["tournaments"][0].clone();
        let mut updated = expected.clone();
        updated["otherChipstack"] = 500.into();
        let body =
            serde_json::to_vec(&serde_json::json!({ "expected": expected, "tournament": updated }))
                .unwrap();
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, Some("missing"))
                .unwrap_err()
                .0,
            400
        );
        execute_director(&mut connection, &Method::Post, &body, Some("other")).unwrap();
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, Some("other"))
                .unwrap_err()
                .0,
            409
        );
        let saved = storage::load(&mut connection).unwrap();
        assert_eq!(
            saved.active_tournament_id.as_deref(),
            Some(active.id.as_str())
        );
        assert_eq!(
            saved
                .tournaments
                .iter()
                .find(|t| t.id == "other")
                .unwrap()
                .other_chipstack,
            500.0
        );
        storage::apply_changes(
            &mut connection,
            &[],
            Some(&storage::ActiveTournamentChange {
                expected: Some(active.id.clone()),
                value: None,
            }),
        )
        .unwrap();
        let response = execute_director(&mut connection, &Method::Get, &[], Some("other")).unwrap();
        let response: serde_json::Value = serde_json::from_slice(&response).unwrap();
        assert_eq!(response["data"]["tournaments"][0]["otherChipstack"], 500.0);
        let other: Tournament =
            serde_json::from_value(response["data"]["tournaments"][0].clone()).unwrap();
        storage::apply_changes(
            &mut connection,
            &[storage::TournamentChange::Delete { expected: other }],
            None,
        )
        .unwrap();
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, Some("other"))
                .unwrap_err()
                .0,
            409
        );
        let missing = execute_director(&mut connection, &Method::Get, &[], Some("other")).unwrap();
        let missing: serde_json::Value = serde_json::from_slice(&missing).unwrap();
        assert!(missing["data"]["activeTournamentId"].is_null());
        assert!(
            missing["data"]["tournaments"]
                .as_array()
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn payout_rounding_is_saved_validated_and_shared_with_viewers() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let initial = fixture_data();
        let mut expected = serde_json::to_value(&initial.tournaments[0]).unwrap();
        let id = expected["id"].as_str().unwrap().to_string();
        expected.as_object_mut().unwrap().remove("payoutRoundTo");
        let tournament: Tournament = serde_json::from_value(expected).unwrap();
        assert!(tournament.payout_round_to.is_none());
        let expected = serde_json::to_value(&tournament).unwrap();
        storage::apply_changes(
            &mut connection,
            &[storage::TournamentChange::Create { tournament }],
            Some(&storage::ActiveTournamentChange { expected: None, value: Some(id.clone()) }),
        ).unwrap();

        for value in [0.0, -1.0, 0.001] {
            let mut invalid = expected.clone();
            invalid["payoutRoundTo"] = value.into();
            let body = serde_json::to_vec(&serde_json::json!({ "expected": expected, "tournament": invalid })).unwrap();
            assert_eq!(execute_director(&mut connection, &Method::Post, &body, None).unwrap_err().0, 400);
        }
        let mut updated = expected.clone();
        updated["payoutRoundTo"] = 5.0.into();
        let body = serde_json::to_vec(&serde_json::json!({ "expected": expected, "tournament": updated })).unwrap();
        let saved: serde_json::Value = serde_json::from_slice(
            &execute_director(&mut connection, &Method::Post, &body, None).unwrap(),
        ).unwrap();
        assert_eq!(saved["data"]["tournaments"][0]["payoutRoundTo"], 5.0);
        let data = storage::load(&mut connection).unwrap();
        let snapshot = serde_json::to_value(viewer_snapshot(data, 0.0, Some(&id)).unwrap()).unwrap();
        assert_eq!(snapshot["payoutRoundTo"], 5.0);

        let mut locked = saved["data"]["tournaments"][0].clone();
        locked["allowPayoutOverride"] = false.into();
        let mut changed = locked.clone();
        changed["payoutRoundTo"] = 10.0.into();
        let update: DirectorUpdate = serde_json::from_value(serde_json::json!({
            "expected": locked, "tournament": changed
        })).unwrap();
        assert!(validate_director_update(&update).is_err());
    }

    #[test]
    fn director_updates_are_conflict_checked_and_limited_to_controls() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let initial = fixture_data();
        let expected = serde_json::to_value(&initial.tournaments[0]).unwrap();
        let tournament: Tournament = serde_json::from_value(expected.clone()).unwrap();
        let id = tournament.id.clone();
        storage::apply_changes(
            &mut connection,
            &[storage::TournamentChange::Create { tournament }],
            Some(&storage::ActiveTournamentChange {
                expected: None,
                value: Some(id),
            }),
        )
        .unwrap();

        let mut updated = expected.clone();
        updated["otherChipstack"] = 500.into();
        let body =
            serde_json::to_vec(&serde_json::json!({ "expected": expected, "tournament": updated }))
                .unwrap();
        let result = execute_director(&mut connection, &Method::Post, &body, None).unwrap();
        let saved: serde_json::Value = serde_json::from_slice(&result).unwrap();
        assert_eq!(saved["data"]["tournaments"][0]["otherChipstack"], 500.0);
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, None)
                .unwrap_err()
                .0,
            409
        );

        let current = saved["data"]["tournaments"][0].clone();
        let mut changed_name = current.clone();
        changed_name["name"] = "Not a control".into();
        let body = serde_json::to_vec(
            &serde_json::json!({ "expected": current, "tournament": changed_name }),
        )
        .unwrap();
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, None)
                .unwrap_err()
                .0,
            400
        );
        assert_eq!(
            storage::load(&mut connection).unwrap().tournaments[0].name,
            initial.tournaments[0].name
        );
        let current = saved["data"]["tournaments"][0].clone();
        let id = current["id"].as_str().unwrap().to_string();
        storage::apply_changes(
            &mut connection,
            &[],
            Some(&storage::ActiveTournamentChange {
                expected: Some(id),
                value: None,
            }),
        )
        .unwrap();
        let mut next = current.clone();
        next["otherChipstack"] = 600.into();
        let body =
            serde_json::to_vec(&serde_json::json!({ "expected": current, "tournament": next }))
                .unwrap();
        assert_eq!(
            execute_director(&mut connection, &Method::Post, &body, None)
                .unwrap_err()
                .0,
            409
        );
        assert_eq!(
            storage::load(&mut connection).unwrap().tournaments[0].other_chipstack,
            500.0
        );
    }

    #[test]
    fn bounty_settings_and_entries_round_trip_through_director_and_viewer() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let mut tournament = fixture_data().tournaments.remove(0);
        let mut old = serde_json::to_value(&tournament).unwrap();
        for field in ["bountiesEnabled", "bountyMandatory", "bountyCost", "bounties", "mysteryBountyEnabled", "mysteryBountyTrigger", "mysteryBountyLevel", "mysteryBountyPlayers", "mysteryBountyMin", "mysteryBountyMax", "mysteryBountySkew", "mysteryBountyPayouts"] {
            old.as_object_mut().unwrap().remove(field);
        }
        let old: Tournament = serde_json::from_value(old).unwrap();
        assert!(!old.bounties_enabled);
        assert!(!old.bounty_mandatory);
        assert!(old.bounty_cost.is_none());
        assert!(old.bounties.is_empty());
        assert!(!old.mystery_bounty_enabled);
        assert!(old.mystery_bounty_trigger.is_none());
        assert!(old.mystery_bounty_level.is_none());
        assert!(old.mystery_bounty_players.is_none());
        assert_eq!(old.mystery_bounty_min, 0.0);
        assert_eq!(old.mystery_bounty_max, 0.0);
        assert_eq!(old.mystery_bounty_skew, 0.0);
        assert!(old.mystery_bounty_payouts.is_none());
        tournament.bounties_enabled = true;
        tournament.bounty_cost = Some(7.5);
        tournament.mystery_bounty_enabled = true;
        tournament.mystery_bounty_trigger = Some("players".to_string());
        tournament.mystery_bounty_level = Some(4);
        tournament.mystery_bounty_players = Some(12);
        tournament.mystery_bounty_min = 10.0;
        tournament.mystery_bounty_max = 100.0;
        tournament.mystery_bounty_skew = 1.1;
        let id = tournament.id.clone();
        storage::apply_changes(
            &mut connection,
            &[storage::TournamentChange::Create { tournament }],
            Some(&storage::ActiveTournamentChange { expected: None, value: Some(id.clone()) }),
        ).unwrap();
        let initial: serde_json::Value = serde_json::from_slice(
            &execute_director(&mut connection, &Method::Get, &[], Some(&id)).unwrap()
        ).unwrap();
        let expected = initial["data"]["tournaments"][0].clone();
        for field in ["mysteryBountyMin", "mysteryBountyMax", "mysteryBountySkew"] {
            let mut invalid_tournament = expected.clone();
            invalid_tournament[field] = 2.into();
            let body = serde_json::to_vec(&serde_json::json!({
                "expected": expected, "tournament": invalid_tournament
            })).unwrap();
            assert_eq!(execute_director(&mut connection, &Method::Post, &body, Some(&id)).unwrap_err().0, 400);
        }
        let mut changed = expected.clone();
        changed["bounties"] = serde_json::json!([{"name": "Unnamed", "timestamp": 123}]);
        changed["mysteryBountyPayouts"] = serde_json::json!([3.5, 4.0]);
        changed["timerGeneration"] = 7.into();
        let body = serde_json::to_vec(&serde_json::json!({
            "expected": expected, "tournament": changed
        })).unwrap();
        execute_director(&mut connection, &Method::Post, &body, Some(&id)).unwrap();
        let mut data = storage::load(&mut connection).unwrap();
        let saved = &data.tournaments[0];
        assert!(saved.mystery_bounty_enabled);
        assert_eq!(saved.mystery_bounty_trigger.as_deref(), Some("players"));
        assert_eq!(saved.mystery_bounty_level, Some(4));
        assert_eq!(saved.mystery_bounty_players, Some(12));
        assert_eq!(saved.mystery_bounty_min, 10.0);
        assert_eq!(saved.mystery_bounty_max, 100.0);
        assert_eq!(saved.mystery_bounty_skew, 1.1);
        assert_eq!(saved.timer_generation, 7);
        assert_eq!(saved.mystery_bounty_payouts.as_deref(), Some([3.5, 4.0].as_slice()));
        data.tournaments[0].bustouts = serde_json::from_value(serde_json::json!([
            {"name": "Winner", "timestamp": 125, "place": 1, "payout": 175.5, "timerGeneration": 7},
            {"name": "Knocked out", "timestamp": 124, "place": 3, "payout": 35},
            {"name": "Trigger knockout", "timestamp": 123, "place": 4, "payout": 0}
        ])).unwrap();
        let snapshot = serde_json::to_value(viewer_snapshot(data, 0.0, Some(&id)).unwrap()).unwrap();
        assert_eq!(snapshot["bountiesEnabled"], true);
        assert_eq!(snapshot["bountyMandatory"], false);
        assert_eq!(snapshot["bountyCost"], 7.5);
        assert_eq!(snapshot["bountyCount"], 1);
        assert_eq!(snapshot["timerGeneration"], 7);
        assert_eq!(snapshot["mysteryBountyEnabled"], true);
        assert_eq!(snapshot["mysteryBountyTrigger"], "players");
        assert_eq!(snapshot["mysteryBountyLevel"], 4);
        assert_eq!(snapshot["mysteryBountyPlayers"], 12);
        assert!(snapshot.get("bounties").is_none());
        assert!(snapshot.get("bustouts").is_none());
        assert!(snapshot.get("mysteryBountyPayouts").is_none());
        assert_eq!(snapshot["revealedMysteryBounties"], serde_json::json!([
            {"place": 3, "timestamp": 124, "amount": 4.0}
        ]));
        assert_eq!(snapshot["revealedPrizePayouts"], serde_json::json!([
            {"playerName": "Trigger knockout", "place": 4, "timestamp": 123, "amount": 0.0, "timerGeneration": 0},
            {"playerName": "Knocked out", "place": 3, "timestamp": 124, "amount": 35.0, "timerGeneration": 0},
            {"playerName": "Winner", "place": 1, "timestamp": 125, "amount": 175.5, "timerGeneration": 7}
        ]));
    }

    #[test]
    fn director_accepts_integer_participant_and_bustout_timestamps() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let initial = fixture_data();
        let expected = serde_json::to_value(&initial.tournaments[0]).unwrap();
        let id = initial.tournaments[0].id.clone();
        let tournament: Tournament = serde_json::from_value(expected.clone()).unwrap();
        storage::apply_changes(
            &mut connection,
            &[storage::TournamentChange::Create { tournament }],
            Some(&storage::ActiveTournamentChange {
                expected: None,
                value: Some(id),
            }),
        )
        .unwrap();

        let mut next = expected.clone();
        next["buyins"] = serde_json::json!([
            { "name": "Unnamed", "timestamp": 1234.5 },
            { "name": "Unnamed", "timestamp": 1234.5 },
            { "name": "Unnamed", "timestamp": 1234.5 }
        ]);
        let request = |expected: &serde_json::Value, tournament: &serde_json::Value| {
            serde_json::to_vec(
                &serde_json::json!({ "expected": expected, "tournament": tournament }),
            )
            .unwrap()
        };
        assert_eq!(
            execute_director(
                &mut connection,
                &Method::Post,
                &request(&expected, &next),
                None
            )
            .unwrap_err()
            .0,
            400
        );
        for participant in next["buyins"].as_array_mut().unwrap() {
            participant["timestamp"] = 1235.into();
        }
        let saved = execute_director(
            &mut connection,
            &Method::Post,
            &request(&expected, &next),
            None,
        )
        .unwrap();
        let saved: serde_json::Value = serde_json::from_slice(&saved).unwrap();
        let expected = &saved["data"]["tournaments"][0];
        let mut next = expected.clone();
        next["bustouts"] = serde_json::json!([{
            "name": "Unnamed", "timestamp": 1236,
            "blinds": {"smallBlind": 25, "bigBlind": 50, "ante": 0}, "blindLevel": 2,
            "elapsedSeconds": 0, "place": 3, "pointsEarned": null, "payout": null
        }]);
        execute_director(
            &mut connection,
            &Method::Post,
            &request(expected, &next),
            None,
        )
        .unwrap();
        let stored = storage::load(&mut connection).unwrap();
        assert_eq!(stored.tournaments[0].buyins.len(), 3);
        assert_eq!(stored.tournaments[0].bustouts.len(), 1);
        assert_eq!(stored.tournaments[0].bustouts[0].timestamp, 1236);
        assert_eq!(stored.tournaments[0].bustouts[0].blind_level, Some(2));
    }

    #[test]
    fn director_validates_named_player_tracking_records() {
        let initial = fixture_data();
        let expected = serde_json::to_value(&initial.tournaments[0]).unwrap();
        let mut tracked = expected.clone();
        tracked["playerTracking"] = true.into();
        tracked["buyins"] = serde_json::json!([
            {
                "playerId": "player-alex-1",
                "name": "Alex",
                "timestamp": 1235,
                "tableNumber": 1,
                "seatNumber": 4
            }
        ]);
        let update = DirectorUpdate {
            expected: serde_json::from_value(expected.clone()).unwrap(),
            tournament: serde_json::from_value(tracked).unwrap(),
        };
        assert!(validate_director_update(&update).is_ok());

        let mut same_name = serde_json::to_value(&update.tournament).unwrap();
        same_name["buyins"] = serde_json::json!([
            {"playerId": "player-alex-1", "name": "Anonymous", "timestamp": 1},
            {"playerId": "player-alex-2", "name": "Anonymous", "timestamp": 2}
        ]);
        let same_name_update = DirectorUpdate {
            expected: update.expected,
            tournament: serde_json::from_value(same_name).unwrap(),
        };
        assert!(validate_director_update(&same_name_update).is_ok());

        let mut duplicate_id = serde_json::to_value(&same_name_update.tournament).unwrap();
        duplicate_id["buyins"][1]["playerId"] = "player-alex-1".into();
        let duplicate_id_update = DirectorUpdate {
            expected: same_name_update.expected,
            tournament: serde_json::from_value(duplicate_id).unwrap(),
        };
        assert_eq!(
            validate_director_update(&duplicate_id_update).unwrap_err(),
            "Player IDs must be unique."
        );
    }

    #[test]
    fn director_requests_require_a_local_host_and_same_origin_json() {
        let server = Server::http((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = std::thread::spawn(move || {
            for _ in 0..5 {
                let request = server.recv().unwrap();
                handle_director_request(request, address.port(), |_, _| Ok(b"{}".to_vec()));
            }
        });
        fn request(address: std::net::SocketAddr, method: &str, host: &str, extra: &str) -> String {
            let mut stream = TcpStream::connect(address).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            write!(stream, "{method} /api/td HTTP/1.1\r\nHost: {host}\r\n{extra}Connection: close\r\nContent-Length: 0\r\n\r\n").unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        }
        let host = format!("127.0.0.1:{}", address.port());
        assert!(request(address, "GET", &host, "").starts_with("HTTP/1.1 200"));
        assert!(
            request(
                address,
                "GET",
                &format!("attacker.test:{}", address.port()),
                ""
            )
            .starts_with("HTTP/1.1 403")
        );
        assert!(
            request(
                address,
                "POST",
                &host,
                "Origin: http://attacker.test\r\nContent-Type: application/json\r\n"
            )
            .starts_with("HTTP/1.1 403")
        );
        assert!(
            request(
                address,
                "POST",
                &host,
                &format!("Origin: http://{host}\r\nContent-Type: text/plain\r\n")
            )
            .starts_with("HTTP/1.1 403")
        );
        assert!(
            request(
                address,
                "POST",
                &host,
                &format!("Origin: http://{host}\r\nContent-Type: application/json\r\n")
            )
            .starts_with("HTTP/1.1 200")
        );
        worker.join().unwrap();
    }

    #[test]
    fn director_page_is_routable() {
        assert_eq!(viewer_asset("/app").unwrap().0, "app.html");
        assert_eq!(viewer_asset("/app/").unwrap().0, "app.html");
        assert_eq!(viewer_asset("/react.svg").unwrap().1, "image/svg+xml");
        assert_eq!(
            viewer_asset("/tournament/abc").unwrap().0,
            "network-viewer.html"
        );
        assert_eq!(
            viewer_asset("/tournament/abc/").unwrap().0,
            "network-viewer.html"
        );
        assert_eq!(viewer_asset("/tournament/abc/td").unwrap().0, "td.html");
        assert_eq!(viewer_asset("/tournament/abc/td/").unwrap().0, "td.html");
        assert!(viewer_asset("/tournament/abc/other").is_none());
        assert!(viewer_asset("/tournament/../td").is_none());
        assert_eq!(viewer_asset("/tournaments").unwrap().0, "tournaments.html");
        assert_eq!(viewer_asset("/tournaments/").unwrap().0, "tournaments.html");
        assert_eq!(viewer_asset("/tournament-print.html").unwrap().0, "tournament-print.html");
    }

    #[test]
    fn root_redirects_to_app_and_legacy_routes_are_not_served() {
        let server = Server::http((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = std::thread::spawn(move || {
            for _ in 0..10 {
                let request = server.recv().unwrap();
                handle_request(
                    request,
                    |_| panic!("unexpected timer request"),
                    |path| match path {
                        "app.html" => Some(b"app entry".to_vec()),
                        "network-viewer.html" => Some(b"viewer entry".to_vec()),
                        _ => None,
                    },
                );
            }
        });
        let request = |method: &str, path: &str, host: &str| {
            let mut stream = TcpStream::connect(address).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            write!(
                stream,
                "{method} {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n"
            )
            .unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        };
        for (path, host) in [
            ("/", "192.168.1.25:60884"),
            ("/?source=link", "localhost:12345"),
            ("/?tournament=old-id", "localhost"),
        ] {
            let redirect = request("GET", path, host);
            assert!(redirect.starts_with("HTTP/1.1 302"));
            assert!(
                redirect
                    .to_ascii_lowercase()
                    .contains("\r\nlocation: /app\r\n")
            );
        }
        for path in ["/viewer", "/viewer/", "/td", "/td/?tournament=old-id"] {
            assert!(request("GET", path, "localhost").starts_with("HTTP/1.1 404"));
        }
        assert!(request("GET", "/app", "localhost").contains("app entry"));
        assert!(request("GET", "/missing", "localhost").starts_with("HTTP/1.1 404"));
        assert!(request("POST", "/", "localhost").starts_with("HTTP/1.1 405"));
        worker.join().unwrap();
    }

    #[test]
    fn director_volume_checks_saved_settings_and_preserves_other_fields() {
        let mut connection = storage::open(std::path::Path::new(":memory:")).unwrap();
        let body = br#"{"expected":null,"volume":0.8}"#;
        let saved = execute_director_settings(&mut connection, &Method::Post, body).unwrap();
        let settings: serde_json::Value = serde_json::from_slice(&saved).unwrap();
        assert_eq!(settings["volume"], 0.8);
        assert_eq!(settings["alarmSound"], "triple-ding");
        assert_eq!(
            execute_director_settings(&mut connection, &Method::Post, body)
                .unwrap_err()
                .0,
            409
        );
        let bad =
            serde_json::to_vec(&serde_json::json!({ "expected": settings, "volume": 2 })).unwrap();
        assert_eq!(
            execute_director_settings(&mut connection, &Method::Post, &bad)
                .unwrap_err()
                .0,
            400
        );
        assert_eq!(
            storage::load(&mut connection)
                .unwrap()
                .timer_settings
                .unwrap()
                .volume,
            0.8
        );
    }

    #[test]
    fn snapshot_exposes_only_active_timer_and_uses_host_clock() {
        let mut data = fixture_data();
        data.tournaments[0].timer_elapsed_ms = Some(2_000.0);
        data.tournaments[0].timer_started_at = Some(10_000.0);
        data.tournaments[0].timer_is_running = true;
        data.tournaments[0]
            .buyins
            .push(crate::TournamentParticipant {
                player_id: Some("private-player".to_string()),
                name: "private participant".to_string(),
                timestamp: 123,
                table_number: None,
                seat_number: None,
                seat_locked: false,
            });
        let snapshot = viewer_snapshot(data, 13_000.0, None).unwrap();
        assert_eq!(snapshot.elapsed_ms, 5_000.0);
        assert!(snapshot.running);
        let json = serde_json::to_value(snapshot).unwrap();
        let fields = json.as_object().unwrap();
        assert_eq!(fields["buyinCount"], 1);
        assert!(!fields["chips"].as_array().unwrap().is_empty());
        assert!(!fields.contains_key("buyins"));
        assert!(!json.to_string().contains("private participant"));
        assert!(!json.to_string().contains("timestamp"));

        let mut data = fixture_data();
        data.tournaments[0].timer_elapsed_ms = Some(2_000.0);
        data.tournaments[0].timer_started_at = Some(10_000.0);
        data.tournaments[0].timer_is_running = false;
        let snapshot = viewer_snapshot(data, 13_000.0, None).unwrap();
        assert_eq!(snapshot.elapsed_ms, 2_000.0);
        assert!(!snapshot.running);

        let mut data = fixture_data();
        data.active_tournament_id = None;
        assert!(viewer_snapshot(data, 13_000.0, None).is_none());
    }

    #[test]
    fn viewer_snapshot_includes_audio_configuration_without_desktop_volume() {
        let mut data = fixture_data();
        data.timer_settings = Some(
            serde_json::from_value(serde_json::json!({
                "alarmSound": "custom",
                "alarmCustomAudio": {
                    "id": "0123456789abcdef0123456789abcdef.wav",
                    "name": "bell.wav"
                },
                "volume": 0.1,
                "spokenAnnouncementEnabled": false,
                "announcementVoice": "local:voice",
                "countdownWarningSeconds": 30,
                "countdownWarningSound": "custom",
                "countdownWarningCustomAudio": {
                    "id": "0123456789abcdef0123456789abcdef.mp3",
                    "name": "warning.mp3"
                },
                "payoutSound": "custom",
                "payoutCustomAudio": {
                    "id": "0123456789abcdef0123456789abcdef.wav", "name": "prize.wav"
                },
                "payoutSpeechEnabled": true,
                "mysteryBountySound": "bundled:bounty.mp3",
                "mysteryBountySpeechEnabled": true,
                "timerStartSound": "bundled:start.wav",
                "timerPauseSound": "custom",
                "timerPauseCustomAudio": {
                    "id": "0123456789abcdef0123456789abcdef.mp3", "name": "pause.mp3"
                }
            }))
            .unwrap(),
        );
        let snapshot = serde_json::to_value(viewer_response(data, 13_000.0, None)).unwrap();
        let audio = &snapshot["audioSettings"];
        assert_eq!(audio["alarmSound"], "custom");
        assert_eq!(audio["alarmCustomAudio"]["name"], "bell.wav");
        assert_eq!(audio["spokenAnnouncementEnabled"], false);
        assert_eq!(audio["announcementVoice"], "local:voice");
        assert_eq!(audio["countdownWarningSeconds"], 30);
        assert_eq!(audio["countdownWarningSound"], "custom");
        assert_eq!(audio["countdownWarningCustomAudio"]["name"], "warning.mp3");
        assert_eq!(audio["payoutSound"], "custom");
        assert_eq!(audio["payoutCustomAudio"]["name"], "prize.wav");
        assert_eq!(audio["payoutSpeechEnabled"], true);
        assert_eq!(audio["mysteryBountySound"], "bundled:bounty.mp3");
        assert_eq!(audio["mysteryBountySpeechEnabled"], true);
        assert_eq!(audio["timerStartSound"], "bundled:start.wav");
        assert_eq!(audio["timerPauseCustomAudio"]["name"], "pause.mp3");
        assert!(audio.get("volume").is_none());
    }

    #[test]
    fn http_server_only_serves_read_only_viewer_routes() {
        let server = Server::http((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = std::thread::spawn(move || {
            for index in 0..15 {
                let request = server.recv().unwrap();
                handle_request(
                    request,
                    |id| match index {
                        6 => Ok(viewer_response(fixture_data(), 13_000.0, None)),
                        7 => {
                            let mut data = fixture_data();
                            data.active_tournament_id = None;
                            data.timer_settings = Some(
                                serde_json::from_value(serde_json::json!({
                                    "showNetworkViewerQr": false
                                }))
                                .unwrap(),
                            );
                            Ok(viewer_response(data, 13_000.0, None))
                        }
                        9 => {
                            let mut data = fixture_data();
                            data.active_tournament_id = None;
                            Ok(viewer_response(data, 13_000.0, id))
                        }
                        _ => Err("private file path".to_string()),
                    },
                    |path| match path {
                        "network-viewer.html" => Some(b"viewer entry".to_vec()),
                        "td.html" => Some(b"director entry".to_vec()),
                        "tournaments.html" => Some(b"manager entry".to_vec()),
                        "favicon.ico" => Some(b"icon".to_vec()),
                        "assets/viewer-abc.js" | "assets/viewer-abc.css" | "qr-buymecoffee.png" => {
                            Some(Vec::new())
                        }
                        _ => None,
                    },
                );
            }
        });
        fn request(address: std::net::SocketAddr, method: &str, path: &str) -> String {
            let mut stream = TcpStream::connect(address).unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            write!(
                stream,
                "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n"
            )
            .unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        }
        let html = request(address, "GET", "/tournament/example");
        assert!(html.starts_with("HTTP/1.1 200"));
        assert!(html.contains("viewer entry"));
        assert!(
            html.to_ascii_lowercase()
                .contains("cache-control: no-store")
        );
        assert!(request(address, "GET", "/assets/viewer-abc.js").starts_with("HTTP/1.1 200"));
        assert!(request(address, "GET", "/assets/viewer-abc.css").starts_with("HTTP/1.1 200"));
        assert!(request(address, "GET", "/qr-buymecoffee.png").starts_with("HTTP/1.1 200"));
        assert!(request(address, "POST", "/api/timer").starts_with("HTTP/1.1 405"));
        assert!(request(address, "GET", "/assets/../settings.json").starts_with("HTTP/1.1 404"));
        let success = request(address, "GET", "/api/timer");
        assert!(success.starts_with("HTTP/1.1 200"));
        assert!(success.contains("\"name\":\"DinkyDonk Default Tournament\""));
        assert!(success.contains("\"showNetworkViewerQr\":true"));
        assert!(!success.contains("buyins"));
        let empty = request(address, "GET", "/api/timer");
        assert!(empty.starts_with("HTTP/1.1 200"));
        assert!(empty.contains("\"tournament\":null"));
        assert!(empty.contains("\"showNetworkViewerQr\":false"));
        let error = request(address, "GET", "/api/timer");
        assert!(error.starts_with("HTTP/1.1 500"));
        assert!(!error.contains("private file path"));
        let scoped = request(
            address,
            "GET",
            &format!("/api/timer?tournament={}", crate::DEFAULT_TOURNAMENT_ID),
        );
        assert!(scoped.starts_with("HTTP/1.1 200"));
        assert!(scoped.contains("\"name\":\"DinkyDonk Default Tournament\""));
        assert!(
            request(address, "GET", "/api/timer?tournament=one&tournament=two")
                .starts_with("HTTP/1.1 400")
        );
        let icon = request(address, "GET", "/favicon.ico");
        assert!(icon.starts_with("HTTP/1.1 200"));
        assert!(
            icon.to_ascii_lowercase()
                .contains("content-type: image/x-icon")
        );
        assert!(icon.ends_with("icon"));
        let scoped_viewer = request(address, "GET", "/tournament/example");
        assert!(scoped_viewer.starts_with("HTTP/1.1 200"));
        assert!(scoped_viewer.contains("viewer entry"));
        let scoped_director = request(address, "GET", "/tournament/example/td");
        assert!(scoped_director.starts_with("HTTP/1.1 200"));
        assert!(scoped_director.contains("director entry"));
        let manager = request(address, "GET", "/tournaments");
        assert!(manager.starts_with("HTTP/1.1 200"));
        assert!(manager.contains("manager entry"));
        worker.join().unwrap();
    }

    #[cfg(not(dev))]
    #[test]
    fn packaged_viewer_and_its_referenced_assets_are_embedded() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let assets = context.assets();
        for page in ["network-viewer.html", "td.html", "tournaments.html", "tournament-print.html", "app.html"] {
            let html = assets
                .get(&page.into())
                .expect("network HTML must be embedded");
            let html = std::str::from_utf8(&html).unwrap();
            assert!(html.contains("href=\"/favicon.ico\""));
            let paths: Vec<_> = html
                .split('"')
                .filter(|part| part.starts_with("/assets/"))
                .collect();
            assert!(paths.iter().any(|path| path.ends_with(".js")));
            assert!(paths.iter().any(|path| path.ends_with(".css")));
            for path in paths {
                let (asset, _) = viewer_asset(path).expect("network asset must be routable");
                assert!(assets.get(&asset.into()).is_some(), "missing {asset}");
            }
        }
        for path in [
            "/logo.png",
            "/Poker%20Table.png",
            "/qr-homepage.png",
            "/qr-buymecoffee.png",
            "/favicon.ico",
            "/tauri.svg",
            "/react.svg",
            "/vite.svg",
        ] {
            let (asset, _) = viewer_asset(path).expect("viewer asset must be routable");
            assert!(assets.get(&asset.into()).is_some(), "missing {asset}");
            assert!(
                assets
                    .iter()
                    .any(|(key, _)| key.trim_start_matches('/') == asset)
            );
        }
    }
}
