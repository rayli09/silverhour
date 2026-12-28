#!/bin/sh
# Builds the web app into web/dist, ready for any static host.
set -eu
cd "$(dirname "$0")/.."
rm -rf web/dist
mkdir -p web/dist/looks
blood build silverhour_web --target wasm32-unknown-unknown --emit cdylib --opt 3 -o web/dist/silverhour.wasm
cp web/site/* web/dist/
cp core/looks/*.cube web/dist/looks/
cp -R LICENSE NOTICES.md licenses web/dist/
