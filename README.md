# Ajay Sarvajeeth · Portfolio

Personal portfolio at [ajaysarvajeeth.github.io](https://ajaysarvajeeth.github.io): a Next.js 14 static
site with one continuous, scroll-driven 3D world built with React Three Fiber.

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

## How the 3D world works

A single fixed canvas sits behind the page. Each station in `world.ts` is tied to a section or a
`data-scene-slot` element; scrolling interpolates the camera between stations, and a lens shift puts the
focal point inside the slot so 3D content lines up with the layout. Everything degrades gracefully: reduced
motion cuts between stations without flights, touch and low-power devices get a lighter render tier, and without
WebGL a 2D background and static fallbacks are shown.

The agent only answers from `data/*`: update those files and its knowledge updates with them.

## Swapping the avatar

Export a rigged GLB with idle, wave, walk and run clips (walk/run in place), then:

```bash
npx @gltf-transform/cli optimize my-avatar.glb public/models/avatar.glb --compress meshopt
```

and update the clip names in `data/avatar.ts`. The current placeholder is “Hoodie Character” by
Quaternius (CC0).
