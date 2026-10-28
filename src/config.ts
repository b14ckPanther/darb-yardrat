// The game renders at a small fixed resolution and is scaled up with nearest-neighbour filtering,
// which is what gives it the chunky early-2000s look on any screen.
// 384x216 scales by exactly 5 to 1080p, and makes the hero a comfortable size on screen.
export const VIEW_W = 384
export const VIEW_H = 216
export const TILE = 16

// Darb's brand colours, plus the extra shades pixel art needs.
export const PAL = {
  night: 0x0b1410,
  forestDeep: 0x0e2a1e,
  forest: 0x154734,
  moss: 0x2f6b46,
  leaf: 0x4f9a5c,
  sprout: 0x8cc77a,
  gold: 0xd9a54c,
  goldLight: 0xf3cf7a,
  goldDeep: 0x9a6a22,
  ivory: 0xf4ecd8,
  sand: 0xc9b48a,
  earth: 0x5b3b26,
  earthDark: 0x3a2516,
  stone: 0x6f7468,
  stoneDark: 0x474b42,
  stoneLight: 0x9aa08f,
  water: 0x3f8fa8,
  waterLight: 0x9fd9e0,
  dusk: 0x2a1c3d,
  duskPink: 0xb5617a,
  dawn: 0xf6c890,
  fog: 0xb8b2c8,
  ki: 0x8ff0ff,
  danger: 0xd2524a,
} as const

// Movement numbers, in pixels and seconds. These are what make the controls feel tight.
export const MOVE = {
  runSpeed: 140,
  groundAccel: 1400,
  airAccel: 900,
  groundFriction: 1600,
  gravity: 980,
  fallGravityScale: 1.55, // falling is heavier than rising, so jumps feel snappy instead of floaty
  apexGravityScale: 0.55, // a short hang at the top of the jump makes landings easier to aim
  apexThreshold: 40,
  jumpVelocity: 345,
  jumpCutScale: 0.45, // releasing jump early cuts the rise, so short taps make short hops
  maxFall: 420,
  coyoteTime: 0.1, // you can still jump this long after running off a ledge
  jumpBuffer: 0.12, // a jump pressed this long before landing still fires on landing
  wallSlideSpeed: 70,
  wallJumpX: 170,
  wallJumpY: 330,
  wallJumpLock: 0.16, // after a wall jump, steering is briefly ignored so you actually leave the wall
}

export const KI = {
  max: 100,
  blastCost: 20,
  chargeRate: 55, // per second while holding charge
  blastSpeed: 320,
  chargedBlastSpeed: 260,
}
