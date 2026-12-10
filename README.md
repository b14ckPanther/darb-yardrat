# Darb Michi

A 2D side-scrolling adventure through the Darb world, in the spirit of the 2000s platformers I grew up with: big hand-built levels, secret rooms, treasure everywhere.

The fog has taken the Darb world. You cross each region, find its gold Path Seal, and relight it.

**Region 1: The Springs** is playable: a dusk meadow, a waterfall cave, a wall-jump shaft, a thorn crossing over the valley, and the shrine at the end. Three secrets are hidden along the way; the scouter beeps when you're close.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Run | ← → or A D | stick or d-pad |
| Jump (hold for higher) | SPACE, ↑ or W | A |
| Ki blast | X or J | X |
| Power up (a full charge fires a big blast) | hold C or K | B or right trigger |

Slide down walls and jump off them. Blast cracked stone. Stone lanterns are checkpoints.

## Run it

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # typecheck and production build into dist/
```

## How it's built

- TypeScript, [Phaser 4](https://phaser.io) and Vite. Runs in any modern browser.
- Every texture and sound is made in code (`src/art`, `src/audio`), so there are no asset files yet. The hero is a stand-in until a sprite rendered from my own 3D model replaces it.
- Levels are written as readable builder calls (`src/level/springs.ts`), not a hand-typed grid.
- Movement is hand-tuned in `src/config.ts`: coyote time, jump buffering, variable jump height, apex hang, wall slide and wall jump.
