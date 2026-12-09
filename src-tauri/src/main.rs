// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of DinkyDonk, free software licensed under the GNU Affero
// General Public License, version 3 or (at your option) any later version.
// It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
// <https://www.gnu.org/licenses/agpl-3.0.html> for details.

// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dinkydonk_lib::run()
}
