#!/bin/sh
# Builds the web app into web/dist, ready for any static host.
set -eu
cd "$(dirname "$0")/.."
rm -rf web/dist
mkdir -p web/dist
blood build silverhour_web --target wasm32-unknown-unknown --emit cdylib --opt 3 -o web/dist/silverhour.wasm
cp -R web/site/* web/dist/
cp -R LICENSE NOTICES.md licenses web/dist/
