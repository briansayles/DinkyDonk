/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const bundledFiles = import.meta.env
  ? import.meta.glob("/public/audio/*.{wav,mp3}", { eager: true, query: "?url", import: "default" })
  : {};

export function isBundledSound(sound) {
  return typeof sound === "string" && /^bundled:[A-Za-z0-9_-][A-Za-z0-9_. -]*\.(wav|mp3)$/.test(sound);
}

export const bundledSounds = Object.keys(bundledFiles).map((path) => {
  const filename = path.slice(path.lastIndexOf("/") + 1);
  const value = `bundled:${filename}`;
  if (!isBundledSound(value)) {
    throw new Error(`Invalid bundled audio filename: ${filename}`);
  }
  return { value, label: filename.replace(/\.(wav|mp3)$/, "").replace(/[-_]/g, " ") };
}).sort((a, b) => a.label.localeCompare(b.label));

export function bundledAudioUrl(sound) {
  if (!isBundledSound(sound)) throw new Error("Invalid bundled audio filename.");
  return `/audio/${sound.slice("bundled:".length)}`;
}
