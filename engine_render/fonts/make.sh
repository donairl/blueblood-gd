#!/usr/bin/env bash
# Makes the engine's font: sans.png here, and the widths of its letters in ../src/font_data.blood.
#   engine_render/fonts/make.sh [FONT.ttf]
# The work is done in make_assets/src/letters.blood. BLOOD names the compiler, if it is not `blood`.
set -euo pipefail
font=$(realpath -- "${1:-/usr/share/fonts/noto/NotoSans-Medium.ttf}")
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
"${BLOOD:-blood}" run --release make_assets.main -- font "$font" engine_render/fonts/sans.png engine_render/src/font_data.blood
