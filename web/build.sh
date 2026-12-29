#!/bin/sh
# Builds the web app into web/dist, ready for any static host.
set -eu
cd "$(dirname "$0")/.."
rm -rf web/dist
mkdir -p web/dist
blood build silverhour_web --target wasm32-unknown-unknown --emit cdylib --opt 3 -o web/dist/silverhour.wasm
blood build silverhour_app --target wasm32-unknown-unknown --emit cdylib --opt z -o web/dist/app.wasm
cp -R web/site/* web/dist/
cp -R LICENSE NOTICES.md licenses web/dist/
# The first screen goes into the page, so it shows before the app has loaded.
blood run silverhour_page.main > web/dist/first.html
sed -i.bak -e '/^<!-- app/{r web/dist/first.html
d
}' web/dist/index.html
rm web/dist/first.html web/dist/index.html.bak
