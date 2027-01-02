#!/usr/bin/env bash
# Makes walker.glb: a small figure in a suit with a glass helmet, on bones, with three clips.
# The work is done in make_assets/src/walker.blood. BLOOD names the compiler, if it is not `blood`.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.."
"${BLOOD:-blood}" run --release make_assets.main -- walker demos/viewer/models/walker.glb
