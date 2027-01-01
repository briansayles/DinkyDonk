// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of DinkyDonk, free software licensed under the GNU Affero
// General Public License, version 3 or (at your option) any later version.
// It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
// <https://www.gnu.org/licenses/agpl-3.0.html> for details.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{
    Mutex,
    mpsc::{self, Sender},
};
use tauri::{Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;

mod network_viewer;
mod custom_audio;
mod custom_background_image;
mod storage;

const DEFAULT_TOURNAMENT_ID: &str = "3bd8977a-a9fb-4b68-a2fb-f4cc8cb199d2";

#[derive(Default)]
struct PersistenceLock(Mutex<()>);

struct KeepAwakeRequest {
    enabled: bool,
    response: Sender<Result<(), String>>,
}

struct KeepAwakeController {
    sender: Sender<KeepAwakeRequest>,
}

#[tauri::command]
fn set_keep_awake(
    enabled: bool,
    controller: State<'_, KeepAwakeController>,
) -> Result<(), String> {
    let (response_sender, response_receiver) = mpsc::channel();
    controller
        .sender
        .send(KeepAwakeRequest {
            enabled,
            response: response_sender,
        })
        .map_err(|error| format!("Could not update keep-awake state: {error}"))?;

    response_receiver
        .recv()
        .map_err(|error| format!("Could not receive keep-awake result: {error}"))?
}

#[cfg(windows)]
fn set_execution_state(enabled: bool) -> Result<(), String> {
    const ES_CONTINUOUS: u32 = 0x80000000;
    const ES_DISPLAY_REQUIRED: u32 = 0x00000002;
    const ES_SYSTEM_REQUIRED: u32 = 0x00000001;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetThreadExecutionState(execution_state: u32) -> u32;
    }

    let execution_state = if enabled {
        ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED
    } else {
        ES_CONTINUOUS
    };
    let result = unsafe { SetThreadExecutionState(execution_state) };

    if result == 0 {
        Err(format!(
            "Could not update Windows execution state: {}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn set_execution_state(_enabled: bool) -> Result<(), String> {
    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TournamentLevel {
    duration: Option<f64>,
    small_blind: Option<f64>,
    big_blind: Option<f64>,
    ante: Option<f64>,
    #[serde(default)]
    is_break: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TournamentChip {
    color: String,
    denomination: f64,
    #[serde(default)]
    available_quantity: Option<u32>,
    #[serde(default)]
    quantity_per_player: Option<u32>,
    #[serde(default)]
    edge_spot_color: Option<String>,
    #[serde(default)]
    edge_spot_quantity: Option<u32>,
    #[serde(default)]
    text_color: Option<String>
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TournamentParticipant {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    player_id: Option<String>,
    name: String,
    timestamp: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    table_number: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    seat_number: Option<u32>,
    #[serde(default)]
    seat_locked: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BustoutBlinds {
    small_blind: Option<f64>,
    big_blind: Option<f64>,
    ante: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TournamentBustout {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    player_id: Option<String>,
    name: String,
    timestamp: u64,
    #[serde(default)]
    blinds: Option<BustoutBlinds>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    blind_level: Option<u32>,
    #[serde(default)]
    elapsed_seconds: Option<u64>,
    #[serde(default)]
    place: Option<u32>,
    #[serde(default)]
    points_earned: Option<f64>,
    #[serde(default)]
    payout: Option<f64>,
    #[serde(default)]
    timer_generation: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tournament {
    id: String,
    name: String,
    #[serde(default)]
    player_tracking: bool,
    #[serde(default)]
    starting_chipstack: Option<f64>,
    #[serde(default)]
    rebuys_allowed: bool,
    #[serde(default)]
    addons_allowed: bool,
    #[serde(default)]
    bounties_enabled: bool,
    #[serde(default)]
    bounty_mandatory: bool,
    #[serde(default)]
    bounty_cost: Option<f64>,
    #[serde(default)]
    mystery_bounty_enabled: bool,
    #[serde(default)]
    mystery_bounty_trigger: Option<String>,
    #[serde(default)]
    mystery_bounty_level: Option<u32>,
    #[serde(default)]
    mystery_bounty_players: Option<u32>,
    #[serde(default)]
    mystery_bounty_min: f64,
    #[serde(default)]
    mystery_bounty_max: f64,
    #[serde(default)]
    mystery_bounty_skew: f64,
    #[serde(default)]
    mystery_bounty_payouts: Option<Vec<f64>>,
    #[serde(default)]
    mystery_bounty_error: Option<String>,
    #[serde(default)]
    mystery_bounty_notice: Option<String>,
    #[serde(default)]
    buyin_cost: Option<f64>,
    #[serde(default)]
    buyin_description: Option<String>,
    #[serde(default)]
    rebuy_cost: Option<f64>,
    #[serde(default)]
    rebuy_chipstack: Option<f64>,
    #[serde(default)]
    rebuy_description: Option<String>,
    #[serde(default)]
    addon_cost: Option<f64>,
    #[serde(default)]
    addon_chipstack: Option<f64>,
    #[serde(default)]
    addon_description: Option<String>,
    #[serde(default)]
    buyins: Vec<TournamentParticipant>,
    #[serde(default)]
    rebuys: Vec<TournamentParticipant>,
    #[serde(default)]
    addons: Vec<TournamentParticipant>,
    #[serde(default)]
    bounties: Vec<TournamentParticipant>,
    #[serde(default)]
    other_prize_pool: f64,
    #[serde(default)]
    other_chipstack: f64,
    #[serde(default)]
    bustouts: Vec<TournamentBustout>,
    #[serde(default = "default_bustouts_newest_first")]
    bustouts_newest_first: bool,
    #[serde(default)]
    payout_places: u32,
    #[serde(default)]
    payouts: Vec<f64>,
    #[serde(default)]
    payout_round_to: Option<f64>,
    #[serde(default = "default_percent_paid")]
    percent_paid: f64,
    #[serde(default = "default_payout_model")]
    payout_model: String,
    #[serde(default = "default_allow_payout_override")]
    allow_payout_override: bool,
    #[serde(default = "default_max_players_per_table")]
    max_players_per_table: u32,
    #[serde(default)]
    chips: Vec<TournamentChip>,
    levels: Vec<TournamentLevel>,
    #[serde(default)]
    timer_is_running: bool,
    #[serde(default)]
    timer_started_at: Option<f64>,
    #[serde(default)]
    timer_elapsed_ms: Option<f64>,
    #[serde(default)]
    timer_generation: u32,
}

fn default_percent_paid() -> f64 {
    20.0
}

fn default_bustouts_newest_first() -> bool {
    true
}

fn default_payout_model() -> String {
    "Standard".to_string()
}

fn default_allow_payout_override() -> bool {
    true
}

fn default_max_players_per_table() -> u32 {
    9
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TournamentData {
    tournaments: Vec<Tournament>,
    active_tournament_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct AppData {
    #[serde(default)]
    tournaments: Vec<Tournament>,
    #[serde(default)]
    active_tournament_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    timer_settings: Option<TimerSettings>,
}

fn default_tournament_structure() -> Tournament {
    let levels = [
        (1.0, 2.0),
        (2.0, 4.0),
        (3.0, 6.0),
        (4.0, 8.0),
        (5.0, 10.0),
        (8.0, 16.0),
        (10.0, 20.0),
        (15.0, 30.0),
        (20.0, 40.0),
        (30.0, 60.0),
        (40.0, 80.0),
        (50.0, 100.0),
        (75.0, 150.0),
        (100.0, 200.0),
        (150.0, 300.0),
        (200.0, 400.0),
        (300.0, 600.0),
        (400.0, 800.0),
        (500.0, 1000.0),
        (800.0, 1600.0),
        (1000.0, 2000.0),
        (1500.0, 3000.0),
        (2000.0, 4000.0),
        (3000.0, 6000.0),
        (4000.0, 8000.0),
        (5000.0, 10000.0),
        (8000.0, 16000.0),
    ]
    .into_iter()
    .map(|(small_blind, big_blind)| TournamentLevel {
        duration: Some(15.0),
        small_blind: Some(small_blind),
        big_blind: Some(big_blind),
        ante: Some(0.0),
        is_break: false,
    })
    .collect();
    let chips = vec![
        TournamentChip {
            color: "#ffffff".to_string(),
            text_color: Some("#000000".to_string()),
            edge_spot_color: Some("#000000".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 1.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
        TournamentChip {
            color: "#c62828".to_string(),
            text_color: Some("#ffffff".to_string()),
            edge_spot_color: Some("#ffffff".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 5.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
        TournamentChip {
            color: "#2e7d32".to_string(),
            text_color: Some("#ffffff".to_string()),
            edge_spot_color: Some("#ffffff".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 25.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
        TournamentChip {
            color: "#000000".to_string(),
            text_color: Some("#ffffff".to_string()),
            edge_spot_color: Some("#ffffff".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 100.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
        TournamentChip {
            color: "#1565c0".to_string(),
            text_color: Some("#ffffff".to_string()),
            edge_spot_color: Some("#ffffff".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 500.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
        TournamentChip {
            color: "#fdd835".to_string(),
            text_color: Some("#000000".to_string()),
            edge_spot_color: Some("#000000".to_string()),
            edge_spot_quantity: Some(6),
            denomination: 1000.0,
            available_quantity: None,
            quantity_per_player: Some(0),
        },
    ];
    Tournament {
        id: DEFAULT_TOURNAMENT_ID.to_string(),
        name: "DinkyDonk Default Tournament".to_string(),
        player_tracking: false,
        starting_chipstack: Some(500.0),
        rebuys_allowed: false,
        addons_allowed: false,
        bounties_enabled: false,
        bounty_mandatory: false,
        bounty_cost: None,
        mystery_bounty_enabled: false,
        mystery_bounty_trigger: None,
        mystery_bounty_level: None,
        mystery_bounty_players: None,
        mystery_bounty_min: 0.0,
        mystery_bounty_max: 0.0,
        mystery_bounty_skew: 0.0,
        mystery_bounty_payouts: None,
        mystery_bounty_error: None,
        mystery_bounty_notice: None,
        buyin_cost: Some(20.0),
        buyin_description: None,
        rebuy_cost: None,
        rebuy_chipstack: None,
        rebuy_description: None,
        addon_cost: None,
        addon_chipstack: None,
        addon_description: None,
        buyins: Vec::new(),
        rebuys: Vec::new(),
        addons: Vec::new(),
        bounties: Vec::new(),
        other_prize_pool: 0.0,
        other_chipstack: 0.0,
        bustouts: Vec::new(),
        bustouts_newest_first: true,
        payout_places: 0,
        payouts: Vec::new(),
        payout_round_to: None,
        percent_paid: default_percent_paid(),
        payout_model: default_payout_model(),
        allow_payout_override: default_allow_payout_override(),
        max_players_per_table: default_max_players_per_table(),
        chips,
        levels,
        timer_is_running: false,
        timer_started_at: None,
        timer_elapsed_ms: None,
        timer_generation: 0,
    }
}

#[cfg(test)]
fn default_tournament_data() -> TournamentData {
    let tournament = default_tournament_structure();
    TournamentData {
        active_tournament_id: Some(tournament.id.clone()),
        tournaments: vec![tournament],
    }
}

#[tauri::command]
fn get_default_tournament_structure() -> Tournament {
    default_tournament_structure()
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimerSettings {
    
    #[serde(default = "default_alarm_sound")]
    alarm_sound: String,
    #[serde(default)]
    alarm_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default = "default_volume")]
    volume: f64,
    #[serde(default = "default_spoken_announcement_enabled")]
    spoken_announcement_enabled: bool,
    #[serde(default)]
    announcement_voice: String,
    #[serde(default = "default_announcement_speed")]
    announcement_speed: f64,
    #[serde(default = "default_announcement")]
    announcement: String,
    #[serde(default = "default_countdown_warning_seconds")]
    countdown_warning_seconds: u32,
    #[serde(default = "default_countdown_warning_sound")]
    countdown_warning_sound: String,
    #[serde(default)]
    countdown_warning_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default = "default_countdown_warning_speech_enabled")]
    countdown_warning_speech_enabled: bool,
    #[serde(default = "default_countdown_warning_announcement")]
    countdown_warning_announcement: String,
    #[serde(default = "default_payout_sound")]
    payout_sound: String,
    #[serde(default)]
    payout_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default)]
    payout_speech_enabled: bool,
    #[serde(default = "default_payout_sound")]
    mystery_bounty_sound: String,
    #[serde(default)]
    mystery_bounty_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default)]
    mystery_bounty_speech_enabled: bool,
    #[serde(default = "default_timer_control_sound")]
    timer_start_sound: String,
    #[serde(default)]
    timer_start_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default = "default_timer_control_sound")]
    timer_pause_sound: String,
    #[serde(default)]
    timer_pause_custom_audio: Option<custom_audio::CustomAudio>,
    #[serde(default = "default_show_network_viewer_qr")]
    show_network_viewer_qr: bool,
    #[serde(default = "default_timer_background")]
    timer_background: String,
    #[serde(default = "default_timer_background_color")]
    timer_background_color: String,
    #[serde(default)]
    timer_background_image: Option<custom_background_image::CustomBackgroundImage>,
}

fn default_timer_background() -> String {
    "poker-table".to_string()
}

fn default_timer_background_color() -> String {
    "#35654d".to_string()
}

fn default_alarm_sound() -> String {
    "Hockey goal horn".to_string()
}

fn default_payout_sound() -> String {
    "single-ding".to_string()
}

fn default_timer_control_sound() -> String {
    "off".to_string()
}

fn default_volume() -> f64 {
    1.0
}

fn default_spoken_announcement_enabled() -> bool {
    true
}

fn default_announcement_speed() -> f64 {
    1.2
}

fn default_announcement() -> String {
    "The blinds are now {smallBlind} and {bigBlind}{antePhrase}".to_string()
}

fn default_countdown_warning_seconds() -> u32 {
    60
}

fn default_countdown_warning_sound() -> String {
    "Ding ding ding".to_string()
}

fn default_countdown_warning_speech_enabled() -> bool {
    true
}

fn default_countdown_warning_announcement() -> String {
    "{seconds} seconds remaining.".to_string()
}

fn default_show_network_viewer_qr() -> bool {
    true
}

fn read_app_data(app: &tauri::AppHandle) -> Result<AppData, String> {
    storage::load(&mut storage::open(&database_path(app)?)?)
}

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = app.path().app_local_data_dir()
        .map_err(|error| format!("Could not find local app data directory: {error}"))?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create local app data directory: {error}"))?;
    Ok(directory.join("DinkyDonk.sqlite3"))
}

#[tauri::command]
fn get_database_path(
    app: tauri::AppHandle,
) -> Result<String, String> {
    Ok(database_path(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
fn load_timer_settings(
    app: tauri::AppHandle,
    persistence: State<'_, PersistenceLock>,
) -> Result<Option<TimerSettings>, String> {
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    Ok(read_app_data(&app)?.timer_settings)
}

#[tauri::command(rename_all = "camelCase")]
fn save_timer_settings(
    app: tauri::AppHandle,
    expected: Option<TimerSettings>,
    settings: TimerSettings,
    persistence: State<'_, PersistenceLock>,
) -> Result<(), String> {
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    storage::update_timer_settings(
        &mut storage::open(&database_path(&app)?)?,
        &expected,
        &settings,
    )
}

#[tauri::command]
fn load_tournaments(
    app: tauri::AppHandle,
    persistence: State<'_, PersistenceLock>,
) -> Result<TournamentData, String> {
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    let data = read_app_data(&app)?;
    let active_tournament_id = data.active_tournament_id.filter(|active_id| {
        data.tournaments.iter().any(|tournament| tournament.id == *active_id)
    });
    Ok(TournamentData { tournaments: data.tournaments, active_tournament_id })
}

#[tauri::command(rename_all = "camelCase")]
fn apply_tournament_changes(
    app: tauri::AppHandle,
    changes: Vec<storage::TournamentChange>,
    active_change: Option<storage::ActiveTournamentChange>,
    persistence: State<'_, PersistenceLock>,
) -> Result<TournamentData, String> {
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    storage::apply_changes(
        &mut storage::open(&database_path(&app)?)?,
        &changes,
        active_change.as_ref(),
    )
}

fn apply_bustout_payouts(
    data: &mut AppData,
    expected_tournaments: &[Tournament],
    bustout_payouts: &[Vec<Option<f64>>],
) -> Result<bool, String> {
    if bustout_payouts.len() != expected_tournaments.len()
        || expected_tournaments.iter().zip(bustout_payouts).any(|(tournament, payouts)| {
            tournament.bustouts.len() != payouts.len()
                || payouts.iter().flatten().any(|payout| !payout.is_finite())
        })
    {
        return Err("Invalid bustout payouts.".to_string());
    }
    let current = serde_json::to_value(&data.tournaments)
        .map_err(|error| format!("Could not compare tournament data: {error}"))?;
    let expected = serde_json::to_value(expected_tournaments)
        .map_err(|error| format!("Could not compare tournament data: {error}"))?;
    if current != expected {
        return Ok(false);
    }
    for (tournament, payouts) in data.tournaments.iter_mut().zip(bustout_payouts) {
        for (bustout, payout) in tournament.bustouts.iter_mut().zip(payouts) {
            bustout.payout = *payout;
        }
    }
    Ok(true)
}

#[tauri::command(rename_all = "camelCase")]
fn reconcile_bustout_payouts(
    app: tauri::AppHandle,
    expected_tournaments: Vec<Tournament>,
    bustout_payouts: Vec<Vec<Option<f64>>>,
    persistence: State<'_, PersistenceLock>,
) -> Result<bool, String> {
    let _guard = persistence
        .0
        .lock()
        .map_err(|error| format!("Could not lock app data: {error}"))?;
    storage::reconcile(
        &mut storage::open(&database_path(&app)?)?,
        &expected_tournaments,
        &bustout_payouts,
    )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (keep_awake_sender, keep_awake_receiver) = mpsc::channel::<KeepAwakeRequest>();

    tauri::Builder::default()
        .manage(PersistenceLock::default())
        .manage(KeepAwakeController {
            sender: keep_awake_sender,
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .invoke_handler(tauri::generate_handler![
            set_keep_awake,
            get_database_path,
            get_default_tournament_structure,
            load_tournaments,
            apply_tournament_changes,
            reconcile_bustout_payouts,
            load_timer_settings,
            save_timer_settings,
            custom_audio::import_custom_audio,
            custom_audio::read_custom_audio,
            custom_background_image::import_custom_background_image,
            custom_background_image::read_custom_background_image,
            network_viewer::get_network_viewer_status,
            network_viewer::get_network_app_url
        ])
        .setup(move |app| {
            app.manage(network_viewer::start(app.handle().clone()));
            // init(app.app_handle());
            
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            
            #[cfg(all(target_os = "linux", debug_assertions, windows))]
            app.deep_link().register_all()?;

            app.deep_link().on_open_url(|event| {
                dbg!(event.urls());
            });

            #[cfg(desktop)]
            {
                let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?;
                let window = app.get_webview_window("main").ok_or_else(|| {
                    std::io::Error::new(
                        std::io::ErrorKind::NotFound,
                        "Could not find the main window to set its icon",
                    )
                })?;
                window.set_icon(icon)?;
            }

            std::thread::Builder::new()
                .name("keep-awake-controller".to_string())
                .spawn(move || {
                    while let Ok(request) = keep_awake_receiver.recv() {
                        let result = set_execution_state(request.enabled);
                        let _ = request.response.send(result);
                    }
                    let _ = set_execution_state(false);
                })
                .map_err(Box::<dyn std::error::Error>::from)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        AppData, DEFAULT_TOURNAMENT_ID, TimerSettings, default_timer_background,
        default_timer_background_color, default_tournament_data,
    };

    #[test]
    fn bustout_details_round_trip_and_old_records_load() {
        let json = serde_json::json!({
            "name": "Unnamed",
            "timestamp": 12345,
            "blinds": { "smallBlind": 50.0, "bigBlind": 100.0, "ante": 10.0 },
            "blindLevel": 2,
            "elapsedSeconds": 90,
            "place": 4,
            "pointsEarned": null,
            "payout": 35.0,
            "timerGeneration": 2
        });
        let bustout: super::TournamentBustout = serde_json::from_value(json.clone()).unwrap();
        assert_eq!(serde_json::to_value(bustout).unwrap(), json);

        let old: super::TournamentBustout = serde_json::from_value(serde_json::json!({
            "name": "Unnamed", "timestamp": 100
        })).unwrap();
        let saved = serde_json::to_value(old).unwrap();
        assert_eq!(saved["timerGeneration"], 0);
        assert!(saved["blinds"].is_null());
        assert!(saved.get("blindLevel").is_none());
        assert!(saved["elapsedSeconds"].is_null());
        assert!(saved["place"].is_null());
        assert!(saved["pointsEarned"].is_null());
        assert!(saved["payout"].is_null());
    }

    #[test]
    fn payout_reconciliation_checks_saved_data_before_updating() {
        let mut data = AppData {
            tournaments: vec![super::default_tournament_structure()],
            active_tournament_id: Some(DEFAULT_TOURNAMENT_ID.to_string()),
            timer_settings: None,
        };
        data.tournaments[0].bustouts.push(serde_json::from_value(serde_json::json!({
            "name": "Unnamed", "timestamp": 1, "place": 2
        })).unwrap());
        let expected: Vec<super::Tournament> = serde_json::from_value(
            serde_json::to_value(&data.tournaments).unwrap()
        ).unwrap();
        assert!(super::apply_bustout_payouts(&mut data, &expected, &[vec![Some(25.0)]]).unwrap());
        assert_eq!(data.tournaments[0].bustouts[0].payout, Some(25.0));
        assert!(!super::apply_bustout_payouts(&mut data, &expected, &[vec![Some(50.0)]]).unwrap());
        assert_eq!(data.tournaments[0].bustouts[0].payout, Some(25.0));
        assert!(super::apply_bustout_payouts(&mut data, &expected, &[vec![]]).is_err());
    }

    #[test]
    fn app_data_round_trips_tournament_and_timer_settings_together() {
        let tournament_data = default_tournament_data();
        let data = AppData {
            tournaments: tournament_data.tournaments,
            active_tournament_id: tournament_data.active_tournament_id,
            timer_settings: Some(TimerSettings {
                alarm_sound: "triple-ding".to_string(),
                alarm_custom_audio: None,
                volume: 0.5,
                spoken_announcement_enabled: true,
                announcement_voice: String::new(),
                announcement_speed: 1.0,
                announcement: "Level changed.".to_string(),
                countdown_warning_seconds: 10,
                countdown_warning_sound: "single-ding".to_string(),
                countdown_warning_custom_audio: None,
                countdown_warning_speech_enabled: false,
                countdown_warning_announcement: "{seconds} seconds remaining.".to_string(),
                payout_sound: "single-ding".to_string(),
                payout_custom_audio: None,
                payout_speech_enabled: false,
                mystery_bounty_sound: "single-ding".to_string(),
                mystery_bounty_custom_audio: None,
                mystery_bounty_speech_enabled: false,
                timer_start_sound: "off".to_string(),
                timer_start_custom_audio: None,
                timer_pause_sound: "off".to_string(),
                timer_pause_custom_audio: None,
                show_network_viewer_qr: false,
                timer_background: default_timer_background(),
                timer_background_color: default_timer_background_color(),
                timer_background_image: None,
            }),
        };

        let json = serde_json::to_value(&data).unwrap();
        assert!(json["tournaments"].is_array());
        assert!(json["timerSettings"].is_object());
        assert_eq!(
            json["activeTournamentId"],
            DEFAULT_TOURNAMENT_ID
        );

        let loaded: AppData = serde_json::from_value(json).unwrap();
        assert_eq!(loaded.tournaments.len(), 1);
        assert_eq!(
            loaded.active_tournament_id.as_deref(),
            Some(DEFAULT_TOURNAMENT_ID)
        );
        let settings = loaded.timer_settings.unwrap();
        assert_eq!(settings.volume, 0.5);
        assert!(!settings.show_network_viewer_qr);
    }

    #[test]
    fn default_tournament_data_contains_the_starter_structure() {
        let data = default_tournament_data();
        let tournament = &data.tournaments[0];

        assert_eq!(
            data.active_tournament_id.as_deref(),
            Some(DEFAULT_TOURNAMENT_ID)
        );
        assert_eq!(tournament.name, "DinkyDonk Default Tournament");
        assert_eq!(tournament.starting_chipstack, Some(500.0));
        assert_eq!(tournament.buyin_cost, Some(20.0));
        assert!(!tournament.rebuys_allowed);
        assert!(!tournament.addons_allowed);
        assert_eq!(tournament.percent_paid, 20.0);
        assert_eq!(tournament.payout_model, "Standard");
        assert_eq!(tournament.max_players_per_table, 9);
        assert_eq!(
            tournament
                .chips
                .iter()
                .map(|chip| chip.denomination)
                .collect::<Vec<_>>(),
            vec![1.0, 5.0, 25.0, 100.0, 500.0, 1000.0]
        );
        assert_eq!(
            tournament
                .chips
                .iter()
                .map(|chip| (chip.denomination, chip.quantity_per_player))
                .collect::<Vec<_>>(),
            vec![
                (1.0, Some(0)),
                (5.0, Some(0)),
                (25.0, Some(0)),
                (100.0, Some(0)),
                (500.0, Some(0)),
                (1000.0, Some(0)),
            ]
        );
        assert_eq!(
            tournament
                .chips
                .iter()
                .map(|chip| (
                    chip.color.as_str(),
                    chip.text_color.as_deref(),
                    chip.edge_spot_color.as_deref(),
                ))
                .collect::<Vec<_>>(),
            vec![
                ("#ffffff", Some("#000000"), Some("#000000")),
                ("#c62828", Some("#ffffff"), Some("#ffffff")),
                ("#2e7d32", Some("#ffffff"), Some("#ffffff")),
                ("#000000", Some("#ffffff"), Some("#ffffff")),
                ("#1565c0", Some("#ffffff"), Some("#ffffff")),
                ("#fdd835", Some("#000000"), Some("#000000")),
            ]
        );
        assert_eq!(
            tournament
                .levels
                .iter()
                .map(|level| (
                    level.duration,
                    level.small_blind,
                    level.big_blind,
                    level.ante
                ))
                .collect::<Vec<_>>(),
            vec![
                (Some(15.0), Some(1.0), Some(2.0), Some(0.0)),
                (Some(15.0), Some(2.0), Some(4.0), Some(0.0)),
                (Some(15.0), Some(3.0), Some(6.0), Some(0.0)),
                (Some(15.0), Some(4.0), Some(8.0), Some(0.0)),
                (Some(15.0), Some(5.0), Some(10.0), Some(0.0)),
                (Some(15.0), Some(8.0), Some(16.0), Some(0.0)),
                (Some(15.0), Some(10.0), Some(20.0), Some(0.0)),
                (Some(15.0), Some(15.0), Some(30.0), Some(0.0)),
                (Some(15.0), Some(20.0), Some(40.0), Some(0.0)),
                (Some(15.0), Some(30.0), Some(60.0), Some(0.0)),
                (Some(15.0), Some(40.0), Some(80.0), Some(0.0)),
                (Some(15.0), Some(50.0), Some(100.0), Some(0.0)),
                (Some(15.0), Some(75.0), Some(150.0), Some(0.0)),
                (Some(15.0), Some(100.0), Some(200.0), Some(0.0)),
                (Some(15.0), Some(150.0), Some(300.0), Some(0.0)),
                (Some(15.0), Some(200.0), Some(400.0), Some(0.0)),
                (Some(15.0), Some(300.0), Some(600.0), Some(0.0)),
                (Some(15.0), Some(400.0), Some(800.0), Some(0.0)),
                (Some(15.0), Some(500.0), Some(1000.0), Some(0.0)),
                (Some(15.0), Some(800.0), Some(1600.0), Some(0.0)),
                (Some(15.0), Some(1000.0), Some(2000.0), Some(0.0)),
                (Some(15.0), Some(1500.0), Some(3000.0), Some(0.0)),
                (Some(15.0), Some(2000.0), Some(4000.0), Some(0.0)),
                (Some(15.0), Some(3000.0), Some(6000.0), Some(0.0)),
                (Some(15.0), Some(4000.0), Some(8000.0), Some(0.0)),
                (Some(15.0), Some(5000.0), Some(10000.0), Some(0.0)),
                (Some(15.0), Some(8000.0), Some(16000.0), Some(0.0)),
            ]
        );
    }

    #[test]
    fn missing_table_limit_defaults_to_nine() {
        let tournament = super::default_tournament_structure();
        let mut json = serde_json::to_value(tournament).unwrap();
        json.as_object_mut().unwrap().remove("maxPlayersPerTable");
        let loaded: super::Tournament = serde_json::from_value(json).unwrap();
        assert_eq!(loaded.max_players_per_table, 9);
    }
}