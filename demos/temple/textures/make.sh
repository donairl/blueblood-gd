#!/usr/bin/env bash
# Makes the temple's textures, its button and its hints, all in this folder.
#   demos/temple/textures/make.sh [FOLDER_WITH_NOTO_SANS]
# The work is done in make_assets/src/temple.blood and letters.blood, and takes some seconds. BLOOD names the compiler,
# if it is not `blood`.
set -euo pipefail
fonts=$(realpath -- "${1:-/usr/share/fonts/noto}")
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.."
"${BLOOD:-blood}" run --release make_assets.main -- temple demos/temple/textures "$fonts/NotoSans-Medium.ttf" "$fonts/NotoSans-Bold.ttf"
