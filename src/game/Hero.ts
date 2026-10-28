import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clipMeta, type AnimLib } from '../character/anims'
import type { SuperBodyData } from '../engine/assets'
import { HERO, KI, MOVE } from '../config'
import { sfx } from '../audio/sfx'
import type { Actions } from '../input'
import { moveBody, type Body, type Tiles } from './tiles'

export type HeroEvents = {
  fire: (x: number, y: number, dir: 1 | -1, big: boolean) => void
  land: (x: number, y: number, hard: boolean) => void
  jump: (x: number, y: number) => void
}

type Pose = 'charge' | 'blast' | 'transmit' | 'cup' | 'thrust'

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
  /** The beam move: 'cup' gathers ki at the hip, 'thrust' fires it. Locks movement while set. */
  special: 'none' | 'cup' | 'thrust' | 'power' = 'none'
  /** Super Saiyan: faster and higher, set by the game while transformed. */
  speedBoost = 1
  jumpBoost = 1
  /** Flying: no gravity, free movement in every direction. The game drains ki while it's on. */
  flying = false
  private lean = 0
  /** Hanging from a ledge, or climbing over it. */
  private ledge: { phase: 'hang' | 'climb'; t: number; x0: number; y0: number; top: number; toX: number; side: 1 | -1 } | null = null
  private regrab = 0
  /** World position between the palms, updated every frame. */
  readonly hands = new THREE.Vector3()
  fullyCharged = false

  private figure: THREE.Object3D
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private current: THREE.AnimationAction | null = null
  private bones: Record<string, THREE.Object3D> = {}
  private poseWeight: Record<Pose, number> = { charge: 0, blast: 0, transmit: 0, cup: 0, thrust: 0 }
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
    superBody?: SuperBodyData,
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
    for (const n of ['Hips', 'Spine1', 'Chest', 'Neck', 'Head', 'ArmR', 'ForeArmR', 'HandR', 'ArmL', 'ForeArmL', 'HandL', 'ThighR', 'ShinR', 'FootR', 'ThighL', 'ShinL', 'FootL'])
      this.bones[n] = this.figure.getObjectByName(n)!
    this.root.add(this.figure)
    this.mixer = new THREE.AnimationMixer(this.figure)
    for (const [name, clip] of lib) this.actions.set(name, this.mixer.clipAction(clip))
    for (const n of ['jump', 'runJump', 'land', 'hardLand', 'impact', 'climbTop']) {
      const a = this.actions.get(n)
      if (a) {
        a.setLoop(THREE.LoopOnce, 1)
        a.clampWhenFinished = true
      }
    }
    this.play('idle', 0)
    if (superBody) this.buildSuperBody(superBody)
  }

  // ---------- The Super Saiyan body ----------

  private superBody: THREE.SkinnedMesh | null = null
  private avatarParts: Array<{ mesh: THREE.SkinnedMesh; kind: string; full: THREE.BufferAttribute | null; head: THREE.BufferAttribute | null }> = []

  /**
   * Fits the sculpted body onto Nour's own skeleton: posed in the idle clip's first frame (arms down,
   * like the sculpt), scaled so the sculpt's neck meets his neck and its feet his feet, then skinned
   * vertex by vertex to the nearest bones of the limb it belongs to. It plays every clip and pose.
   */
  private buildSuperBody(d: SuperBodyData) {
    const fig = this.figure
    this.mixer.update(0)
    fig.updateMatrixWorld(true)
    let avatar: THREE.SkinnedMesh | null = null
    fig.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      avatar ??= m
      const kind = (m.material as THREE.Material).name.replace('avaturn_', '').replace(/_\d*_?material$/, '').replace('_material', '')
      this.avatarParts.push({ mesh: m, kind, full: m.geometry.index, head: null })
    })
    if (!avatar) return
    const skel = (avatar as THREE.SkinnedMesh).skeleton
    const bones = skel.bones
    const bi = (n: string) => bones.findIndex((b) => b.name === n)
    const at = (n: string) => bones[bi(n)].getWorldPosition(new THREE.Vector3())

    // Keep only the head of the skin mesh (the face), for while the sculpted body is showing.
    const keepBones = [bi('Head'), bi('Neck')] // the face and his own neck, which joins it to the sculpted shoulders
    for (const p of this.avatarParts) {
      if (p.kind !== 'body' || !p.full) continue
      const si = p.mesh.geometry.attributes.skinIndex
      const sw = p.mesh.geometry.attributes.skinWeight
      const dominant = (v: number) => {
        let best = 0
        for (let k = 1; k < 4; k++) if (sw.getComponent(v, k) > sw.getComponent(v, best)) best = k
        return si.getComponent(v, best)
      }
      const kept: number[] = []
      const full = p.full.array
      for (let t = 0; t < full.length; t += 3) if ([0, 1, 2].every((k) => keepBones.includes(dominant(full[t + k])))) kept.push(full[t], full[t + 1], full[t + 2])
      p.head = new THREE.BufferAttribute(new Uint32Array(kept), 1)
    }

    // Fit: the sculpt faces +x with its left at -z; Nour faces +z with his left at +x.
    const neck = at('Neck')
    const hips = at('Hips')
    const k = neck.y / d.neckBase
    const n = d.pos.length / 3
    const pos = new Float32Array(n * 3)
    const nor = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const gx = d.pos[i * 3] - d.xc
      const gy = d.pos[i * 3 + 1]
      const gz = d.pos[i * 3 + 2] - d.zc
      pos[i * 3] = hips.x - gz * k
      pos[i * 3 + 1] = gy * k
      pos[i * 3 + 2] = hips.z + gx * k
      nor[i * 3] = -d.nor[i * 3 + 2]
      nor[i * 3 + 1] = d.nor[i * 3 + 1]
      nor[i * 3 + 2] = d.nor[i * 3]
      c.setRGB(d.col[i * 4] / 255, d.col[i * 4 + 1] / 255, d.col[i * 4 + 2] / 255, THREE.SRGBColorSpace)
      col.set([c.r, c.g, c.b], i * 3)
    }

    // Skinning: each part may only follow its own chain of bones, blended by distance to each bone.
    type Seg = [number, THREE.Vector3, THREE.Vector3]
    const seg = (from: string, to: string | THREE.Vector3): Seg => [bi(from), at(from), typeof to === 'string' ? at(to) : to]
    const tip = (from: string, parent: string, len: number) => at(from).add(at(from).sub(at(parent)).normalize().multiplyScalar(len))
    const torso: Seg[] = [seg('Hips', 'Spine'), seg('Spine', 'Spine1'), seg('Spine1', 'Chest'), seg('Chest', 'Neck'), seg('Neck', 'Head')]
    const arm = (s: 'L' | 'R'): Seg[] => [seg('Chest', 'Neck'), seg(`Arm${s}`, `ForeArm${s}`), seg(`ForeArm${s}`, `Hand${s}`), seg(`Hand${s}`, tip(`Hand${s}`, `ForeArm${s}`, 0.18))]
    const leg = (s: 'L' | 'R', toe: string): Seg[] => [seg('Hips', 'Spine'), seg(`Thigh${s}`, `Shin${s}`), seg(`Shin${s}`, `Foot${s}`), seg(`Foot${s}`, toe)]
    const chains = [torso, arm('L'), arm('R'), leg('L', 'LeftToeBase'), leg('R', 'RightToeBase')]
    const skinIndex = new Uint16Array(n * 4)
    const skinWeight = new Float32Array(n * 4)
    const p = new THREE.Vector3()
    const line = new THREE.Line3()
    const closest = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      p.fromArray(pos, i * 3)
      const ranked = chains[d.col[i * 4 + 3]]
        .map(([b, a, e]) => {
          line.set(a, e)
          line.closestPointToPoint(p, true, closest)
          return [b, 1 / (Math.pow(closest.distanceTo(p), 4) + 1e-7)] as const
        })
        .sort((x, y) => y[1] - x[1])
      const [b0, w0] = ranked[0]
      const [b1, w1] = ranked[1] ?? ranked[0]
      skinIndex.set([b0, b1, 0, 0], i * 4)
      skinWeight.set([w0 / (w0 + w1), w1 / (w0 + w1), 0, 0], i * 4)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4))
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4))
    geo.setIndex(new THREE.BufferAttribute(d.idx, 1))
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    fig.add(mesh)
    fig.updateMatrixWorld(true)
    const inverses = bones.map((b) => b.matrixWorld.clone().invert())
    mesh.bind(new THREE.Skeleton(bones, inverses), mesh.matrixWorld.clone())
    mesh.visible = false
    this.superBody = mesh
  }

  /** Shows the sculpted Super Saiyan body under Nour's own face, or puts his own body back. */
  setSuperForm(on: boolean) {
    if (!this.superBody) return
    this.superBody.visible = on
    for (const p of this.avatarParts) {
      if (p.kind === 'body') p.mesh.geometry.setIndex(on ? p.head : p.full)
      else p.mesh.visible = !on // the cap, the clothes and the shoes
    }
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

  /**
   * Fixes an object (built facing +z, up +y, centred on the crown) to the top of the head, so it
   * follows every turn and nod of the animation. Call while the figure is in its rest pose.
   */
  attachToHead(obj: THREE.Object3D) {
    const head = this.bones.Head
    this.figure.updateWorldMatrix(true, true)
    // The head bone sits at the base of the skull; the hairline is about 9 cm above it, 3 cm back.
    const crown = head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.09, 0))
      .add(new THREE.Vector3(0, 0, -0.03).applyQuaternion(this.figure.getWorldQuaternion(new THREE.Quaternion())))
    obj.position.copy(crown)
    obj.quaternion.copy(this.figure.getWorldQuaternion(new THREE.Quaternion()))
    obj.updateMatrixWorld(true)
    const local = head.matrixWorld.clone().invert().multiply(obj.matrixWorld)
    local.decompose(obj.position, obj.quaternion, obj.scale)
    head.add(obj)
  }

  /** The climb clip's rise, fitted to Nour's legs: how far below the ledge his feet hang. */
  private get hangDrop() {
    return clipMeta.get('climbTop')?.rise ?? 1.45
  }

  /**
   * Looks for a ledge right in front of the hands: a solid block (or a plank's end) whose top is within
   * reach, with room above it to stand. Catches it if there is one.
   */
  private tryGrab(side: 1 | -1) {
    const b = this.body
    const col = Math.floor(b.x + side * (b.w / 2 + 0.15))
    const free = (c: number, r: number) => {
      const cell = this.tiles.cell(c, r)
      return cell === '.' || cell === 't'
    }
    let best: number | null = null
    for (let r = Math.floor(-(b.y + 2.2)); r <= Math.floor(-(b.y + 0.8)); r++) {
      const cell = this.tiles.cell(col, r)
      const ledge = this.tiles.solid(cell) || cell === '='
      if (!ledge || !free(col, r - 1) || !free(col, r - 2)) continue
      const top = -r
      if (best === null || Math.abs(top - b.y - this.hangDrop) < Math.abs(best - b.y - this.hangDrop)) best = top
    }
    if (best === null) return
    const top = best
    // where he hangs: against the ledge, feet one climb-rise below its top
    const x0 = side > 0 ? col - b.w / 2 - 0.02 : col + 1 + b.w / 2 + 0.02
    const y0 = top - this.hangDrop
    // the body must fit there, and the space where he stands after climbing must be clear
    for (let y = y0 + 0.05; y < y0 + b.h; y += 0.4) if (this.tiles.solidAt(x0, y)) return
    const toX = side > 0 ? col + b.w / 2 + 0.08 : col + 1 - b.w / 2 - 0.08
    this.ledge = { phase: 'hang', t: 0, x0, y0, top, toX, side }
    this.facing = side
    b.x = x0
    b.y = y0
    b.vx = 0
    b.vy = 0
    this.play('climbTop', 0.08, 0)
    sfx.land()
    this.events.jump(x0 + side * 0.3, top)
  }

  private updateLedge(dt: number, a: Actions, time: number) {
    const L = this.ledge!
    const b = this.body
    L.t += dt
    if (L.phase === 'hang') {
      const dir = (a.right ? 1 : 0) - (a.left ? 1 : 0)
      if (a.down || dir === -L.side) {
        // let go
        this.ledge = null
        this.regrab = 0.35
        b.vy = 0
        this.play('fallIdle', 0.15)
      } else if (a.jumpPressed || a.up || (dir === L.side && L.t > 0.12)) {
        L.phase = 'climb'
        L.t = 0
        // a tucked mid-jump pose while he hauls himself up and over
        this.play('runJump', 0.06, 0, 0.32)
        sfx.wallJump()
      }
    } else {
      // Pull up first, clear of the edge, then step over onto the top: the body never passes
      // through the rock.
      const UP = 0.22
      const OVER = 0.18
      const ease = (u: number) => 1 - (1 - u) * (1 - u)
      if (L.t < UP) {
        b.x = L.x0
        b.y = L.y0 + (L.top + 0.35 - L.y0) * ease(L.t / UP)
      } else {
        const u = Math.min(1, (L.t - UP) / OVER)
        b.x = L.x0 + (L.toX - L.x0) * ease(u)
        b.y = L.top + 0.35 * (1 - u)
      }
      if (L.t >= UP + OVER) {
        b.x = L.toX
        b.y = L.top
        b.vx = 0
        b.vy = 0
        b.grounded = true
        this.wasGrounded = true
        this.ledge = null
        this.landTimer = 0.15
        this.events.land(b.x, b.y, false)
        sfx.land()
      }
    }
    this.animate(dt, false, time)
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
    if (this.ledge) {
      this.updateLedge(dt, a, time)
      return
    }
    this.regrab -= dt
    const grounded = b.grounded
    this.coyote = grounded ? MOVE.coyoteTime : this.coyote - dt
    this.buffer = a.jumpPressed ? MOVE.jumpBuffer : this.buffer - dt
    this.wallLock -= dt
    this.blastTimer -= dt
    this.hurtTimer -= dt
    this.landTimer -= dt
    this.airTime = grounded ? 0 : this.airTime + dt

    // ---- Powering up: plant your feet and gather ki ----
    const locked = this.special !== 'none'
    this.charging = a.charge && grounded && !a.transmit && !locked && !this.flying
    if (this.charging) {
      const before = this.run.ki
      this.run.ki = Math.min(KI.max, this.run.ki + KI.chargeRate * dt)
      this.run.power += dt * 2400
      if (before < KI.max && this.run.ki >= KI.max && !this.fullyCharged) {
        this.fullyCharged = true
        sfx.charged()
      }
    } else if (this.speedBoost === 1) this.run.ki = Math.min(KI.max, this.run.ki + KI.regen * dt)
    if (this.run.ki < KI.bigBlastCost) this.fullyCharged = false

    // ---- Running ----
    const dir = (a.right ? 1 : 0) - (a.left ? 1 : 0)
    if (dir !== 0 && this.wallLock <= 0 && !a.transmit && !locked) this.facing = dir as 1 | -1
    const target = this.charging || a.transmit || locked ? 0 : dir * MOVE.runSpeed * this.speedBoost
    if (this.flying) {
      // ---- Flying: steer in every direction, with a gentle hover bob when still ----
      const sp = MOVE.flySpeed * this.speedBoost
      const vdir = (a.up || a.jumpHeld ? 1 : 0) - (a.down ? 1 : 0)
      b.vx = approach(b.vx, locked || a.transmit ? 0 : dir * sp, MOVE.flyAccel * dt)
      b.vy = approach(b.vy, locked || a.transmit ? 0 : vdir * sp * 0.8 + Math.sin(time * 2.6) * 0.35, MOVE.flyAccel * dt)
    } else if (this.wallLock <= 0) {
      const accel = grounded ? (dir !== 0 ? MOVE.groundAccel : MOVE.groundFriction) : MOVE.airAccel
      b.vx = approach(b.vx, target, accel * dt)
    }

    // ---- Walls ----
    const wall: 0 | 1 | -1 = grounded || this.flying ? 0 : this.wallAt(1) ? 1 : this.wallAt(-1) ? -1 : 0
    const sliding = wall !== 0 && dir === wall && b.vy < 0

    // ---- Gravity, shaped per phase of the jump ----
    if (!this.flying) {
      let g = MOVE.gravity
      if (b.vy < 0) g *= MOVE.fallGravityScale
      else if (Math.abs(b.vy) < MOVE.apexThreshold && a.jumpHeld) g *= MOVE.apexGravityScale
      b.vy = Math.max(-MOVE.maxFall, b.vy - g * dt)
      if (sliding) b.vy = Math.max(b.vy, -MOVE.wallSlideSpeed)
    }

    // ---- Jumping ----
    if (this.buffer > 0 && !a.transmit && !locked && !this.flying) {
      if (this.coyote > 0) {
        b.vy = MOVE.jumpVelocity * this.jumpBoost
        this.coyote = 0
        this.buffer = 0
        this.play(Math.abs(b.vx) > 2 ? 'runJump' : 'jump', 0.08, 1.35, 0.12)
        this.events.jump(b.x, b.y)
        sfx.jump()
      } else if (wall !== 0) {
        b.vy = MOVE.wallJumpY * this.jumpBoost
        b.vx = -wall * MOVE.wallJumpX
        this.facing = -wall as 1 | -1
        this.wallLock = MOVE.wallJumpLock
        this.buffer = 0
        this.play('runJump', 0.06, 1.4, 0.12)
        this.events.jump(b.x + wall * 0.3, b.y + 1)
        sfx.wallJump()
      }
    }
    if (this.jumpWasHeld && !a.jumpHeld && b.vy > 0 && !this.flying) b.vy *= MOVE.jumpCutScale
    this.jumpWasHeld = a.jumpHeld

    // ---- Firing ----
    if (a.firePressed && !this.charging && !a.transmit && !locked) {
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

    // ---- Ledges: reach for one while pressing toward it in the air ----
    if (!b.grounded && !this.flying && !locked && this.regrab <= 0 && dir !== 0 && b.vy < 3) this.tryGrab(dir as 1 | -1)

    // ---- Landing ----
    if (b.grounded && !this.wasGrounded) {
      const hard = this.fallSpeed > 18
      this.events.land(b.x, b.y, hard)
      this.landTimer = hard ? 0.35 : 0.18
      sfx.land(hard)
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
      if (this.ledge) {
        // the climb clip is already playing
      } else if (this.special !== 'none') {
        this.play('idle', 0.2)
      } else if (this.flying) {
        this.play('idle', 0.3, 0.4)
      } else if (this.hurtTimer > 0) {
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
    const turn = transmitting ? 0.35 * this.facing : want
    this.yaw += (turn - this.yaw) * Math.min(1, dt * 14)
    this.figure.rotation.y = this.yaw

    // Poses layered on top of the clips.
    const ease = (p: Pose, on: boolean, rate = 10) => {
      this.poseWeight[p] += ((on ? 1 : 0) - this.poseWeight[p]) * Math.min(1, dt * rate)
    }
    ease('charge', this.charging || this.special === 'power', this.special === 'power' ? 4 : 10)
    ease('blast', this.blastTimer > 0, 18)
    ease('transmit', transmitting, 12)
    ease('cup', this.special === 'cup', 9)
    ease('thrust', this.special === 'thrust', 22)
    this.applyPoses(time)

    // Flicker while invulnerable after a hit.
    this.figure.visible = !(time < this.invulnUntil && Math.floor(time * 16) % 2 === 0)
    this.syncRoot()
  }

  private syncRoot() {
    this.root.position.set(this.body.x, this.body.y, 0)
    // In flight the body stays straight and points where it's going: head-first sideways like
    // Superman, upright going up, diving head-down going down. Hovering keeps it upright.
    const b = this.body
    const speed = Math.hypot(b.vx, b.vy)
    const target = this.flying && speed > 1.5 ? Math.atan2(-b.vx, b.vy) : 0
    let d = target - this.lean
    d = Math.atan2(Math.sin(d), Math.cos(d)) // turn the short way round
    this.lean += d * 0.14
    // rotate about the body's middle, not the feet
    const c = 0.95
    this.root.rotation.z = this.lean
    this.root.position.set(b.x + c * Math.sin(this.lean), b.y + c - c * Math.cos(this.lean), 0)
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

  /**
   * Places a two-bone limb (thigh-shin-foot, arm-forearm-hand) so its end reaches `target`, keeping the
   * bone lengths, with the middle joint bending toward `bend`. Blended by weight.
   */
  private twoBone(upper: THREE.Object3D, mid: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, bend: THREE.Vector3, w: number) {
    if (w < 0.001) return
    upper.updateWorldMatrix(true, true)
    const a = upper.getWorldPosition(new THREE.Vector3())
    const l1 = mid.getWorldPosition(new THREE.Vector3()).distanceTo(a)
    const l2 = end.getWorldPosition(new THREE.Vector3()).distanceTo(mid.getWorldPosition(new THREE.Vector3()))
    const to = target.clone().sub(a)
    const d = THREE.MathUtils.clamp(to.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
    const dir = to.normalize()
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
    const pole = bend.clone().addScaledVector(dir, -bend.dot(dir))
    if (pole.lengthSq() < 1e-6) pole.set(0, 0, 1)
    pole.normalize()
    const joint = a.clone().addScaledVector(dir, x).addScaledVector(pole, h)
    const reach = a.clone().addScaledVector(dir, d)
    this.aim(upper, mid, joint, w)
    this.aim(mid, end, reach, w)
  }

  /** Turns a bone about a world-space axis, keeping its parent where it is. */
  private rotateWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
    if (Math.abs(angle) < 1e-4) return
    bone.updateWorldMatrix(true, false)
    const world = bone.getWorldQuaternion(new THREE.Quaternion())
    world.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle))
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
    bone.quaternion.copy(parent.invert().multiply(world))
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

    // The stance shared by powering up, transforming and the kamehameha: side-on, in profile like a 2D
    // sprite, knees bent in a deep crouch with the feet planted where they were.
    const wc = this.poseWeight.charge
    const wcup = this.poseWeight.cup
    const wth = this.poseWeight.thrust
    const wcr = Math.max(wc, wcup, wth)
    const q = new THREE.Quaternion()
    const bf = new THREE.Vector3()
    const br = new THREE.Vector3()
    // The kamehameha (gathering and firing) takes a wide lunge instead of the crouch, after the
    // reference sculpt: front knee bent over the front foot, back leg stretched long behind.
    const wl = Math.max(wcup, wth)
    if (wcr > 0.001) {
      const shake = Math.sin(time * 60) * 0.006 * Math.max(wc, wcup)
      const feet = { R: B.FootR.getWorldPosition(new THREE.Vector3()), L: B.FootL.getWorldPosition(new THREE.Vector3()) }
      fig.position.set(shake, -0.22 * wc - 0.3 * wl, 0)
      fig.updateWorldMatrix(true, true)
      fig.getWorldQuaternion(q)
      bf.set(0, 0, 1).applyQuaternion(q) // the body's forward
      br.set(-1, 0, 0).applyQuaternion(q) // the body's right
      const ground = this.body.y + 0.09
      for (const s of [1, -1] as const) {
        const side = br.clone().multiplyScalar(s)
        const [thigh, shin, foot] = s > 0 ? [B.ThighR, B.ShinR, B.FootR] : [B.ThighL, B.ShinL, B.FootL]
        // the leg nearer the camera steps back, so the long back leg reads in profile
        const nearCam = side.z > 0
        const lunge = new THREE.Vector3(this.body.x, ground, 0)
          .addScaledVector(bf, nearCam ? -0.62 : 0.5)
          .addScaledVector(side, 0.14)
        const planted = s > 0 ? feet.R : feet.L
        const ankle = planted.clone().lerp(lunge, wl / Math.max(wcr, 1e-3))
        this.twoBone(thigh, shin, foot, ankle, bf, wcr)
      }
    } else fig.position.set(0, 0, 0)

    // Torso for the kamehameha: leaning into the lunge, twisted back toward the gathered hands.
    if (wl > 0.001) {
      const up = new THREE.Vector3(0, 1, 0)
      this.rotateWorld(B.Spine1, up.clone().cross(bf).normalize(), 0.32 * wl - 0.12 * wth)
      this.rotateWorld(B.Chest, up, -0.5 * this.facing * wcup)
      this.rotateWorld(B.Head, up, 0.45 * this.facing * wcup) // eyes stay on the target
    }
    const c = B.Chest.getWorldPosition(new THREE.Vector3())

    // Powering up: elbows drawn back and fists clenched low at the hips, the arms making an L.
    if (wc > 0.001) {
      for (const s of [1, -1] as const) {
        const side = br.clone().multiplyScalar(s)
        const [arm, fore, hand] = s > 0 ? [B.ArmR, B.ForeArmR, B.HandR] : [B.ArmL, B.ForeArmL, B.HandL]
        const elbow = c.clone().addScaledVector(side, 0.24).add(new THREE.Vector3(0, -0.3, 0)).addScaledVector(bf, -0.2)
        const fist = c.clone().addScaledVector(side, 0.2).add(new THREE.Vector3(0, -0.4, 0)).addScaledVector(bf, 0.14)
        this.aim(arm, fore, elbow, wc)
        this.aim(fore, hand, fist, wc)
      }
    }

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

    // The kamehameha, gathering: both hands at the rear hip, one above the other, palms facing, holding
    // the ki between them; elbows bent back and out. On the camera's side of the body so it shows.
    if (wcup > 0.001) {
      fig.updateWorldMatrix(true, true)
      const ch = B.Chest.getWorldPosition(new THREE.Vector3())
      const centre = ch.clone().addScaledVector(bf, -0.36).add(new THREE.Vector3(0, -0.32, 0.2))
      for (const s of [1, -1] as const) {
        const side = br.clone().multiplyScalar(s)
        const [arm, fore, hand] = s > 0 ? [B.ArmR, B.ForeArmR, B.HandR] : [B.ArmL, B.ForeArmL, B.HandL]
        const near = side.z > 0
        // the far hand cups from above, the near hand from below
        const palm = centre.clone().add(new THREE.Vector3(0, near ? -0.13 : 0.13, 0))
        const pole = ch.clone().addScaledVector(bf, -0.8).addScaledVector(side, 0.4).add(new THREE.Vector3(0, near ? -0.2 : 0.3, 0))
        this.twoBone(arm, fore, hand, palm, pole.sub(arm.getWorldPosition(new THREE.Vector3())).normalize(), wcup)
      }
    }

    // The kamehameha, firing: from the lunge, both arms thrust straight out, palms together.
    if (wth > 0.001) {
      fig.updateWorldMatrix(true, true)
      const ch = B.Chest.getWorldPosition(new THREE.Vector3())
      for (const s of [1, -1] as const) {
        const side = br.clone().multiplyScalar(s)
        const [arm, fore, hand] = s > 0 ? [B.ArmR, B.ForeArmR, B.HandR] : [B.ArmL, B.ForeArmL, B.HandL]
        const palm = ch.clone().addScaledVector(bf, 1.5).addScaledVector(side, 0.05).add(new THREE.Vector3(0, -0.08, 0))
        this.twoBone(arm, fore, hand, palm, new THREE.Vector3(0, -1, 0).addScaledVector(side, 0.5).normalize(), wth)
      }
    }

    // Where the ki sits: between the palms.
    B.HandR.updateWorldMatrix(true, false)
    B.HandL.updateWorldMatrix(true, false)
    this.hands.copy(B.HandR.getWorldPosition(V1)).add(B.HandL.getWorldPosition(V2)).multiplyScalar(0.5)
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
