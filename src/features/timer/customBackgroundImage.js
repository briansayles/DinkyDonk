/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export const MAX_CUSTOM_BACKGROUND_IMAGE_BYTES = 5 * 1024 * 1024;

export async function importCustomBackgroundImage(file, invokeCommand) {
  if (!file.size || file.size > MAX_CUSTOM_BACKGROUND_IMAGE_BYTES) {
    throw new Error("Choose an image no larger than 5 MB.");
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  return invokeCommand("import_custom_background_image", {
    name: file.name,
    bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
  });
}

export function customBackgroundImageUrl(id) {
  return `/api/background/${encodeURIComponent(id)}`;
}
