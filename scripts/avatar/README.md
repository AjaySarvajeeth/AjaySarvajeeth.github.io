# Avatar pipeline

`public/models/avatar.glb` is Ajay's Avaturn avatar with four in-place clips (`Idle`, `Walk`, `Run`,
`Wave`) retargeted from CC0 animation libraries, then compressed for the web.

## Regenerate

1. In [Avaturn](https://avaturn.me), export **Avatar (T-Pose)** as GLB.
2. Download the CC0 animation sources:
   - Quaternius [Universal Animation Library (Standard)](https://quaternius.itch.io/universal-animation-library):
     `UAL1_Standard.glb` (walk / jog)
   - [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) human animations:
     `animations_idle-a.glb`, `animations_greeting.glb` (idle / wave)
3. Run from the repo root:

```bash
npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer sharp
UAL_GLB=path/to/UAL1_Standard.glb M2M_DIR=path/to/mesh2motion \
  node scripts/avatar/retarget.mjs ~/Downloads/model.glb /tmp/avatar-anim.glb
npx @gltf-transform/cli optimize /tmp/avatar-anim.glb public/models/avatar.glb \
  --compress meshopt --texture-compress webp --texture-size 1024
```

The Avaturn T-pose export has no facial blendshapes, so `smile.mjs` (run by `retarget.mjs`) sculpts a
`smile` morph target: mouth corners up and back, lips widened, cheeks and lower eyelids lifted. Its rest and
wave weights are set in `data/avatar.ts`; the landmarks at the top of `smile.mjs` were measured from an
orthographic render of the face, so re-check them after exporting a different avatar. `lips.mjs` tones
the export's saturated lip colour down towards the skin so the smile doesn't read as lipstick.

Clip names are set in `data/avatar.ts`. The source characters are stockier than a real person, so the
script pulls the arms in slightly (`armsIn`) and relaxes clenched fingers.
