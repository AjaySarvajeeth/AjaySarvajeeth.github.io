#!/usr/bin/env bash
# Rebuilds the explore-mode island: geometry + baked lighting in Blender, then meshopt compression.
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-blender}"
"$BLENDER" -b --factory-startup --python scripts/world/build_world.py -- --samples "${SAMPLES:-256}"
npx -y @gltf-transform/cli@4 meshopt public/models/world/world.raw.glb public/models/world/world.glb --level medium
rm public/models/world/world.raw.glb
