# Darb Yardrat

A side-scrolling 3D adventure through the Darb world, played as my own avatar with my own motion-captured animations.

![Running off a cliff edge toward the plank crossing in The Springs](docs/readme/run.webp)

## What it is

It plays like the big-level platformers I grew up with: secret rooms, treasure along the way and a long route to a
goal. A fog has taken the Darb world. You cross each region, find its gold Path Seal and relight it, and the fog drains
out of the sky as you do. The hero is my own avatar. The gameplay runs on a flat 1 m grid, and everything you see is
real 3D built on top of it. Region 1, The Springs, is playable: a dusk meadow, a gorge you can only cross by
teleporting, a cracked pillar, a waterfall cave, a wall-jump shaft, a plank crossing over a thorn valley and a shrine,
with four hidden secrets along the way.

![Firing an energy blast, with a fog wisp floating behind](docs/readme/blast.webp)

## Controls

| | Keyboard | Gamepad |
| --- | --- | --- |
| Run | Arrow keys or A D | stick or d-pad |
| Jump (hold for higher) | Space, Up or W | A |
| Energy blast | R | X |
| Power up (a full charge fires a big blast) | hold Shift | B or right trigger |
| Teleport to a signature | hold Q, Left and Right to choose, release | Y or left trigger |
| Charged beam, gathered in slow motion | hold E | right bumper |
| Fly | F | left bumper |
| Powered-up form (on the ground, 80 energy) | T | select |
| Mute, skip track | M, N | |

Slide down walls and jump off them. Press toward a ledge in the air to catch it, then Up to climb over. Blast cracked
stone. Stone lanterns are checkpoints.

## Highlights for engineers

- **Tuned platformer feel.** Separate fall and apex gravity scales, variable jump height by releasing early, coyote
  time, jump buffering, wall slide, wall jump with a short steering lock, and ledge catching. Every number sits in
  `src/config.ts`, and the hero's collision box is deliberately narrower than the body.
- **Grid collision, 3D look.** `src/game/tiles.ts` moves a box one axis at a time through the level grid, with
  one-way planks. `src/level/builder.ts` lays levels out with readable calls (ground, plank, arch of coins, crystal)
  instead of a hand-typed grid.
- **Terrain traced from the grid.** `src/world/terrain.ts` follows the outline of each solid region, rounds its corners,
  roughens walls and ceilings, and extrudes it into a mesh with a cut-away front, so caves and sealed rooms read as
  hollows. Walking surfaces stay flat, so what you see lines up with where you stand.
- **Motion capture retargeting.** `src/character/anim-codec.ts` holds the bone map, the retarget maths and a compact
  binary format shared by the build script and the game. Clips are fitted to the avatar's leg length at load time, and
  the hips are pinned over the feet for the side-on view. Poses the clips lack are aimed bone by bone on top.
- **A custom body from a licensed sculpt.** `tools/cut-body.mjs` and `tools/cut-hair.mjs` cut a CC BY model into compact
  binary geometry, which `src/game/Hero.ts` skins to the avatar's own skeleton at runtime under my own face.
- **No stalls on first use.** Shaders for effects that appear later (the transformed body, beam, blasts) are compiled
  before play by rendering one real frame through the post-processing chain. Lights are never added or removed during
  play, since that recompiles every material.
- **One look, one number.** `src/world/atmosphere.ts` drives sky, fog, sun and stars from a single value, 0 at
  fog-bound dusk to 1 once the region is relit. `src/engine/renderer.ts` adds a colour grade and vignette, and a
  cool, dimmed focus while choosing a teleport target.
- **One particle pool.** Fireflies, dust, debris, trails, aura flames and sparkles share a single CPU-updated pool that
  is drawn in one call.
- **Compressed assets.** Models load with meshopt geometry and KTX2 textures (`src/engine/assets.ts`), with a loading
  bar weighted per file.
- **Audio.** Effects are synthesized with the Web Audio API and mixed with a few recorded clips. A music player
  shuffles and crossfades local tracks and ducks under big moments (`src/audio/`).

![The charged beam fired across the valley](docs/readme/beam.webp)

## Stack

| Area | Tools |
| --- | --- |
| Language and build | TypeScript, Vite |
| 3D | three.js (custom shaders, post-processing, GLTF with meshopt and KTX2) |
| Audio | Web Audio API |
| Asset tooling | Node scripts for mesh cutting and animation baking |
| Tooling | pnpm |

## Run it locally

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm build        # type-check, then production build into dist/
pnpm preview      # serve the production build
pnpm typecheck    # tsc only
```

Background music is optional. Put audio files in `src/assets/music/` and reload; that folder is git-ignored. There is no
automated test suite yet.

## Project structure

```text
src/
  game/       Game loop, Hero, grid collision
  level/      level builder and Region 1 (springs.ts)
  world/      terrain, scenery, props, atmosphere, particles
  character/  animation decoding and fitting
  engine/     renderer, post-processing, asset loading
  audio/      synthesized effects, clips, music player
  ui/         HUD
  config.ts   movement, energy and colour constants
tools/        mesh-cutting scripts for the transformed body and hair
public/       models, animation data, audio clips, texture transcoder
```

## Status

In build. Region 1 is playable from the start meadow to the shrine. More regions are planned.

## Credits

- **Transformed body and hair:** cut from a [Sketchfab sculpt](https://sketchfab.com/3d-models/super-saiyan-goku-66dcc9d608ac4ea3a06452429890181b)
  by [billal5745](https://sketchfab.com/billal5745), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). The body
  below the neck and the hair are cut out, simplified, painted and skinned to my own skeleton; my own face stays.
- **Beam pose:** modelled after a [Sketchfab pose model](https://sketchfab.com/3d-models/kamehahame-pose-e783973e085143fa8857f814e467a9e4)
  by [TheCopyArtist](https://sketchfab.com/TheCopyArtist), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Used
  as a reference only; the model is not included.
- **Orb collectibles:** the seven collectible orbs are a Sketchfab model in `public/models/`. Its author and licence still need to be added.
- **Sound clips:** the recorded effects in `public/audio/` are sound effects widely shared online, used in this
  non-commercial side project. Everything else is synthesized in code.
- **Motion capture:** clips from Mixamo, retargeted onto my avatar. The avatar was made with Avaturn.
- **Trees, rocks, plants and mountains:** models from my own world project.
- **Fonts:** Geist Sans, Geist Mono and Zen Old Mincho through Fontsource.

## Contact

Nour Alden Mousa, junior developer open to junior roles.

[nouraldenmousa.is@gmail.com](mailto:nouraldenmousa.is@gmail.com) · [GitHub](https://github.com/b14ckPanther) · [LinkedIn](https://www.linkedin.com/in/nouraldenmousa/) · [Portfolio](https://zangeel.dev)
