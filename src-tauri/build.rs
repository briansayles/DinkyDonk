// Copyright © 2026 Brian Sayles
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of DinkyDonk, free software licensed under the GNU Affero
// General Public License, version 3 or (at your option) any later version.
// It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
// <https://www.gnu.org/licenses/agpl-3.0.html> for details.

use std::fs;
use std::path::Path;

fn copy_asset_files(source: &Path, destination: &Path, relative: &Path, assets: &mut Vec<String>) {
    let directory = source.join(relative);
    for entry in fs::read_dir(directory).expect("could not read frontend distribution directory") {
        let entry = entry.expect("could not read frontend distribution entry");
        let file_type = entry
            .file_type()
            .expect("could not read frontend asset type");
        let child_relative = relative.join(entry.file_name());
        let output = destination.join(&child_relative);
        if file_type.is_dir() {
            fs::create_dir_all(&output).expect("could not create generated asset directory");
            copy_asset_files(source, destination, &child_relative, assets);
        } else if file_type.is_file() {
            fs::copy(entry.path(), &output).expect("could not copy frontend asset");
            assets.push(child_relative.to_string_lossy().replace('\\', "/"));
        }
    }
}

fn generate_network_assets() {
    let manifest_directory = std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR");
    let output_directory = std::env::var("OUT_DIR").expect("OUT_DIR");
    let distribution = Path::new(&manifest_directory).join("../dist");
    let generated_assets = Path::new(&output_directory).join("network-assets");
    let generated_source = Path::new(&output_directory).join("network_assets.rs");

    println!("cargo:rerun-if-changed=../dist");
    if generated_assets.exists() {
        fs::remove_dir_all(&generated_assets).expect("could not clear generated assets");
    }
    fs::create_dir_all(&generated_assets).expect("could not create generated assets");

    let mut assets = Vec::new();
    if distribution.is_dir() {
        copy_asset_files(&distribution, &generated_assets, Path::new(""), &mut assets);
    }
    assets.sort();

    let mut generated = String::from(
        "pub(super) fn generated_asset(path: &str) -> Option<&'static [u8]> {\n\
         \tmatch path {\n",
    );
    for asset in assets {
        generated.push_str(&format!(
            "\t\t{:?} => Some(include_bytes!(concat!(env!(\"OUT_DIR\"), \"/network-assets/\", {:?}))),\n",
            asset, asset
        ));
    }
    generated.push_str("\t\t_ => None,\n\t}\n}\n");
    fs::write(generated_source, generated).expect("could not write generated asset source");
}

fn main() {
    generate_network_assets();
    tauri_build::build()
}
