/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { invoke, isTauri } from "@tauri-apps/api/core";
import { bundledAudioUrl } from "./bundledAudio.js";

export const MAX_CUSTOM_AUDIO_BYTES = 5 * 1024 * 1024;
const audioData = new Map();

export function loadBundledAudio(sound) {
  const url = bundledAudioUrl(sound);
  if (!audioData.has(url)) {
    const loading = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Could not load bundled audio: ${response.status}`);
      return response.arrayBuffer();
    });
    audioData.set(url, loading);
    loading.catch(() => audioData.delete(url));
  }
  return audioData.get(url);
}

export function loadCustomAudio(id) {
  if (!audioData.has(id)) {
    const loading = (async () => {
      if (isTauri()) {
        return new Uint8Array(await invoke("read_custom_audio", { id })).buffer;
      }
      const response = await fetch(`/api/audio/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Could not load custom audio: ${response.status}`);
      return response.arrayBuffer();
    })();
    audioData.set(id, loading);
    loading.catch(() => audioData.delete(id));
  }
  return audioData.get(id);
}

export async function importCustomAudio(file, invokeCommand) {
  if (!file.size || file.size > MAX_CUSTOM_AUDIO_BYTES) {
    throw new Error("Choose an audio file no larger than 5 MB.");
  }
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) throw new Error("Audio validation is not supported by this browser.");
  const bytes = await file.arrayBuffer();
  const context = new AudioContext();
  try {
    await context.decodeAudioData(bytes.slice(0));
  } finally {
    await context.close();
  }
  return invokeCommand("import_custom_audio", {
    name: file.name,
    bytes: Array.from(new Uint8Array(bytes)),
  });
}
