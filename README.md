# Darb Yardrat

A side-scrolling adventure through the Darb world, in real 3D. It plays like the 2000s platformers I grew up with (big levels, secret rooms, treasure everywhere), and I'm the hero: my own avatar and my own motion-captured animations from Nour's World.

The fog has taken the Darb world. You cross each region, find its gold Path Seal, and relight it.

**Region 1: The Springs** is playable: a dusk meadow, a gorge you can only cross with Instant Transmission, a cracked pillar, a waterfall cave, a wall-jump shaft, the plank crossing over the thorn valley, and the shrine. Four secrets are hidden along the way; the scouter beeps when you're close.

## Instant Transmission

Hold **Q** and the world slows and goes cool. Every ki signature in reach lights up: ki crystals, and the lanterns you've already lit. Pick one with ← → and release Q to vanish and reappear there. It costs ki, so power up with **C** when you run low. Some places, like the sealed vault, have no other way in.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Run | ← → or A D | stick or d-pad |
| Jump (hold for higher) | SPACE, ↑ or W | A |
| Ki blast | X or J | X |
| Power up (a full charge fires a big blast) | hold C or K | B or right trigger |
| Instant Transmission | hold Q or E, ← → to choose | Y or left trigger |
| Kamehameha: gather in slow motion, release to fire | hold V or L | right bumper |
| Fly (↑ ↓ to rise and dive) | F | left bumper |
| Super Saiyan (on the ground, 80 ki) | T | select |

Slide down walls and jump off them. Press toward a ledge in the air to catch it, then ↑ to climb over (↓ lets go). Blast cracked stone. Stone lanterns are checkpoints.

Flying drains ki (half as fast while transformed). Super Saiyan makes you faster, jump higher and fire gold ki, and it drains ki until you run out or press T again.

## Run it

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # typecheck and production build into dist/
```

## How it's built

- TypeScript, three.js r186 and Vite, the same stack as Nour's World.
- The gameplay runs on a 1 m grid (`src/level/springs.ts`), so collisions are exact and predictable. Everything you see is built on top of it in 3D: each solid region's outline is traced, rounded and extruded into terrain with a cut-away front, shaded in the shader (grass, layered soil, mossy rock).
- The hero is my Avaturn avatar (`public/models/owner.glb`) playing the Mixamo clips baked for Nour's World (`visitor-anims.bin`), fitted to my leg length. Poses the clips don't have (powering up, the palm thrust, two fingers to the forehead) are aimed bone by bone on top.
- Trees, rocks, bushes and the mountain ring are the island's own models. Dusk fog hides the mountains until the region is relit.
- Sounds are synthesised with the Web Audio API; there are no audio files.
