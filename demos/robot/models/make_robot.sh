#!/usr/bin/env bash
# Makes robot.glb and hall.glb.
#   demos/robot/models/make_robot.sh [PARTS.glb]
#
# The robot's shape is modelled in Bloodshot, in skills/bloodshot/examples/robot.blood (see skills/bloodshot/SKILL.md):
#   cp skills/bloodshot/examples/robot.blood ../bloodshot/src/examples/flagship/ && cd ../bloodshot
#   ./scripts/bloodshot verify robot
#   ./target/robot --set floor=false --export-glb target/robot_parts.glb --at f0
#   ../blueblood/demos/robot/models/make_robot.sh target/robot_parts.glb
# Without PARTS.glb the robot keeps the shape it has already, and only its bones and clips are written again.
#
# The work is done in make_assets/src/robot.blood and hall.blood. BLOOD names the compiler, if it is not `blood`.
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
parts=$(realpath -- "${1:-$here/robot.glb}")
cd -- "$here/../../.."
"${BLOOD:-blood}" run --release make_assets.main -- robot "$parts" demos/robot/models/robot.glb
"${BLOOD:-blood}" run --release make_assets.main -- hall demos/robot/models/hall.glb
