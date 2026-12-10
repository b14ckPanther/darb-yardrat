// Units are metres and seconds. The level is laid out on a 1 m grid; Nour is 1.89 m tall.

export const GAME_TITLE = 'DARB YARDRAT'
export const REGION_TITLE = 'The Springs'

// Darb's brand colours, plus the shades the world needs.
export const COL = {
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
  earth: 0x5b3b26,
  stone: 0x6f7468,
  ki: 0x8ff0ff,
  danger: 0xd2524a,
  fog: 0xb8b2c8,
} as const

/** The hero's collision box: narrower than the body, so ledges feel generous. */
export const HERO = { width: 0.62, height: 1.8 }

// Movement, hand-tuned. These numbers are the feel of the game.
export const MOVE = {
  runSpeed: 7.2,
  groundAccel: 60,
  airAccel: 38,
  groundFriction: 70,
  gravity: 34,
  fallGravityScale: 1.5, // falling is heavier than rising, so jumps feel snappy instead of floaty
  apexGravityScale: 0.55, // a short hang at the top of the jump makes landings easier to aim
  apexThreshold: 2.2,
  jumpVelocity: 15.6, // about 3.6 m with a held jump
  jumpCutScale: 0.45, // releasing jump early cuts the rise: tap for a hop, hold for a full jump
  maxFall: 24,
  coyoteTime: 0.1, // you can still jump this long after running off a ledge
  jumpBuffer: 0.12, // a jump pressed this long before landing still fires on landing
  wallSlideSpeed: 3.2,
  wallJumpX: 8.2,
  wallJumpY: 14.5,
  wallJumpLock: 0.16, // after a wall jump, steering is briefly ignored so you actually leave the wall
  flySpeed: 8.5,
  flyAccel: 32,
}

export const KI = {
  max: 100,
  blastCost: 20,
  bigBlastCost: 50,
  chargeRate: 55,
  regen: 6,
  blastSpeed: 22,
  bigBlastSpeed: 17,
  transmissionCost: 35,
  transmissionRange: 34,
  waveCost: 50, // the beam
  superCost: 80, // transforming
  superDrain: 2.5, // per second while transformed
  flyDrain: 10, // per second while flying (half while transformed)
}
