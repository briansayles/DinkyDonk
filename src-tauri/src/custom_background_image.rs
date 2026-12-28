// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later

use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::Manager;

const MAX_IMAGE_BYTES: usize = 5 * 1024 * 1024;
static NEXT_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomBackgroundImage {
    pub id: String,
    pub name: String,
}

pub fn valid_id(id: &str) -> bool {
    let Some((stem, extension)) = id.rsplit_once('.') else {
        return false;
    };
    matches!(extension, "png" | "jpg" | "webp")
        && stem.len() == 32
        && stem.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

fn directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir()
        .map_err(|error| format!("Could not find app data directory: {error}"))?
        .join("backgrounds"))
}

fn import(directory: &Path, name: String, bytes: &[u8]) -> Result<CustomBackgroundImage, String> {
    if name.is_empty() || name.len() > 255 || name.chars().any(|character| {
        character.is_control() || character == '/' || character == '\\'
    }) {
        return Err("Invalid image filename.".into());
    }
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return Err("Images must be between 1 byte and 5 MB.".into());
    }
    let extension = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        "jpg"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else {
        return Err("Choose a PNG, JPEG, or WebP image.".into());
    };
    fs::create_dir_all(directory)
        .map_err(|error| format!("Could not create image directory: {error}"))?;
    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read system clock: {error}"))?
        .as_nanos() as u64;
    for _ in 0..10 {
        let sequence = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let id = format!("{timestamp:016x}{sequence:016x}.{extension}");
        let path = directory.join(&id);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(error) = file.write_all(bytes) {
                    let _ = fs::remove_file(&path);
                    return Err(format!("Could not save image file: {error}"));
                }
                return Ok(CustomBackgroundImage { id, name });
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Could not create image file: {error}")),
        }
    }
    Err("Could not allocate an image file identifier.".into())
}

fn read(directory: &Path, id: &str) -> Result<Vec<u8>, String> {
    if !valid_id(id) {
        return Err("Invalid image identifier.".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(directory.join(id))
        .map_err(|error| format!("Could not open imported image: {error}"))?
        .take(MAX_IMAGE_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read imported image: {error}"))?;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return Err("Imported image has an invalid size.".into());
    }
    Ok(bytes)
}

pub fn import_for_app(
    app: &tauri::AppHandle,
    name: String,
    bytes: &[u8],
) -> Result<CustomBackgroundImage, String> {
    import(&directory(app)?, name, bytes)
}

pub fn read_for_app(app: &tauri::AppHandle, id: &str) -> Result<Vec<u8>, String> {
    read(&directory(app)?, id)
}

#[tauri::command]
pub fn import_custom_background_image(
    app: tauri::AppHandle,
    name: String,
    bytes: Vec<u8>,
) -> Result<CustomBackgroundImage, String> {
    import_for_app(&app, name, &bytes)
}

#[tauri::command]
pub fn read_custom_background_image(
    app: tauri::AppHandle,
    id: String,
) -> Result<Vec<u8>, String> {
    read_for_app(&app, &id)
}
