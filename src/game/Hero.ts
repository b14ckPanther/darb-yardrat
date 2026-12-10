import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { AnimLib } from '../character/anims'
import { HERO, KI, MOVE } from '../config'
import { sfx } from '../audio/sfx'
import type { Actions } from '../input'
import { moveBody, type Body, type Tiles } from './tiles'

export type HeroEvents = {
  fire: (x: number, y: number, dir: 1 | -1, big: boolean) => void
  land: (x: number, y: number, hard: boolean) => void
  jump: (x: number, y: number) => void
}

type Pose = 'charge' | 'blast' | 'transmit'

/**
 * Nour: the body that moves through the grid, and the real 3D figure that plays motion-captured clips
 * on top of it. Velocities are set by hand each frame; the grid only stops the body at walls.
 */
export class Hero {
  readonly root = new THREE.Group()
  readonly body: Body = { x: 0, y: 0, vx: 0, vy: 0, w: HERO.width, h: HERO.height, grounded: true }
  facing: 1 | -1 = 1
  frozen = false
  invulnUntil = 0
  charging = false
  fullyCharged = false

  private figure: THREE.Object3D
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private current: THREE.AnimationAction | null = null
  private bones: Record<string, THREE.Object3D> = {}
  private poseWeight: Record<Pose, number> = { charge: 0, blast: 0, transmit: 0 }
  private coyote = 0
  private buffer = 0
  private wallLock = 0
  private airTime = 0
  private landTimer = 0
  private blastTimer = 0
  private hurtTimer = 0
  private jumpWasHeld = false
  private yaw = Math.PI / 2
  private wasGrounded = true
  private fallSpeed = 0

  constructor(
    gltf: GLTF,
    lib: AnimLib,
    private tiles: Tiles,
    private run: { ki: number; power: number },
    private events: HeroEvents,
  ) {
    this.figure = cloneSkinned(gltf.scene)
    this.figure.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = true
        m.frustumCulled = false
      }
    })
    for (const n of ['Hips', 'Spine1', 'Chest', 'Neck', 'Head', 'ArmR', 'ForeArmR', 'HandR', 'ArmL', 'ForeArmL', 'HandL'])
      this.bones[n] = this.figure.getObjectByName(n)!
    this.root.add(this.figure)
    this.mixer = new THREE.AnimationMixer(this.figure)
    for (const [name, clip] of lib) this.actions.set(name, this.mixer.clipAction(clip))
    for (const n of ['jump', 'runJump', 'land', 'hardLand', 'impact']) {
      const a = this.actions.get(n)
      if (a) {
        a.setLoop(THREE.LoopOnce, 1)
        a.clampWhenFinished = true
      }
    }
    this.play('idle', 0)
  }

  private play(name: string, fade = 0.15, timeScale = 1, from = 0) {
    const next = this.actions.get(name)
    if (!next) return
    next.timeScale = timeScale
    if (this.current === next) return
    next.reset()
    next.time = from
    next.enabled = true
    next.setEffectiveWeight(1)
    next.play()
    if (this.current) next.crossFadeFrom(this.current, fade, false)
    this.current = next
  }

  place(x: number, y: number) {
    this.body.x = x
    this.body.y = y
    this.body.vx = 0
    this.body.vy = 0
    this.body.grounded = true
    this.wasGrounded = true
    this.syncRoot()
  }

  /** Whether a wall is right next to the body on the given side, sampled at chest and knee height. */
  private wallAt(side: 1 | -1) {
    const b = this.body
    const x = side > 0 ? b.x + b.w / 2 + 0.06 : b.x - b.w / 2 - 0.06
    return this.tiles.solidAt(x, b.y + 0.4) && this.tiles.solidAt(x, b.y + b.h - 0.3)
  }

  update(dt: number, a: Actions, time: number) {
    const b = this.body
    if (this.frozen) {
      b.vx = 0
      b.vy = 0
      this.animate(dt, false, time)
      return
    }
    const grounded = b.grounded
    this.coyote = grounded ? MOVE.coyoteTime : this.coyote - dt
    this.buffer = a.jumpPressed ? MOVE.jumpBuffer : this.buffer - dt
    this.wallLock -= dt
    this.blastTimer -= dt
    this.hurtTimer -= dt
    this.landTimer -= dt
    this.airTime = grounded ? 0 : this.airTime + dt

    // ---- Powering up: plant your feet and gather ki ----
    this.charging = a.charge && grounded && !a.transmit
    if (this.charging) {
      const before = this.run.ki
      this.run.ki = Math.min(KI.max, this.run.ki + KI.chargeRate * dt)
      this.run.power += dt * 2400
      if (before < KI.max && this.run.ki >= KI.max && !this.fullyCharged) {
        this.fullyCharged = true
        sfx.charged()
      }
    } else this.run.ki = Math.min(KI.max, this.run.ki + KI.regen * dt)
    if (this.run.ki < KI.bigBlastCost) this.fullyCharged = false

    // ---- Running ----
    const dir = (a.right ? 1 : 0) - (a.left ? 1 : 0)
    if (dir !== 0 && this.wallLock <= 0 && !a.transmit) this.facing = dir as 1 | -1
    const target = this.charging || a.transmit ? 0 : dir * MOVE.runSpeed
    if (this.wallLock <= 0) {
      const accel = grounded ? (dir !== 0 ? MOVE.groundAccel : MOVE.groundFriction) : MOVE.airAccel
      b.vx = approach(b.vx, target, accel * dt)
    }

    // ---- Walls ----
    const wall: 0 | 1 | -1 = grounded ? 0 : this.wallAt(1) ? 1 : this.wallAt(-1) ? -1 : 0
    const sliding = wall !== 0 && dir === wall && b.vy < 0

    // ---- Gravity, shaped per phase of the jump ----
    let g = MOVE.gravity
    if (b.vy < 0) g *= MOVE.fallGravityScale
    else if (Math.abs(b.vy) < MOVE.apexThreshold && a.jumpHeld) g *= MOVE.apexGravityScale
    b.vy = Math.max(-MOVE.maxFall, b.vy - g * dt)
    if (sliding) b.vy = Math.max(b.vy, -MOVE.wallSlideSpeed)

    // ---- Jumping ----
    if (this.buffer > 0 && !a.transmit) {
      if (this.coyote > 0) {
        b.vy = MOVE.jumpVelocity
        this.coyote = 0
        this.buffer = 0
        this.play(Math.abs(b.vx) > 2 ? 'runJump' : 'jump', 0.08, 1.35, 0.12)
        this.events.jump(b.x, b.y)
        sfx.jump()
      } else if (wall !== 0) {
        b.vy = MOVE.wallJumpY
        b.vx = -wall * MOVE.wallJumpX
        this.facing = -wall as 1 | -1
        this.wallLock = MOVE.wallJumpLock
        this.buffer = 0
        this.play('runJump', 0.06, 1.4, 0.12)
        this.events.jump(b.x + wall * 0.3, b.y + 1)
        sfx.wallJump()
      }
    }
    if (this.jumpWasHeld && !a.jumpHeld && b.vy > 0) b.vy *= MOVE.jumpCutScale
    this.jumpWasHeld = a.jumpHeld

    // ---- Firing ----
    if (a.firePressed && !this.charging && !a.transmit) {
      const big = this.fullyCharged && this.run.ki >= KI.bigBlastCost
      const cost = big ? KI.bigBlastCost : KI.blastCost
      if (this.run.ki >= cost) {
        this.run.ki -= cost
        if (big) this.fullyCharged = false
        this.blastTimer = big ? 0.45 : 0.28
        this.events.fire(b.x + this.facing * 0.7, b.y + 1.25, this.facing, big)
        if (!grounded) b.vy = Math.max(b.vy, 0) + 1.5
      }
    }

    this.fallSpeed = Math.max(this.fallSpeed, -b.vy)
    // Move in small steps, so even a slow frame can't carry the body through a thin plank.
    const steps = Math.max(1, Math.ceil(dt / 0.012))
    let landed = false
    for (let i = 0; i < steps; i++) {
      moveBody(this.tiles, b, dt / steps)
      landed = landed || b.grounded
    }
    b.grounded = b.grounded || (landed && b.vy <= 0)

    // ---- Landing ----
    if (b.grounded && !this.wasGrounded) {
      const hard = this.fallSpeed > 18
      this.events.land(b.x, b.y, hard)
      this.landTimer = hard ? 0.35 : 0.18
      sfx.land()
    }
    if (b.grounded) this.fallSpeed = 0
    this.wasGrounded = b.grounded

    this.animate(dt, sliding, time, a.transmit)
  }

  hurt(fromX: number, time: number) {
    const b = this.body
    this.invulnUntil = time + 1.3
    this.hurtTimer = 0.45
    b.vx = (b.x < fromX ? -1 : 1) * 7
    b.vy = 9
    this.wallLock = 0.25
    this.play('impact', 0.05, 1.6, 0.05)
  }

  // ---------- The figure ----------

  private animate(dt: number, sliding: boolean, time: number, transmitting = false) {
    const b = this.body
    const speed = Math.abs(b.vx)
    if (!this.frozen) {
      if (this.hurtTimer > 0) {
        // the impact clip is already playing
      } else if (!b.grounded) {
        if (sliding) this.play('fallIdle', 0.12, 0.6)
        else if (b.vy < -2 && this.airTime > 0.25) this.play('fallIdle', 0.25, 1)
      } else if (this.landTimer > 0 && speed < 2) {
        this.play('land', 0.06, 1.5, 0.15)
      } else if (speed > 0.6) {
        // The run clip covers 5.29 m per second of stride; match it to the real speed so feet don't skate.
        this.play(speed > 3 ? 'run' : 'walk', 0.15, speed > 3 ? speed / 5.29 : speed / 1.6)
      } else {
        this.play('idle', 0.25)
      }
    }
    this.mixer.update(dt)

    // Face the way you're going, turning through the camera so you see Nour's face as he turns.
    const want = this.facing > 0 ? Math.PI / 2 : -Math.PI / 2
    const turn = transmitting || this.charging ? 0.35 * (this.facing > 0 ? 1 : -1) : want
    this.yaw += (turn - this.yaw) * Math.min(1, dt * 14)
    this.figure.rotation.y = this.yaw

    // Poses layered on top of the clips.
    const ease = (p: Pose, on: boolean, rate = 10) => {
      this.poseWeight[p] += ((on ? 1 : 0) - this.poseWeight[p]) * Math.min(1, dt * rate)
    }
    ease('charge', this.charging)
    ease('blast', this.blastTimer > 0, 18)
    ease('transmit', transmitting, 12)
    this.applyPoses(time)

    // Flicker while invulnerable after a hit.
    this.figure.visible = !(time < this.invulnUntil && Math.floor(time * 16) % 2 === 0)
    this.syncRoot()
  }

  private syncRoot() {
    this.root.position.set(this.body.x, this.body.y, 0)
  }

  /** Aims a bone so the direction to its child points at a world target, blended by weight. */
  private aim(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3, w: number) {
    if (w < 0.001) return
    bone.updateWorldMatrix(true, true)
    const from = child.getWorldPosition(V1).sub(bone.getWorldPosition(V2)).normalize()
    const to = V3.copy(target).sub(V2).normalize()
    const delta = Q1.setFromUnitVectors(from, to)
    const world = bone.getWorldQuaternion(Q2)
    const want = Q3.copy(delta).multiply(world)
    world.slerp(want, w)
    const parentWorld = bone.parent!.getWorldQuaternion(Q4)
    bone.quaternion.copy(parentWorld.invert().multiply(world))
  }

  private applyPoses(time: number) {
    const B = this.bones
    const f = this.facing
    const fig = this.figure
    fig.updateWorldMatrix(true, true)
    const forward = V4.set(f, 0, 0)
    const side = (s: 1 | -1) => V5.set(0, 0, s * f) // the body's right is toward the camera when facing right
    const head = B.Head.getWorldPosition(new THREE.Vector3())
    const chest = B.Chest.getWorldPosition(new THREE.Vector3())

    // Power-up: elbows bent, fists low at the sides, chest out.
    const wc = this.poseWeight.charge
    if (wc > 0.001) {
      for (const s of [1, -1] as const) {
        const [arm, fore, hand] = s > 0 ? [B.ArmR, B.ForeArmR, B.HandR] : [B.ArmL, B.ForeArmL, B.HandL]
        const elbow = chest.clone().add(side(s).clone().multiplyScalar(0.42)).add(new THREE.Vector3(0, -0.35, 0)).addScaledVector(forward, -0.05)
        const fist = chest.clone().add(side(s).clone().multiplyScalar(0.3)).add(new THREE.Vector3(0, -0.55, 0)).addScaledVector(forward, 0.18)
        this.aim(arm, fore, elbow, wc)
        this.aim(fore, hand, fist, wc)
      }
      const shake = Math.sin(time * 60) * 0.004 * wc
      fig.position.set(shake, -0.06 * wc, 0)
    } else fig.position.set(0, 0, 0)

    // Ki blast: the right palm thrust forward.
    const wb = this.poseWeight.blast
    if (wb > 0.001) {
      const reach = chest.clone().addScaledVector(forward, 1.2).add(new THREE.Vector3(0, 0.05, 0))
      this.aim(B.ArmR, B.ForeArmR, reach, wb)
      this.aim(B.ForeArmR, B.HandR, reach.clone().addScaledVector(forward, 0.5), wb)
    }

    // Instant Transmission: two fingers raised to the forehead, head slightly bowed.
    const wt = this.poseWeight.transmit
    if (wt > 0.001) {
      const elbow = chest.clone().add(side(1).clone().multiplyScalar(0.28)).add(new THREE.Vector3(0, 0.12, 0)).addScaledVector(forward, 0.32)
      const brow = head.clone().addScaledVector(forward, 0.13).add(new THREE.Vector3(0, 0.08, 0))
      this.aim(B.ArmR, B.ForeArmR, elbow, wt)
      this.aim(B.ForeArmR, B.HandR, brow, wt)
      B.Head.rotateX(0.12 * wt)
    }
  }
}

const V1 = new THREE.Vector3()
const V2 = new THREE.Vector3()
const V3 = new THREE.Vector3()
const V4 = new THREE.Vector3()
const V5 = new THREE.Vector3()
const Q1 = new THREE.Quaternion()
const Q2 = new THREE.Quaternion()
const Q3 = new THREE.Quaternion()
const Q4 = new THREE.Quaternion()

const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target)
