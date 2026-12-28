# Ajay Sarvajeeth · Portfolio

Personal portfolio at [ajaysarvajeeth.github.io](https://ajaysarvajeeth.github.io): a Next.js 14 static
site with one continuous, scroll-driven 3D world built with React Three Fiber, plus an explorable 3D island at
`/explore` where you walk your avatar between the projects, skills and career.

## Develop

```bash
npm ci
npm run dev     # http://localhost:3000 (cache in .next-dev, so it can run alongside a build)
npm run lint
npm run build   # static export to out/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`.

## Where things live

| Path | What |
| --- | --- |
| `data/profile.ts` | Headline, stats, experience, education, certifications |
| `data/projects.ts` | Projects, case studies, hologram screen content and the agent-graph trace |
| `data/skills.ts` | Skill galaxy groups |
| `data/avatar.ts` | Avatar model, height and animation clip names |
| `app/page.tsx` | Home page sections and the `data-scene-slot` boxes the 3D world projects into |
| `components/three/world.ts` | Scroll "stations": camera poses and scene parameters per section |
| `components/three/WorldScene.tsx` | The fixed canvas, timeline driver, walking avatar, project "dive" and case-study backdrop |
| `components/three/quality.ts` | Render tier: `lite` on touch / low-power devices (force with `?quality=lite` or `?quality=high`) |
| `components/agent/` | "Ask my agent": BM25 retrieval over the data files, cited answers, navigation to the evidence |
| `components/projects/AgentFlow.tsx` | Interactive agent graph on case studies (the visitor approves or rejects the plan) |
| `components/sound/engine.ts` | Opt-in procedural WebAudio sound design (no audio files) |
| `components/explore/` | Explore mode: physics, player, zones, HUD; `layout.json` places every zone |
| `scripts/world/` | Blender script that builds and light-bakes the explore island |

## How the 3D world works

A single fixed canvas sits behind the page. Each station in `world.ts` is tied to a section or a
`data-scene-slot` element; scrolling interpolates the camera between stations, and a lens shift puts the
focal point inside the slot so 3D content lines up with the layout. Everything degrades gracefully: reduced
motion cuts between stations without flights, touch and low-power devices get a lighter render tier, and without
WebGL a 2D background and static fallbacks are shown.

The agent only answers from `data/*`: update those files and its knowledge updates with them.

## Explore mode

`/explore` is an optional walkable island (the scroll site stays the default). Rapier physics and the world
assets load only on that route.

- **Controls:** WASD/arrows + Shift, click or tap to walk, mouse-look, drag to orbit, Space to jump (or climb
  the lookout's glowing ledges), E to interact, B for the hoverboard; a joystick and jump button on touch.
- **The avatar acts:** taps a kiosk before diving into it, casts at a skill crystal or the portal, opens a
  Vault capsule, reaches for the telescope, and when left alone folds his arms, takes a call, listens or nods.
- **Districts:** each section is its own place: the Holo Lab (projects as animated holograms; walking in dives
  the camera into the screen and opens the case study, and coming back flies out of it), the Neural Tree
  (skills), the Time Tunnel (career; every gate is a time-warp with a year counter), the Vault
  (certifications unlock with a beam), the Portal (step through to reach the contact card) and the
  Observatory (a telescope that opens an overhead map; pick a district to travel there).
- **Transitions:** a skippable fly-in on the first visit, a light wave, fog tint and title card on entering
  a district, light trails from the plaza, and teleport pads that dissolve and rematerialize the avatar.
  `components/explore/director.ts` runs the camera shots; `sequences.ts` holds the cinematics.
- **Extras:** pushable data cubes, six hidden data shards, achievements saved in `localStorage`, a hologram
  mode unlocked by finding every shard, and opt-in sound (water, leaves, footsteps on grass or stone,
  hoverboard, portal hum).
- **Look:** a dusk-lit floating island: wind-swayed grass that parts as you walk (instanced, density by
  quality tier), low-poly trees, rocks and flowers, a pond whose stream runs off the edge as a waterfall,
  warm lamps, fireflies, and neon kept for the districts themselves.

The island geometry, nature placement, grass mask, floor markings and baked lighting come from `scripts/world/build_world.py`. It reads
`components/explore/layout.json` (also used by the React scene) and writes the textures in
`public/models/world/` and the physics shapes in `components/explore/colliders.json`. After moving zones or
adding projects/roles/certifications beyond the existing slots, rebuild it (needs Blender 4.2+):

```bash
npm run world:build   # SAMPLES=64 for a quick draft bake
```

## The avatar

`public/models/avatar.glb` is generated from an Avaturn export with CC0 idle, walk, run and wave clips.
`public/models/avatar-actions.glb` holds the extra clips (gestures, jumps, sitting, idles); it loads after the
avatar. To regenerate both, follow [scripts/avatar/README.md](scripts/avatar/README.md).

On the home page each station can give the avatar a `pose` (`world.ts`), and `Avatar.tsx` plays it:

- **Hero:** waves on arrival, then varies the greeting when you come back (nod, cast, wave, hop); clicking it
  runs through wave → nod → hop → cast; left alone it folds its arms, listens or nods.
- **About:** sits on a holo-bench beside the heading, now and then talking with its hands (click to chat).
- **Projects:** stands beside the carousel and taps each screen as it comes round or when you point at a project.
- **Certifications:** opens a capsule; the badges burst out as the lid pops, then it walks on to Contact.
- **Contact:** waves, takes a call on a holo-phone with a "Let's talk" bubble, nods when you hover a link and
  smiles with a thumbs-up when you copy the email.

The About, Projects and Certifications appearances are for wide screens (xl, landscape) with motion enabled;
phones and reduced motion keep to the Hero and Contact.
