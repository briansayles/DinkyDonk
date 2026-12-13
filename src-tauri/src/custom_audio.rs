// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later

use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::Manager;

const MAX_AUDIO_BYTES: usize = 5 * 1024 * 1024;
static NEXT_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomAudio {
    pub id: String,
    pub name: String,
}

pub fn valid_id(id: &str) -> bool {
    let Some((stem, extension)) = id.rsplit_once('.') else { return false };
    matches!(extension, "wav" | "mp3")
        && stem.len() == 32
        && stem.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

fn directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir()
        .map_err(|error| format!("Could not find app data directory: {error}"))?
        .join("audio"))
}

fn import(directory: &Path, name: String, bytes: &[u8]) -> Result<CustomAudio, String> {
    if name.is_empty() || name.len() > 255 || name.chars().any(|c| c.is_control() || c == '/' || c == '\\') {
        return Err("Invalid audio filename.".into());
    }
    if bytes.is_empty() || bytes.len() > MAX_AUDIO_BYTES {
        return Err("Audio files must be between 1 byte and 5 MB.".into());
    }
    let extension = if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WAVE" {
        "wav"
    } else if bytes.starts_with(b"ID3")
        || (bytes.len() >= 2 && bytes[0] == 0xff && bytes[1] & 0xe0 == 0xe0)
    {
        "mp3"
    } else {
        return Err("Choose a WAV or MP3 audio file.".into());
    };
    fs::create_dir_all(directory).map_err(|error| format!("Could not create audio directory: {error}"))?;
    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read system clock: {error}"))?.as_nanos() as u64;
    for _ in 0..10 {
        let sequence = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let id = format!("{timestamp:016x}{sequence:016x}.{extension}");
        let path = directory.join(&id);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(error) = file.write_all(bytes) {
                    if let Err(cleanup_error) = fs::remove_file(&path) {
                        eprintln!("Could not remove incomplete audio file: {cleanup_error}");
                    }
                    return Err(format!("Could not save audio file: {error}"));
                }
                return Ok(CustomAudio { id, name });
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Could not create audio file: {error}")),
        }
    }
    Err("Could not allocate an audio file identifier.".into())
}

fn read(directory: &Path, id: &str) -> Result<Vec<u8>, String> {
    if !valid_id(id) {
        return Err("Invalid audio identifier.".into());
    }
    let file = fs::File::open(directory.join(id))
        .map_err(|error| format!("Could not open imported audio: {error}"))?;
    let mut bytes = Vec::new();
    file.take(MAX_AUDIO_BYTES as u64 + 1).read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read imported audio: {error}"))?;
    if bytes.is_empty() || bytes.len() > MAX_AUDIO_BYTES {
        return Err("Imported audio has an invalid size.".into());
    }
    Ok(bytes)
}

pub fn import_for_app(app: &tauri::AppHandle, name: String, bytes: &[u8]) -> Result<CustomAudio, String> {
    import(&directory(app)?, name, bytes)
}

pub fn read_for_app(app: &tauri::AppHandle, id: &str) -> Result<Vec<u8>, String> {
    read(&directory(app)?, id)
}

#[tauri::command]
pub fn import_custom_audio(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> Result<CustomAudio, String> {
    import_for_app(&app, name, &bytes)
}

#[tauri::command]
pub fn read_custom_audio(app: tauri::AppHandle, id: String) -> Result<Vec<u8>, String> {
    read_for_app(&app, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_only_supported_audio_and_restricts_reads() {
        let path = std::env::temp_dir().join(format!("dinkydonk-audio-test-{}-{}", std::process::id(), NEXT_ID.fetch_add(1, Ordering::Relaxed)));
        let wav = b"RIFF\x04\x00\x00\x00WAVE";
        let saved = import(&path, "sound.wav".into(), wav).unwrap();
        assert!(valid_id(&saved.id));
        assert_eq!(read(&path, &saved.id).unwrap(), wav);
        assert!(read(&path, "../secret.wav").is_err());
        assert!(import(&path, "bad.wav".into(), b"not audio").is_err());
        assert!(import(&path, "../bad.wav".into(), wav).is_err());
        assert!(import(&path, "large.wav".into(), &vec![0; MAX_AUDIO_BYTES + 1]).is_err());
        fs::remove_file(path.join(saved.id)).unwrap();
        fs::remove_dir(path).unwrap();
    }
}
