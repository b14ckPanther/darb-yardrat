import Phaser from 'phaser'
import { HERO_FRAMES, T } from '../art/textures'
import { KI, MOVE, PAL } from '../config'
import { sfx } from '../audio/sfx'
import type { Actions } from '../input'
import type { RunState } from '../state'

type SolidAt = (x: number, y: number) => boolean

/**
 * Nour. All movement is hand-tuned rather than left to the physics engine's defaults:
 * velocities are set directly each frame, and Arcade physics only resolves collisions.
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  facing: 1 | -1 = 1
  invulnUntil = 0
  frozen = false

  private coyote = 0
  private buffer = 0
  private wallLock = 0
  private wallDir: 0 | 1 | -1 = 0
  private wasGrounded = true
  private charging = false
  private chargeTime = 0
  private fullyCharged = false
  private firePose = 0
  private tickTimer = 0
  private jumpWasHeld = false
  private aura: Phaser.GameObjects.Image
  private auraFx: Phaser.GameObjects.Particles.ParticleEmitter
  private glow: Phaser.Filters.Glow
  private dust: Phaser.GameObjects.Particles.ParticleEmitter

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private run: RunState,
    private solidAt: SolidAt,
    private onFire: (x: number, y: number, dir: 1 | -1, big: boolean) => void,
  ) {
    super(scene, x, y, T.hero, 0)
    scene.add.existing(this)
    scene.physics.add.existing(this)
    this.setOrigin(0.5, 1).setDepth(10)
    const body = this.body as Phaser.Physics.Arcade.Body
    body.setSize(10, 20).setOffset(3, 3)
    body.setAllowGravity(false)
    body.setMaxVelocityY(MOVE.maxFall)

    // A soft gold halo behind the hero while powering up, with a glow filter for the anime-aura look.
    this.aura = scene.add.image(x, y, T.soft).setDepth(9).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setTint(PAL.gold)
    // Rising flames shaped around the body: the power-up aura.
    this.auraFx = scene.add.particles(0, 0, T.flame, {
      x: { min: -8, max: 8 },
      y: { min: -22, max: 0 },
      lifespan: { min: 300, max: 560 },
      speedY: { min: -120, max: -60 },
      speedX: { min: -10, max: 10 },
      scaleX: { start: 1, end: 0.4 },
      scaleY: { start: 1.2, end: 0.2 },
      alpha: { start: 0.9, end: 0 },
      tint: [PAL.goldLight, PAL.gold, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 14,
      emitting: false,
    }).setDepth(11)
    this.enableFilters()
    this.glow = this.filters!.internal.addGlow(PAL.goldLight, 0, 0, 1, false, 8, 6)
    this.dust = scene.add.particles(0, 0, T.dot, {
      lifespan: 320,
      speedX: { min: -30, max: 30 },
      speedY: { min: -26, max: -6 },
      scale: { start: 1, end: 0 },
      alpha: { start: 0.7, end: 0 },
      tint: PAL.sand,
      emitting: false,
    }).setDepth(9)
  }

  get grounded() {
    const b = this.body as Phaser.Physics.Arcade.Body
    return b.blocked.down || b.touching.down
  }

  /** Which side has a wall right next to the body, sampled at chest and knee height. */
  private touchingWall(): 0 | 1 | -1 {
    const b = this.body as Phaser.Physics.Arcade.Body
    const ys = [b.top + 4, b.bottom - 4]
    if (ys.every((y) => this.solidAt(b.right + 1, y))) return 1
    if (ys.every((y) => this.solidAt(b.left - 2, y))) return -1
    return 0
  }

  update(dt: number, a: Actions, time: number) {
    const b = this.body as Phaser.Physics.Arcade.Body
    if (this.frozen) {
      b.setVelocity(0, 0)
      this.syncFx(time)
      return
    }

    const grounded = this.grounded
    if (grounded) this.coyote = MOVE.coyoteTime
    else this.coyote -= dt
    this.buffer = a.jumpPressed ? MOVE.jumpBuffer : this.buffer - dt
    this.wallLock -= dt
    this.firePose -= dt

    // ---- Powering up: plant your feet and gather ki ----
    this.charging = a.charge && grounded
    if (this.charging) {
      this.chargeTime += dt
      const before = this.run.ki
      this.run.ki = Math.min(KI.max, this.run.ki + KI.chargeRate * dt)
      this.run.power += Math.round(dt * 2400)
      this.tickTimer -= dt
      if (this.tickTimer <= 0 && this.run.ki < KI.max) {
        sfx.chargeTick(this.run.ki)
        this.tickTimer = 0.09
      }
      if (before < KI.max && this.run.ki >= KI.max && !this.fullyCharged) {
        this.fullyCharged = true
        sfx.charged()
        this.scene.cameras.main.shake(120, 0.004)
      }
    } else {
      this.chargeTime = 0
      this.run.ki = Math.min(KI.max, this.run.ki + 6 * dt)
      // The power reading drifts back toward its resting value when you stop powering up.
      const resting = 1200 + this.run.coins * 10 + this.run.gems * 150 + this.run.secretsFound.length * 500
      this.run.power += (resting - this.run.power) * Math.min(1, dt * 1.5)
    }

    // ---- Horizontal movement ----
    const dir = (a.right ? 1 : 0) - (a.left ? 1 : 0)
    if (dir !== 0 && this.wallLock <= 0) this.facing = dir as 1 | -1
    const target = this.charging ? 0 : dir * MOVE.runSpeed
    if (this.wallLock <= 0) {
      const accel = grounded ? (dir !== 0 ? MOVE.groundAccel : MOVE.groundFriction) : MOVE.airAccel
      b.velocity.x = approach(b.velocity.x, target, accel * dt)
    }

    // ---- Walls: slide down them, jump off them ----
    const wall = grounded ? 0 : this.touchingWall()
    this.wallDir = wall !== 0 && dir === wall ? wall : 0
    const sliding = this.wallDir !== 0 && b.velocity.y > 0

    // ---- Gravity, shaped per phase of the jump ----
    let g = MOVE.gravity
    if (b.velocity.y > 0) g *= MOVE.fallGravityScale
    else if (Math.abs(b.velocity.y) < MOVE.apexThreshold && a.jumpHeld) g *= MOVE.apexGravityScale
    b.velocity.y = Math.min(MOVE.maxFall, b.velocity.y + g * dt)
    if (sliding) b.velocity.y = Math.min(b.velocity.y, MOVE.wallSlideSpeed)

    // ---- Jumping ----
    if (this.buffer > 0) {
      if (this.coyote > 0) {
        b.velocity.y = -MOVE.jumpVelocity
        this.coyote = 0
        this.buffer = 0
        this.stretch(0.8, 1.25)
        this.dust.explode(6, this.x, this.y)
        sfx.jump()
      } else if (wall !== 0) {
        b.velocity.y = -MOVE.wallJumpY
        b.velocity.x = -wall * MOVE.wallJumpX
        this.facing = -wall as 1 | -1
        this.wallLock = MOVE.wallJumpLock
        this.buffer = 0
        this.stretch(0.8, 1.2)
        this.dust.explode(5, this.x + wall * 6, this.y - 10)
        sfx.wallJump()
      }
    }
    // Let go of jump early and the rise is cut short: tap for a hop, hold for a full jump.
    if (this.jumpWasHeld && !a.jumpHeld && b.velocity.y < 0) b.velocity.y *= MOVE.jumpCutScale
    this.jumpWasHeld = a.jumpHeld

    // ---- Landing ----
    if (grounded && !this.wasGrounded) {
      this.stretch(1.25, 0.8)
      this.dust.explode(8, this.x, this.y)
      sfx.land()
    }
    this.wasGrounded = grounded
    if (grounded && Math.abs(b.velocity.x) > 60 && Math.random() < dt * 14) this.dust.emitParticleAt(this.x - this.facing * 4, this.y, 1)

    // ---- Firing ----
    if (a.firePressed && !this.charging) {
      const big = this.fullyCharged && this.run.ki >= 50
      const cost = big ? 50 : KI.blastCost
      if (this.run.ki >= cost) {
        this.run.ki -= cost
        if (big) this.fullyCharged = false
        this.firePose = 0.18
        this.onFire(this.x + this.facing * 10, this.y - 13, this.facing, big)
        if (!grounded) b.velocity.y = Math.min(b.velocity.y, 0) - 30 // a tiny recoil hop makes air shots feel strong
      }
    }
    if (this.run.ki < 50) this.fullyCharged = false

    this.animate(grounded, sliding, time)
    this.syncFx(time)
  }

  private animate(grounded: boolean, sliding: boolean, time: number) {
    const b = this.body as Phaser.Physics.Arcade.Body
    this.setFlipX(this.facing < 0)
    let frame: number
    if (time < this.invulnUntil - 900) frame = HERO_FRAMES.hurt
    else if (this.firePose > 0) frame = HERO_FRAMES.blast
    else if (this.charging) frame = HERO_FRAMES.charge
    else if (sliding) frame = HERO_FRAMES.wall
    else if (!grounded) frame = b.velocity.y < 0 ? HERO_FRAMES.jump : HERO_FRAMES.fall
    else if (Math.abs(b.velocity.x) > 20) frame = HERO_FRAMES.run[Math.floor(time / 75) % HERO_FRAMES.run.length]
    else frame = HERO_FRAMES.idle[Math.floor(time / 500) % 2]
    this.setFrame(frame)
    // Flicker while invulnerable after a hit.
    this.setAlpha(time < this.invulnUntil && Math.floor(time / 60) % 2 === 0 ? 0.35 : 1)
    // Ease the squash and stretch back to normal.
    this.scaleX += (1 - this.scaleX) * 0.25
    this.scaleY += (1 - this.scaleY) * 0.25
  }

  private syncFx(time: number) {
    const on = this.charging || this.fullyCharged
    const target = this.charging ? 0.75 + Math.sin(time / 50) * 0.15 : this.fullyCharged ? 0.3 : 0
    this.aura.setAlpha(this.aura.alpha + (target - this.aura.alpha) * 0.2)
    this.aura.setPosition(this.x, this.y - 12).setScale(this.charging ? 2.1 + Math.sin(time / 70) * 0.15 : 1.4, this.charging ? 2.5 : 1.6)
    const glowTarget = this.charging ? 3 + Math.sin(time / 60) : this.fullyCharged ? 1.5 : 0
    this.glow.outerStrength += (glowTarget - this.glow.outerStrength) * 0.2
    this.glow.active = this.glow.outerStrength > 0.05
    this.aura.setTint(this.fullyCharged ? PAL.goldLight : PAL.gold)
    this.auraFx.setPosition(this.x, this.y - 2)
    if (on && !this.auraFx.emitting) this.auraFx.start()
    if (!on && this.auraFx.emitting) this.auraFx.stop()
    this.auraFx.frequency = this.charging ? 14 : 90
  }

  private stretch(sx: number, sy: number) {
    this.setScale(sx, sy)
  }

  /** Knockback and a short window of invulnerability. */
  hurt(fromX: number, time: number) {
    const b = this.body as Phaser.Physics.Arcade.Body
    this.invulnUntil = time + 1200
    b.velocity.x = (this.x < fromX ? -1 : 1) * 160
    b.velocity.y = -220
    this.wallLock = 0.25
  }

  respawn(x: number, y: number) {
    const b = this.body as Phaser.Physics.Arcade.Body
    this.setPosition(x, y)
    b.reset(x, y)
    this.fullyCharged = false
    this.wasGrounded = true
  }
}

const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target)
