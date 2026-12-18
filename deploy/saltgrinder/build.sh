#!/usr/bin/env bash
# build.sh: builds grind.rs twice: bin/grind (the command) and grind.wasm (for the gated page, deploy/docroot/overlord/src/salt.js).
# Needs rustc with the wasm32-unknown-unknown target. No crates, no network.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"; TC=${TOOLCHAIN:-1.99.0}; mkdir -p bin
cast keccak UserRegistry | cut -c3- | xxd -r -p > user_registry.hash
rustc "+$TC" --edition 2021 -C opt-level=3 -C target-cpu=native -C lto -C codegen-units=1 -C panic=abort -o bin/grind grind.rs
rustc "+$TC" --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto -C codegen-units=1 -C panic=abort -C strip=symbols -o grind.wasm grind.rs
ls -l bin/grind grind.wasm | awk '{print $5, $9}'
