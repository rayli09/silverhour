#!/bin/sh
# Builds the web app into web/dist, ready for any static host.
set -eu
cd "$(dirname "$0")/.."
rm -rf web/dist
mkdir -p web/dist/files
blood build silverhour_web --target wasm32-unknown-unknown --emit cdylib --opt 3 -o web/dist/files/silverhour.wasm
blood build silverhour_app --target wasm32-unknown-unknown --emit cdylib --opt z -o web/dist/files/app.wasm
cp -R web/site/* web/dist/files/
cp -R LICENSE NOTICES.md licenses web/dist/
# The first screen goes into the page, so it shows before the app has loaded.
blood run silverhour_page.main -- app/page/samples web/dist/files/samples > web/dist/first.html
chmod 644 web/dist/files/samples/*
# Each version's files get a folder of their own. A browser never mixes two versions, and never asks for a file twice.
version=v-$(find web/dist/files -type f | sort | xargs cat | cksum | cut -d' ' -f1)
mv web/dist/files "web/dist/$version"
sed -e '/^<!-- app/{r web/dist/first.html
d
}' -e "s|^<!-- base.*|<base href=\"$version/\">|" "web/dist/$version/index.html" > web/dist/index.html
rm web/dist/first.html "web/dist/$version/index.html"
printf '/v-*\n  Cache-Control: public, max-age=31536000, immutable\n' > web/dist/_headers
