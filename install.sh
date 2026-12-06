#!/usr/bin/env bash
set -euo pipefail

DEST="${HOME}/.config/herdr-app"
mkdir -p "${DEST}/layouts" "${DEST}/themes" "${DEST}/backgrounds" "${DEST}/mods"

cp layouts/hogwarts.json "${DEST}/layouts/"
cp themes/hogwarts.json "${DEST}/themes/"
cp backgrounds/hallows-sky.svg "${DEST}/backgrounds/"
cp -R mods/* "${DEST}/mods/"

echo "Installed Hogwarts layout, theme, background, and mods into ${DEST}."
echo "Run: herdr-app do layout.switch '{\"name\":\"hogwarts\"}'"
