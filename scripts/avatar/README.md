# Avatar pipeline

`public/models/avatar.glb` is Ajay's Avaturn avatar with four in-place clips (`Idle`, `Walk`, `Run`,
`Wave`) retargeted from CC0 animation libraries, then compressed for the web.

## Regenerate

1. In [Avaturn](https://avaturn.me), export **Avatar (T-Pose)** as GLB.
2. Download the CC0 animation sources:
   - Quaternius [Universal Animation Library (Standard)](https://quaternius.itch.io/universal-animation-library):
     `UAL1_Standard.glb` (walk / jog / jump / gestures)
   - Quaternius [Universal Animation Library 2 (Standard)](https://quaternius.itch.io/universal-animation-library-2):
     `UAL2_Standard.glb` (climb / chest open / idle variations)
   - [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) human animations:
     `animations_idle-a.glb`, `animations_greeting.glb`, `animations_idle-listening.glb` (idle / wave / listening)
3. Run from the repo root:

```bash
npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer sharp
UAL_GLB=path/to/UAL1_Standard.glb UAL2_GLB=path/to/UAL2_Standard.glb M2M_DIR=path/to/mesh2motion \
  node scripts/avatar/retarget.mjs ~/Downloads/model.glb /tmp/avatar-anim.glb /tmp/avatar-actions.glb
npx @gltf-transform/cli optimize /tmp/avatar-anim.glb public/models/avatar.glb \
  --compress meshopt --texture-compress webp --texture-size 1024
npx @gltf-transform/cli prune /tmp/avatar-actions.glb /tmp/avatar-actions-pruned.glb --keep-leaves
npx @gltf-transform/cli meshopt /tmp/avatar-actions-pruned.glb public/models/avatar-actions.glb
```

The Avaturn T-pose export has no facial blendshapes, so `smile.mjs` (run by `retarget.mjs`) sculpts a
`smile` morph target: mouth corners up and back, lips widened, cheeks and lower eyelids lifted. Its rest and
wave weights are set in `data/avatar.ts`; the landmarks at the top of `smile.mjs` were measured from an
orthographic render of the face, so re-check them after exporting a different avatar. `lips.mjs` tones
the export's saturated lip colour down towards the skin so the smile doesn't read as lipstick.

`avatar.glb` holds the core clips (idle, walk, run, wave). `avatar-actions.glb` is an animation-only file
with the rest: jump, climb, gestures, sitting and idle variations, used by explore mode and by the home
page's poses (it loads after the avatar, so it never delays the first paint).

Clip names are set in `data/avatar.ts`. The source characters are stockier than a real person, so the
script pulls the arms in slightly (`armsIn`) and relaxes clenched fingers.
