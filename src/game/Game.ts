import * as THREE from 'three'
import { KAME_BLAST_TIME, KAME_CHARGE_TIME, sfx } from '../audio/sfx'
import { Music } from '../audio/music'
import { COL, KI } from '../config'
import type { Assets } from '../engine/assets'
import { Renderer } from '../engine/renderer'
import { Input, type Actions } from '../input'
import type { Level } from '../level/builder'
import { buildSprings } from '../level/springs'
import { Hud } from '../ui/hud'
import { Atmosphere } from '../world/atmosphere'
import { Particles } from '../world/particles'
import {
  buildBanner,
  buildBlast,
  buildCoins,
  buildCracked,
  buildCrystal,
  buildDragonBall,
  buildLantern,
  buildPlanks,
  buildSeal,
  buildShrine,
  buildSign,
  buildThorns,
  buildWaterfall,
  buildWisp,
  buildKiBall,
  buildSuperHair,
  buildWaveBeam,
  glow,
} from '../world/props'
import { buildScenery } from '../world/scenery'
import { buildTerrain } from '../world/terrain'
import { Hero } from './Hero'
import { Tiles } from './tiles'

type Run = {
  hearts: number
  maxHearts: number
  ki: number
  power: number
  coins: number
  gems: number
  secretsFound: string[]
  startedAt: number
  finishedAt: number
}

type Target = { pos: THREE.Vector3; stand: THREE.Vector3; kind: 'crystal' | 'lantern' }
type Blast = { obj: THREE.Group; x: number; y: number; dir: 1 | -1; big: boolean; age: number }
type Wisp = { obj: THREE.Group; home: THREE.Vector3; x: number; y: number; phase: number; alive: boolean }
type Lantern = { obj: THREE.Group; x: number; y: number; lit: boolean }
type Wave = {
  phase: 'charge' | 'fire'
  t: number
  power: number
  ball: THREE.Group
  light: THREE.PointLight
  stopHum: ((fade?: number) => void) | null
  stopBlast: ((fade?: number) => void) | null
  hold: number // how long the beam burns, matched to the blast sound
  beam: THREE.Group | null
  dir: 1 | -1
  y: number
  len: number
  maxLen: number
  hitsWall: boolean
  cracks: Array<[number, number]>
  impacted: boolean
}

const TRANSFORM_TIME = 2.4

const CAM_DIST = 16.5

export class Game {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1500)
  private renderer: Renderer
  private atmos: Atmosphere
  private particles = new Particles(5000)
  private input = new Input()
  private level!: Level
  private tiles!: Tiles
  private hero!: Hero
  private run!: Run
  private clock = 0
  private started = false
  private finished = false
  private light = 0
  private indoor = 0 // 1 inside a cave or a secret room

  private checkpoint = new THREE.Vector3()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private lookAhead = 0
  /** Camera distance; a dev hook can bring it in for close-ups. */
  camDist = CAM_DIST
  /** Dev: raises the camera's aim, for close-ups of the head. */
  camLift = 0
  private shake = 0
  private hitstop = 0
  private slowmo = 1
  private fade = 0
  private fadeTarget = 0
  private busy = false // a scripted moment (respawn, teleport, finale) owns the hero

  private coinMesh!: THREE.InstancedMesh
  private coinAlive: boolean[] = []
  private gems: Array<{ obj: THREE.Group; alive: boolean; base: THREE.Vector3 }> = []
  private crystals: Array<{ obj: THREE.Group; pos: THREE.Vector3; stand: THREE.Vector3 }> = []
  private lanterns: Lantern[] = []
  private signs: Array<{ x: number; y: number; text: string }> = []
  private wisps: Wisp[] = []
  private cracked = new Map<string, THREE.Mesh>()
  private blasts: Blast[] = []
  private blastLight = new THREE.PointLight(COL.ki, 0, 9, 1.5)
  // Lights are never added or removed mid-game: a change in the number of lights makes three.js
  // recompile every material, which freezes the game. They switch off with intensity 0 instead.
  private waveLight = new THREE.PointLight(COL.ki, 0, 10, 1.5)
  private seal!: THREE.Group
  private sealPos = new THREE.Vector3()
  private waterfalls: THREE.Mesh[] = []
  private grass?: THREE.InstancedMesh
  private activeSign: string | null = null
  private pingTimer = 0
  private scouter = 0

  // Instant Transmission
  private sensing = false
  private music = new Music((title) => this.hud.toast('♪', title))

  // The beam, Super Saiyan, flight
  private wave: Wave | null = null
  private superMode = false
  private transforming = 0 // seconds left in the transformation
  private stopAura: ((fade?: number) => void) | null = null
  private hair!: THREE.Group
  private auraLight = new THREE.PointLight(COL.goldLight, 0, 7, 1.6)
  private auraGlow = glow(COL.gold, 3.4, 0)
  private sparks = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3 * 2 * 6), 3)),
    new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 2.6, 3.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  )
  private sparkTimer = 0
  private targets: Target[] = []
  private selected = -1

  constructor(
    host: HTMLElement,
    private assets: Assets,
    private hud: Hud,
  ) {
    this.renderer = new Renderer(host, this.scene, this.camera)
    this.atmos = new Atmosphere(this.scene)
    this.scene.add(this.particles.points, this.blastLight, this.waveLight)
    this.build()
    window.addEventListener('resize', () => this.particles.setScale(window.innerHeight * 0.9))
    this.particles.setScale(window.innerHeight * 0.9)
  }

  // ---------- Building ----------

  private build() {
    this.level = buildSprings()
    this.tiles = new Tiles(this.level)
    this.run = { hearts: 3, maxHearts: 3, ki: KI.max, power: 1200, coins: 0, gems: 0, secretsFound: [], startedAt: 0, finishedAt: 0 }
    const L = this.level

    this.scene.add(buildTerrain(L))
    const scenery = buildScenery(L, this.assets)
    this.scene.add(scenery)
    this.grass = scenery.getObjectByName('grass') as THREE.InstancedMesh
    this.scene.add(buildPlanks(L), buildThorns(L))

    for (let r = 0; r < L.h; r++)
      for (let c = 0; c < L.w; c++)
        if (L.grid[r][c] === 'C') {
          const m = buildCracked(c, r)
          this.cracked.set(`${c},${r}`, m)
          this.scene.add(m)
        }

    for (const f of L.waterfalls) {
      if (f.bottom <= f.top) continue
      const w = buildWaterfall(f.x, f.top, f.bottom)
      this.waterfalls.push(w)
      this.scene.add(w)
    }

    this.coinMesh = buildCoins(L)
    this.coinAlive = L.coins.map(() => true)
    this.scene.add(this.coinMesh)

    // The level's seven gems are the seven dragon balls, in the order you'd find them.
    for (const [i, g] of L.gems.entries()) {
      const obj = buildDragonBall(this.assets.dragonballs.scene, (i % 7) + 1)
      const base = new THREE.Vector3(g.x + 0.5, -g.y - 0.5, 0)
      obj.position.copy(base)
      this.gems.push({ obj, alive: true, base })
      this.scene.add(obj)
    }
    for (const c of L.crystals) {
      const obj = buildCrystal()
      const pos = new THREE.Vector3(c.x + 0.5, -c.y - 0.5, 0)
      obj.position.copy(pos)
      const floor = this.tiles.floorBelow(c.x + 0.5, -c.y - 0.5) ?? -c.y - 1
      this.crystals.push({ obj, pos, stand: new THREE.Vector3(c.x + 0.5, floor, 0) })
      this.scene.add(obj)
    }
    for (const l of L.lanterns) {
      const obj = buildLantern()
      obj.position.set(l.x + 0.5, -l.y - 1, -1.4)
      this.lanterns.push({ obj, x: l.x + 0.5, y: -l.y - 1, lit: false })
      this.scene.add(obj)
    }
    for (const s of L.signs) {
      const obj = buildSign()
      obj.position.set(s.x + 0.5, -s.y - 1, -1.2)
      obj.rotation.y = 0.25
      this.signs.push({ x: s.x + 0.5, y: -s.y - 1, text: s.text })
      this.scene.add(obj)
    }
    for (const w of L.wisps) {
      const obj = buildWisp()
      const home = new THREE.Vector3(w.x + 0.5, -w.y - 0.5, 0.3)
      obj.position.copy(home)
      this.wisps.push({ obj, home, x: home.x, y: home.y, phase: Math.random() * 6, alive: true })
      this.scene.add(obj)
    }

    // The shrine: banners on the pillars, a beam of light, and the seal.
    this.sealPos.set(L.seal.x + 0.5, -L.seal.y - 0.5, 0)
    this.seal = buildSeal()
    this.seal.position.copy(this.sealPos)
    this.scene.add(this.seal)
    this.scene.add(buildShrine(178.5, 191.5, -19, 9))
    for (const x of [178.5, 191.5]) {
      const b = buildBanner()
      b.position.set(x, -13.2, -1.6)
      this.scene.add(b)
    }

    // Nour
    this.hero = new Hero(this.assets.hero, this.assets.anims, this.tiles, this.run, {
      fire: (x, y, dir, big) => this.fire(x, y, dir, big),
      land: (x, y, hard) => {
        this.dust(x, y, hard ? 26 : 12)
        if (hard) this.shake = Math.max(this.shake, 0.25)
      },
      jump: (x, y) => this.dust(x, y, 8),
    }, this.assets.ssjBody)
    const p = L.player
    this.checkpoint.set(p.x + 0.5, -p.y - 1, 0)
    this.hero.place(this.checkpoint.x, this.checkpoint.y)
    this.hero.frozen = true
    this.scene.add(this.hero.root)
    this.hair = buildSuperHair(this.assets.ssjHair)
    this.hero.attachToHead(this.hair)
    this.hair.visible = false
    this.sparks.frustumCulled = false
    this.sparks.visible = false
    this.scene.add(this.auraLight, this.auraGlow, this.sparks)

    this.camPos.set(this.hero.body.x + 3, this.hero.body.y + 2.2, CAM_DIST)
    this.camLook.set(this.hero.body.x + 3, this.hero.body.y + 1.2, 0)
    this.applyLight()
    this.warmUp()
  }

  /**
   * Compiles every shader the game will need before play starts: things that only appear later (the
   * Super Saiyan body and hair, the beam, the ki ball, blasts) would otherwise compile on first use and
   * stall that frame.
   */
  private warmUp() {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 64),
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    )
    const extras: THREE.Object3D[] = [buildWaveBeam(), buildKiBall(), buildBlast(false), buildBlast(true, true), ring]
    extras.forEach((e) => this.scene.add(e))
    const hidden: THREE.Object3D[] = [this.hair]
    if (this.hero.superBody) hidden.push(this.hero.superBody)
    hidden.forEach((o) => (o.visible = true))
    // Render one real frame through the post-processing chain with nothing culled, so the shaders are
    // compiled exactly as play uses them (into the effect buffers, plus every shadow-depth variant).
    const culled: THREE.Object3D[] = []
    this.scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false
        culled.push(o)
      }
    })
    this.renderer.render(0)
    culled.forEach((o) => (o.frustumCulled = true))
    hidden.forEach((o) => (o.visible = false))
    extras.forEach((e) => this.scene.remove(e))
  }

  start() {
    const begin = this.hud.title(() => {
      this.started = true
      this.hero.frozen = false
      this.run.startedAt = this.clock
    })
    const onKey = () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onKey)
      begin()
      this.music.start()
    }
    setTimeout(() => {
      window.addEventListener('keydown', onKey)
      window.addEventListener('pointerdown', onKey)
    }, 300)
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      this.tick(dt)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }

  // ---------- The loop ----------

  private tick(realDt: number) {
    const a = this.input.read()
    this.clock += realDt
    this.hitstop -= realDt
    // Slow motion: sensing ki, transforming, gathering the beam, and the first instant of it firing.
    const w = this.wave
    const target = this.sensing ? 0.12 : this.transforming > 0 ? 0.25 : w?.phase === 'charge' ? 0.35 : w && w.t < 0.4 ? 0.3 : 1
    this.slowmo += (target - this.slowmo) * Math.min(1, realDt * 12)
    const dt = this.hitstop > 0 ? 0 : realDt * this.slowmo
    // Nour himself moves at full speed through his own slow-motion moments.
    const heroDt = this.hitstop > 0 ? 0 : w || this.transforming > 0 ? realDt : dt

    const free = this.started && !this.busy && !this.finished
    if (free && !this.wave && this.transforming <= 0) this.updateTransmission(a)
    if (free && !this.sensing) this.updatePowers(a, realDt)
    this.updateAura(realDt)
    // the music steps back for the big moments
    this.music.setDuck(this.wave ? 0.25 : this.transforming > 0 ? 0.3 : this.sensing ? 0.45 : 1)
    this.music.update(realDt)
    if (this.started) {
      this.hero.update(heroDt, this.busy ? NO_INPUT : a, this.clock)
      if (!this.busy) {
        this.updatePickups()
        this.updateLanterns()
        this.updateSigns()
        this.updateSecrets(dt)
        this.updateHazards()
        this.checkSeal()
      }
    } else this.hero.update(dt, NO_INPUT, this.clock)
    this.updateBlasts(dt)
    this.updateWisps(dt)
    this.animateWorld(dt, realDt)
    this.particles.update(dt)
    this.updateCamera(realDt)
    this.updateIndoor(realDt)

    this.fade += (this.fadeTarget - this.fade) * Math.min(1, realDt * 8)
    const g = this.renderer.grade.uniforms
    const focus = this.sensing ? 1 : this.wave?.phase === 'charge' ? 0.35 * this.wave.power : this.transforming > 0 ? 0.3 : 0
    g.focus.value += (focus - g.focus.value) * Math.min(1, realDt * 10)
    g.flash.value = Math.max(0, g.flash.value - realDt * 2.5) - this.fade
    this.renderer.render(this.clock)

    this.hud.update(
      {
        hearts: this.run.hearts,
        maxHearts: this.run.maxHearts,
        ki: this.run.ki,
        coins: this.run.coins,
        gems: this.run.gems,
        secrets: this.run.secretsFound.length,
        secretsTotal: this.level.secrets.length,
        power: this.run.power,
        scouter: this.scouter,
      },
      realDt,
    )
  }

  private updateCamera(dt: number) {
    const b = this.hero.body
    this.lookAhead += (this.hero.facing * 2.6 * (this.camDist / CAM_DIST) - this.lookAhead) * Math.min(1, dt * 1.6)
    const L = this.level
    const tx = THREE.MathUtils.clamp(b.x + this.lookAhead, 9, L.w - 9)
    const ty = THREE.MathUtils.clamp(b.y + 1.6 * (this.camDist / CAM_DIST) + (this.camDist < 6 ? 0.9 : 0) + this.camLift, -L.h + 5.2, 1 + this.camLift)
    // Follow tightly when falling, so you always see where you'll land.
    const ky = b.vy < -8 ? 6 : 3.2
    this.camLook.x += (tx - this.camLook.x) * Math.min(1, dt * 4)
    this.camLook.y += (ty - this.camLook.y) * Math.min(1, dt * ky)
    this.camPos.set(this.camLook.x, this.camLook.y + 1.1 * (this.camDist / CAM_DIST), this.camDist)
    this.shake = Math.max(0, this.shake - dt * 1.6)
    const s = this.shake * this.shake
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s, this.camPos.z)
    this.camera.lookAt(this.camLook.x, this.camLook.y, 0)
    this.atmos.follow(this.camera, new THREE.Vector3(b.x, b.y, 0))
  }

  private animateWorld(dt: number, realDt: number) {
    const t = this.clock
    // coins spin and bob
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const one = new THREE.Vector3(1, 1, 1)
    const zero = new THREE.Vector3(0, 0, 0)
    this.level.coins.forEach((c, i) => {
      q.setFromAxisAngle(UP, t * 2.4 + i * 0.5)
      const p = new THREE.Vector3(c.x + 0.5, -c.y - 0.5 + Math.sin(t * 2 + i) * 0.06, 0)
      m.compose(p, q, this.coinAlive[i] ? one : zero)
      this.coinMesh.setMatrixAt(i, m)
    })
    this.coinMesh.instanceMatrix.needsUpdate = true
    for (const g of this.gems) {
      if (!g.alive) continue
      g.obj.position.y = g.base.y + Math.sin(t * 1.6 + g.base.x) * 0.1
      g.obj.rotation.y = Math.sin(t * 0.9 + g.base.x) * 0.45 // sway, keeping the stars toward the camera
    }
    for (const c of this.crystals) {
      c.obj.rotation.y = t * 0.6
      const core = c.obj.userData.core as THREE.Mesh
      core.position.y = Math.sin(t * 1.3 + c.pos.x) * 0.12
      c.obj.children.forEach((s) => {
        const k = s.userData.orbit as number | undefined
        if (k === undefined) return
        const a = t * 1.4 + (k * Math.PI * 2) / 3
        s.position.set(Math.cos(a) * 0.55, Math.sin(t * 2 + k) * 0.3, Math.sin(a) * 0.55)
      })
    }
    for (const w of this.waterfalls) (w.userData.uniforms as { uTime: { value: number } }).uTime.value = t
    if (this.grass) (this.grass.userData.uniforms as { uTime: { value: number } }).uTime.value = t
    if (!this.finished) {
      this.seal.position.y = this.sealPos.y + Math.sin(t * 1.5) * 0.15
      ;(this.seal.userData.disc as THREE.Mesh).rotation.z = Math.sin(t * 0.8) * 0.25
    }
    for (const l of this.lanterns)
      if (l.lit) (l.obj.userData.light as THREE.PointLight).intensity = 7 + Math.sin(t * 9 + l.x) * 0.8 + Math.sin(t * 23) * 0.4

    // Ambient life: fireflies at dusk, drifting pollen after sunrise, mist at waterfall feet.
    if (Math.random() < realDt * 9) {
      this.particles.burst({
        x: this.camLook.x + (Math.random() - 0.5) * 26,
        y: this.camLook.y + (Math.random() - 0.5) * 12,
        z: -6 + Math.random() * 7.5,
        count: 1,
        color: this.light < 0.5 ? [COL.goldLight, 0xc8f08a] : [0xffffff, 0xfff0c8],
        speed: [0.1, 0.5],
        life: [3, 6],
        size: [0.05, 0.1],
        drag: 0.2,
      })
    }
    for (const f of this.level.waterfalls)
      if (Math.random() < dt * 12)
        this.particles.burst({ x: f.x + 0.5, y: -f.bottom + 0.05, z: -0.8, count: 2, color: [0xe8fbff, 0xaee8f2], speed: [1, 3], dir: [0, 1, 0], spread: 0.7, gravity: 6, life: [0.4, 0.8], size: [0.05, 0.12] })

    // The power-up aura: gold flames climbing the body.
    if (this.hero.charging || this.hero.fullyCharged) {
      const b = this.hero.body
      const n = this.hero.charging ? 6 : 1
      this.particles.burst({ x: b.x, y: b.y + 0.9, z: 0.1, box: [0.8, 1.8, 0.6], count: n, color: [COL.goldLight, COL.gold, 0xffffff], speed: [1.5, 4], dir: [0, 1, 0], spread: 0.25, life: [0.3, 0.6], size: [0.1, 0.22], drag: 2 })
    }
    if (this.hero.charging) this.run.power = Math.max(this.run.power, 0)
  }

  // ---------- Combat ----------

  private fire(x: number, y: number, dir: 1 | -1, big: boolean) {
    const obj = buildBlast(big, this.superMode)
    obj.position.set(x, y, 0.2)
    this.scene.add(obj)
    this.blasts.push({ obj, x, y, dir, big, age: 0 })
    this.particles.burst({ x, y, count: big ? 40 : 14, color: [COL.ki, 0xffffff], speed: [2, 7], dir: [dir, 0, 0], spread: 0.6, life: [0.2, 0.5], size: [0.08, 0.2] })
    if (big) {
      sfx.bigBlast()
      this.shake = Math.max(this.shake, 0.35)
      this.renderer.grade.uniforms.flash.value = 0.15
    } else sfx.blast()
  }

  private updateBlasts(dt: number) {
    for (const b of this.blasts) {
      b.age += dt
      b.x += b.dir * (b.big ? KI.bigBlastSpeed : KI.blastSpeed) * dt
      b.obj.position.x = b.x
      b.obj.rotation.z += dt * 10
      this.particles.burst({ x: b.x, y: b.y, z: 0.2, count: b.big ? 4 : 2, color: [COL.ki, 0xbff6ff], speed: [0.3, 1.5], dir: [-b.dir, 0, 0], spread: 0.6, life: [0.15, 0.35], size: b.big ? [0.15, 0.3] : [0.06, 0.14] })
      const ahead = b.x + b.dir * (b.big ? 0.4 : 0.2)
      const cell = this.tiles.at(ahead, b.y)
      let dead = b.age > 1.4
      if (cell === 'C') {
        this.breakCracked(Math.floor(ahead), Math.floor(-b.y))
        dead = true
      } else if (this.tiles.solid(cell)) dead = true
      for (const w of this.wisps)
        if (w.alive && Math.hypot(w.x - b.x, w.y - b.y) < (b.big ? 1.1 : 0.7)) {
          this.popWisp(w)
          if (!b.big) dead = true
        }
      if (dead) {
        this.particles.burst({ x: b.x, y: b.y, count: b.big ? 50 : 18, color: [COL.ki, 0xffffff], speed: [1, 6], life: [0.2, 0.6], size: [0.06, 0.18] })
        this.scene.remove(b.obj)
        b.age = -1
      }
    }
    this.blasts = this.blasts.filter((b) => b.age >= 0)
    const last = this.blasts[this.blasts.length - 1]
    this.blastLight.intensity = last ? (last.big ? 26 : 14) : 0
    if (last) this.blastLight.position.set(last.x, last.y, 0.8)
  }

  /** Breaks the whole connected patch of cracked stone in one hit. */
  private breakCracked(col: number, row: number) {
    const stack = [[col, row]]
    while (stack.length) {
      const [c, r] = stack.pop()!
      if (this.tiles.cell(c, r) !== 'C') continue
      this.tiles.set(c, r, '.')
      const m = this.cracked.get(`${c},${r}`)
      if (m) {
        this.scene.remove(m)
        this.cracked.delete(`${c},${r}`)
      }
      this.particles.burst({ x: c + 0.5, y: -r - 0.5, z: 0, box: [1, 1, 3], count: 22, color: [0x8a8e82, 0x5a5e55, COL.goldLight], speed: [2, 8], dir: [0, 0.6, 0.3], spread: 0.9, gravity: 22, drag: 0.6, life: [0.6, 1.2], size: [0.1, 0.24] })
      stack.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1])
    }
    sfx.breakStone()
    this.shake = Math.max(this.shake, 0.5)
    this.hitstop = 0.07
  }

  private updateWisps(dt: number) {
    const b = this.hero.body
    for (const w of this.wisps) {
      if (!w.alive) continue
      const dx = b.x - w.x
      const dy = b.y + 1.1 - w.y
      const d = Math.hypot(dx, dy)
      if (d < 7.5 && this.started && !this.finished) {
        // Drift toward Nour, slowly: a nuisance, not a wall.
        w.x += (dx / d) * 1.9 * dt
        w.y += (dy / d) * 1.9 * dt
      } else {
        const t = this.clock
        w.x += (w.home.x + Math.cos(t * 0.7 + w.phase) * 1.2 - w.x) * Math.min(1, dt * 1.5)
        w.y += (w.home.y + Math.sin(t * 1.1 + w.phase) * 0.6 - w.y) * Math.min(1, dt * 1.5)
      }
      w.obj.position.set(w.x, w.y, 0.3)
      ;(w.obj.userData.core as THREE.Mesh).lookAt(this.camera.position)
      if (Math.random() < dt * 20) this.particles.burst({ x: w.x, y: w.y, z: 0.2, count: 1, color: [0xc8bce0, 0x8a7aa8], speed: [0.2, 0.8], dir: [0, 1, 0], spread: 0.8, life: [0.5, 1], size: [0.12, 0.25], drag: 1 })
      if (d < 0.75 && this.clock > this.hero.invulnUntil && !this.busy && this.started) this.damage(w.x)
    }
  }

  private popWisp(w: Wisp) {
    w.alive = false
    this.scene.remove(w.obj)
    this.particles.burst({ x: w.x, y: w.y, z: 0.3, count: 40, color: [COL.goldLight, 0xffffff, 0xd8d0f0], speed: [1, 6], life: [0.4, 0.9], size: [0.06, 0.16] })
    sfx.wispPop()
    this.run.power += 60
    this.hitstop = Math.max(this.hitstop, 0.04)
  }

  private damage(fromX: number) {
    this.run.hearts -= 1
    sfx.hurt()
    this.shake = Math.max(this.shake, 0.4)
    this.hitstop = 0.09
    this.renderer.grade.uniforms.flash.value = 0.12
    if (this.run.hearts <= 0) this.respawn(true)
    else this.hero.hurt(fromX, this.clock)
  }

  private updateHazards() {
    const b = this.hero.body
    if (this.clock < this.hero.invulnUntil) return
    const feet = [this.tiles.at(b.x - 0.25, b.y - 0.05), this.tiles.at(b.x + 0.25, b.y - 0.05), this.tiles.at(b.x, b.y + 0.3)]
    if (feet.includes('t')) {
      // Thorns cost a heart and send you back to the last lantern, the classic way.
      this.run.hearts -= 1
      sfx.hurt()
      this.shake = 0.4
      this.respawn(this.run.hearts <= 0)
    } else if (b.y < -this.level.h - 3) this.respawn(false)
  }

  private respawn(dead: boolean) {
    if (this.busy) return
    this.busy = true
    this.hero.invulnUntil = this.clock + 2
    this.fadeTarget = 1
    setTimeout(() => {
      if (dead) this.run.hearts = this.run.maxHearts
      this.hero.place(this.checkpoint.x, this.checkpoint.y)
      this.camLook.set(this.checkpoint.x, this.checkpoint.y + 1.6, 0)
      this.fadeTarget = 0
      this.busy = false
    }, 450)
  }

  // ---------- Pickups, lanterns, signs, secrets ----------

  private updatePickups() {
    const b = this.hero.body
    const cx = b.x
    const cy = b.y + 0.9
    this.level.coins.forEach((c, i) => {
      if (!this.coinAlive[i]) return
      if (Math.abs(c.x + 0.5 - cx) < 0.6 && Math.abs(-c.y - 0.5 - cy) < 1.15) {
        this.coinAlive[i] = false
        this.run.coins++
        sfx.coin()
        this.particles.burst({ x: c.x + 0.5, y: -c.y - 0.5, count: 12, color: [COL.goldLight, 0xffffff], speed: [1, 4], life: [0.2, 0.5], size: [0.05, 0.12] })
      }
    })
    for (const g of this.gems) {
      if (!g.alive || Math.abs(g.base.x - cx) > 0.7 || Math.abs(g.base.y - cy) > 1.2) continue
      g.alive = false
      // hide the ball, but keep its light in the scene (switched off) so nothing recompiles
      g.obj.traverse((o) => {
        if ((o as THREE.PointLight).isLight) (o as THREE.PointLight).intensity = 0
        else if (o !== g.obj) o.visible = false
      })
      this.run.gems++
      sfx.gem()
      this.particles.burst({ x: g.base.x, y: g.base.y, count: 40, color: [0xffa030, 0xffd27a, 0xffffff], speed: [1, 5], life: [0.3, 0.8], size: [0.06, 0.14] })
      this.hud.toast('Dragon Ball', `${this.run.gems} / ${this.level.gems.length}`)
    }
  }

  private updateLanterns() {
    const b = this.hero.body
    for (const l of this.lanterns) {
      if (l.lit || Math.abs(b.x - l.x) > 1.1 || Math.abs(b.y - l.y) > 1.5) continue
      this.lightLantern(l)
      this.checkpoint.set(l.x, l.y, 0)
      this.run.hearts = this.run.maxHearts
      sfx.lantern()
      this.hud.toast('Lantern lit', 'Checkpoint · hearts restored')
    }
  }

  private lightLantern(l: Lantern) {
    l.lit = true
    const u = l.obj.userData as { flame: THREE.Mesh; halo: THREE.Sprite; light: THREE.PointLight }
    ;(u.flame.material as THREE.MeshStandardMaterial).emissiveIntensity = 4
    u.halo.material.opacity = 0.8
    u.light.intensity = 7
    this.particles.burst({ x: l.x, y: l.y + 1.2, z: -1.4, count: 30, color: [COL.goldLight, 0xffffff], speed: [1, 4], life: [0.3, 0.8], size: [0.06, 0.14] })
  }

  private updateSigns() {
    const b = this.hero.body
    let near: string | null = null
    for (const s of this.signs) if (Math.abs(b.x - s.x) < 1.6 && Math.abs(b.y - s.y) < 2) near = s.text
    if (near !== this.activeSign) {
      this.activeSign = near
      this.hud.sign(near)
    }
  }

  /** The scouter beeps faster and higher the closer you are to a secret you haven't found. */
  private updateSecrets(dt: number) {
    const b = this.hero.body
    const cx = b.x
    const cy = b.y + 0.9
    let close = 0
    for (const s of this.level.secrets) {
      if (this.run.secretsFound.includes(s.name)) continue
      const x0 = s.x
      const x1 = s.x + s.w
      const y1 = -s.y
      const y0 = -(s.y + s.h)
      if (cx > x0 && cx < x1 && cy > y0 && cy < y1) {
        this.run.secretsFound.push(s.name)
        this.run.power += 500
        sfx.secret()
        this.particles.burst({ x: cx, y: cy, count: 60, color: [COL.goldLight, 0xffffff, COL.gold], speed: [1, 6], life: [0.4, 1], size: [0.06, 0.16] })
        this.hud.toast('Secret found', `${s.name} · ${this.run.secretsFound.length} / ${this.level.secrets.length}`)
        continue
      }
      const dx = Math.max(x0 - cx, 0, cx - x1)
      const dy = Math.max(y0 - cy, 0, cy - y1)
      close = Math.max(close, 1 - Math.hypot(dx, dy) / 9)
    }
    this.scouter = Math.max(0, close)
    const resting = (1200 + this.run.coins * 10 + this.run.gems * 150 + this.run.secretsFound.length * 500) * (this.superMode ? 50 : 1)
    if (!this.hero.charging) this.run.power += (resting - this.run.power) * Math.min(1, dt * 1.5)
    if (this.scouter > 0) {
      this.pingTimer -= dt
      if (this.pingTimer <= 0) {
        sfx.scouterPing(this.scouter)
        this.pingTimer = 0.9 - this.scouter * 0.72
      }
    }
  }

  // ---------- Instant Transmission ----------

  private updateTransmission(a: Actions) {
    const b = this.hero.body
    if (a.transmit && !this.sensing) {
      // Gather every ki signature in reach: crystals, and lanterns you have lit.
      const here = new THREE.Vector3(b.x, b.y, 0)
      const all: Target[] = [
        ...this.crystals.map((c) => ({ pos: c.pos, stand: c.stand, kind: 'crystal' as const })),
        ...this.lanterns.filter((l) => l.lit).map((l) => ({ pos: new THREE.Vector3(l.x, l.y + 1.2, -1.4), stand: new THREE.Vector3(l.x, l.y, 0), kind: 'lantern' as const })),
      ]
      this.targets = all
        .filter((t) => t.stand.distanceTo(here) > 1.5 && t.pos.distanceTo(here) < KI.transmissionRange)
        .sort((p, q) => p.pos.x - q.pos.x)
      this.sensing = true
      sfx.sense()
      const ahead = this.targets.map((t, i) => [i, (t.pos.x - b.x) * this.hero.facing, t.pos.distanceTo(here)] as const)
      const pick = ahead.filter(([, d]) => d > 0).sort((p, q) => p[2] - q[2])[0] ?? ahead.sort((p, q) => p[2] - q[2])[0]
      this.selected = pick ? pick[0] : -1
    }
    if (this.sensing && a.transmit) {
      if (a.leftPressed && this.selected > 0) this.selected--
      if (a.rightPressed && this.selected < this.targets.length - 1) this.selected++
      const hint =
        this.targets.length === 0
          ? 'no ki signature in reach'
          : this.run.ki < KI.transmissionCost
            ? 'not enough ki · hold Shift to power up'
            : '← → choose a ki signature · release to teleport'
      this.hud.transmit(true, this.targets.map((t) => this.toScreen(t.pos)), this.selected, hint)
    }
    if (this.sensing && !a.transmit) {
      this.sensing = false
      this.hud.transmit(false)
      const t = this.targets[this.selected]
      if (t && this.run.ki >= KI.transmissionCost) this.teleport(t)
    }
  }

  private toScreen(p: THREE.Vector3) {
    const v = p.clone().project(this.camera)
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight }
  }

  private teleport(t: Target) {
    const b = this.hero.body
    this.run.ki -= KI.transmissionCost
    this.busy = true
    const from = new THREE.Vector3(b.x, b.y + 0.95, 0.2)
    sfx.vanish()
    this.particles.burst({ x: from.x, y: from.y, z: 0.3, box: [0.6, 1.8, 0.4], count: 70, color: [COL.ki, 0xffffff, 0xbff6ff], speed: [2, 9], life: [0.15, 0.45], size: [0.05, 0.16] })
    this.renderer.grade.uniforms.flash.value = 0.25
    this.hero.root.scale.set(0.05, 1.4, 0.05)
    setTimeout(() => {
      this.hero.place(t.stand.x, t.stand.y)
      // Cut the camera most of the way: teleports should feel instant.
      this.camLook.x += (t.stand.x - this.camLook.x) * 0.85
      this.camLook.y += (t.stand.y + 1.6 - this.camLook.y) * 0.85
      sfx.arrive()
      this.particles.burst({ x: t.stand.x, y: t.stand.y + 0.95, z: 0.3, box: [0.4, 1.8, 0.3], count: 80, color: [COL.ki, 0xffffff], speed: [1, 7], life: [0.2, 0.6], size: [0.05, 0.16] })
      this.ring(t.stand.x, t.stand.y + 0.95, COL.ki, 4)
      this.renderer.grade.uniforms.flash.value = 0.2
      this.shake = Math.max(this.shake, 0.25)
      const grow = () => {
        const s = this.hero.root.scale
        s.x += (1 - s.x) * 0.35
        s.y += (1 - s.y) * 0.35
        s.z += (1 - s.z) * 0.35
        if (Math.abs(1 - s.y) > 0.01) requestAnimationFrame(grow)
        else s.set(1, 1, 1)
      }
      grow()
      this.busy = false
    }, 140)
  }

  // ---------- Powers: flight, Super Saiyan, the beam ----------

  private updatePowers(a: Actions, dt: number) {
    const h = this.hero
    // Flight
    if (a.flyPressed && !this.wave && this.transforming <= 0) this.setFlying(!h.flying)
    if (h.flying) {
      this.run.ki -= KI.flyDrain * (this.superMode ? 0.5 : 1) * dt
      if (this.run.ki <= 0) {
        this.run.ki = 0
        this.setFlying(false)
      }
      const b = h.body
      if (Math.random() < dt * 45)
        this.particles.burst({ x: b.x - b.vx * 0.03, y: b.y + 0.1, z: 0.1, box: [0.3, 0.2, 0.3], count: 1, color: this.superMode ? [COL.goldLight, COL.gold] : [COL.ki, 0xffffff], speed: [0.5, 2], dir: [-Math.sign(b.vx || 1), -1, 0], spread: 0.5, life: [0.3, 0.6], size: [0.06, 0.14] })
    }
    // Super Saiyan
    if (a.superPressed && !this.wave && this.transforming <= 0) {
      if (this.superMode) this.revert()
      else if (!h.body.grounded || h.flying) this.hud.toast('Plant your feet', 'Transform on the ground')
      else if (this.run.ki < KI.superCost) this.hud.toast('Not enough ki', `Transforming takes ${KI.superCost} · hold Shift to power up`)
      else this.beginTransform()
    }
    if (this.transforming > 0) this.updateTransform(dt)
    if (this.superMode) {
      this.run.ki -= KI.superDrain * dt
      if (this.run.ki <= 0) {
        this.run.ki = 0
        this.revert()
      }
    }
    this.updateWave(a, dt)
  }

  private setFlying(on: boolean) {
    const h = this.hero
    if (on === h.flying) return
    if (on && this.run.ki < 10) {
      this.hud.toast('Not enough ki', 'Hold Shift to power up')
      return
    }
    h.flying = on
    const b = h.body
    if (on) {
      b.vy = Math.max(b.vy, 5)
      sfx.wallJump()
      this.dust(b.x, b.y, 18)
      this.ring(b.x, b.y + 0.1, this.superMode ? COL.goldLight : COL.ki, 3)
    }
  }

  private beginTransform() {
    this.transforming = TRANSFORM_TIME
    this.hero.special = 'power'
    this.stopAura?.()
    this.stopAura = sfx.ssjAura() // starts with the transformation and keeps going while transformed
  }

  private updateTransform(dt: number) {
    const h = this.hero
    const b = h.body
    this.transforming -= dt
    const k = 1 - Math.max(0, this.transforming) / TRANSFORM_TIME
    this.shake = Math.max(this.shake, 0.12 + k * 0.4)
    // ki rushing in, stones and dust lifting off the ground around him
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 2.5 + Math.random() * 1.5
      this.particles.burst({ x: b.x + Math.cos(a) * r, y: b.y + 1 + Math.sin(a) * r * 0.7, z: 0.2, count: 1, color: [COL.goldLight, 0xffffff], speed: [r * 2.2, r * 2.6], dir: [-Math.cos(a), -Math.sin(a) * 0.7, 0], spread: 0.05, drag: 0, life: [0.4, 0.45], size: [0.06, 0.12] })
    }
    if (Math.random() < dt * 30 * k)
      this.particles.burst({ x: b.x + (Math.random() - 0.5) * 6, y: b.y + 0.05, z: (Math.random() - 0.5) * 3, count: 1, color: [0x8a8e82, 0x6a5a48, 0xb8a888], speed: [1, 3.5], dir: [0, 1, 0], spread: 0.15, gravity: -0.5, drag: 0.4, life: [1, 1.8], size: [0.12, 0.26] })
    // the hair flickers gold as it starts to take
    this.hair.visible = k > 0.55 && Math.random() < (k - 0.5) * 2
    if (this.transforming <= 0) this.completeTransform()
  }

  private completeTransform() {
    const h = this.hero
    const b = h.body
    this.transforming = 0
    this.superMode = true
    h.special = 'none'
    h.speedBoost = 1.3
    h.jumpBoost = 1.12
    this.run.ki -= KI.superCost * 0.4
    sfx.waveImpact()
    sfx.charged()
    this.hair.visible = true
    h.setSuperForm(true)
    this.hair.scale.setScalar(0.2)
    const pop = () => {
      this.hair.scale.multiplyScalar(1.25)
      if (this.hair.scale.x < 1) requestAnimationFrame(pop)
      else this.hair.scale.setScalar(1)
    }
    pop()
    this.renderer.grade.uniforms.flash.value = 1.1
    this.shake = 0.9
    this.hitstop = 0.12
    for (let i = 0; i < 3; i++) setTimeout(() => this.ring(b.x, b.y + 1, i === 1 ? COL.ivory : COL.goldLight, 10 + i * 6), i * 140)
    this.particles.burst({ x: b.x, y: b.y + 1, count: 220, color: [COL.goldLight, COL.gold, 0xffffff], speed: [3, 14], life: [0.5, 1.2], size: [0.08, 0.22], drag: 1.2 })
    this.hud.toast('Super Saiyan', 'Faster · higher · gold ki · power ×50')
  }

  private revert() {
    const h = this.hero
    const b = h.body
    this.superMode = false
    h.speedBoost = 1
    h.jumpBoost = 1
    this.hair.visible = false
    h.setSuperForm(false)
    this.stopAura?.(0.6)
    this.stopAura = null
    this.particles.burst({ x: b.x, y: b.y + 1.6, count: 60, color: [COL.goldLight, COL.gold], speed: [1, 4], life: [0.4, 0.9], size: [0.06, 0.14] })
    sfx.wispPop()
  }

  /** The gold aura while transformed (and building during the transformation), with crackling sparks. */
  private updateAura(dt: number) {
    const b = this.hero.body
    const on = this.superMode ? 1 : this.transforming > 0 ? 1 - this.transforming / TRANSFORM_TIME : 0
    const t = this.clock
    this.auraLight.intensity += (on * (2.5 + Math.sin(t * 25) * 0.6) - this.auraLight.intensity) * Math.min(1, dt * 8)
    this.auraLight.position.set(b.x, b.y + 0.7, 0.9) // low, so it lights the body, not the hair
    this.auraGlow.position.set(b.x, b.y + 0.85, -0.3)
    this.auraGlow.material.opacity += (on * (0.28 + Math.sin(t * 18) * 0.06) - this.auraGlow.material.opacity) * Math.min(1, dt * 8)
    this.auraGlow.scale.set(2.6 + Math.sin(t * 9) * 0.15, 3.8 + Math.sin(t * 11) * 0.2, 1)
    if (on > 0.05) {
      const n = Math.round(1 + on * 4)
      this.particles.burst({ x: b.x, y: b.y + 0.8, z: 0.1, box: [0.9, 1.9, 0.6], count: n, color: [COL.goldLight, COL.gold, 0xffffff], speed: [2, 5], dir: [0, 1, 0], spread: 0.2, life: [0.25, 0.55], size: [0.1, 0.24], drag: 2 })
    }
    // Sparks: two jagged bolts around the body, redrawn every few frames, on and off.
    this.sparkTimer -= dt
    if (this.sparkTimer <= 0) {
      this.sparkTimer = 0.05 + Math.random() * 0.05
      this.sparks.visible = on > 0.6 && Math.random() < 0.5
      if (this.sparks.visible) {
        const p = this.sparks.geometry.attributes.position as THREE.BufferAttribute
        let i = 0
        for (let bolt = 0; bolt < 2; bolt++) {
          let x = b.x + (Math.random() - 0.5) * 0.9
          let y = b.y + 0.3 + Math.random() * 0.5
          for (let s = 0; s < 6; s++) {
            const nx = x + (Math.random() - 0.5) * 0.45
            const ny = y + 0.18 + Math.random() * 0.22
            p.setXYZ(i++, x, y, 0.6)
            p.setXYZ(i++, nx, ny, 0.6)
            x = nx
            y = ny
          }
        }
        p.needsUpdate = true
      }
    }
  }

  // The beam: hold to gather ki between the palms in slow motion, release to fire.
  private updateWave(a: Actions, dt: number) {
    const h = this.hero
    const b = h.body
    let w = this.wave
    if (!w) {
      if (!a.beam || !(b.grounded || h.flying) || this.transforming > 0) return
      if (this.run.ki < KI.waveCost) {
        if (a.beamPressed) this.hud.toast('Not enough ki', `The beam takes ${KI.waveCost} · hold Shift to power up`)
        return
      }
      const ball = buildKiBall()
      const light = this.waveLight
      this.scene.add(ball)
      h.special = 'cup'
      w = this.wave = { phase: 'charge', t: 0, power: 0, ball, light, stopHum: sfx.kameCharge(), stopBlast: null, hold: 0, beam: null, dir: h.facing, y: 0, len: 0, maxLen: 0, hitsWall: false, cracks: [], impacted: false }
    }
    w.t += dt
    const t = this.clock

    if (w.phase === 'charge') {
      // Charge builds with the chant: a full charge takes the whole recording.
      w.power = Math.min(1, w.t / KAME_CHARGE_TIME)
      w.ball.position.copy(h.hands)
      w.ball.scale.setScalar((0.35 + w.power * 1.25) * (1 + Math.sin(t * 40) * 0.06))
      w.light.position.copy(h.hands)
      w.light.intensity = 6 + w.power * 30
      this.shake = Math.max(this.shake, w.power * 0.12)
      // ki streaming into the palms from all around
      for (let i = 0; i < 2 + Math.round(w.power * 3); i++) {
        const ang = Math.random() * Math.PI * 2
        const r = 1.2 + Math.random() * 1.6
        const dx = Math.cos(ang)
        const dy = Math.sin(ang)
        this.particles.burst({ x: h.hands.x + dx * r, y: h.hands.y + dy * r, z: h.hands.z, count: 1, color: [COL.ki, 0xffffff, 0xbff6ff], speed: [r * 2.4, r * 2.6], dir: [-dx, -dy, 0], spread: 0.03, drag: 0, life: [0.36, 0.4], size: [0.05, 0.11] })
      }
      // Released at any moment, it fires: the chant cuts off and the blast takes over.
      if (!a.beam) this.fireWave(w)
      return
    }

    // ---- firing ----
    const GROW = 0.22
    const FADE = 0.35
    const HOLD = w.hold - GROW - FADE
    const grow = Math.min(1, w.t / GROW)
    const fade = w.t > GROW + HOLD ? Math.max(0, 1 - (w.t - GROW - HOLD) / FADE) : 1
    w.len = w.maxLen * (1 - Math.pow(1 - grow, 3))
    const x0 = h.hands.x + w.dir * 0.25
    const s = (0.5 + w.power * 0.55) * fade * (1 + Math.sin(t * 45) * 0.07)
    const beam = w.beam!
    const u = beam.userData as { core: THREE.Mesh; shell: THREE.Mesh; haze: THREE.Mesh; tip: THREE.Group }
    beam.position.set(x0, w.y, 0.3)
    for (const m of [u.core, u.shell, u.haze]) m.scale.set(Math.max(0.01, w.len) * w.dir, s, s)
    u.haze.scale.y = u.haze.scale.z = s * (1 + Math.sin(t * 23) * 0.12)
    u.tip.position.set(w.len * w.dir, 0, 0)
    u.tip.scale.setScalar(s * (1 + Math.sin(t * 30) * 0.15))
    w.ball.position.copy(h.hands)
    w.ball.scale.setScalar(s * 1.4)
    w.light.position.set(x0 + w.dir * w.len * 0.5, w.y, 1)
    w.light.intensity = 26 * fade
    // Keep the bloom tight while the beam burns, so its shape stays readable.
    this.renderer.bloom.radius = 0.55 - 0.35 * fade
    this.renderer.bloom.threshold = 0.85 + 0.35 * fade
    w.light.distance = 10 + w.len
    this.shake = Math.max(this.shake, 0.35 * fade)
    const tipX = x0 + w.dir * w.len

    // The beam breaks cracked stone as it reaches it, and erases wisps in its path.
    for (const [c, r] of w.cracks) if (this.tiles.cell(c, r) === 'C' && (c + 0.5 - x0) * w.dir <= w.len) this.breakCracked(c, r)
    for (const wisp of this.wisps)
      if (wisp.alive && Math.abs(wisp.y - w.y) < s * 0.9 + 0.4 && (wisp.x - x0) * w.dir > -0.5 && (wisp.x - x0) * w.dir < w.len) this.popWisp(wisp)

    // energy streaming along it
    for (let i = 0; i < 6; i++) {
      const d = Math.random() * w.len
      this.particles.burst({ x: x0 + w.dir * d, y: w.y + (Math.random() - 0.5) * s, z: 0.3 + (Math.random() - 0.5) * s, count: 1, color: [COL.ki, 0xffffff], speed: [2, 6], dir: [w.dir, (Math.random() - 0.5) * 0.6, 0], spread: 0.3, life: [0.15, 0.35], size: [0.06, 0.16] })
    }

    // Impact: the moment the beam reaches its target.
    if (grow >= 1 && !w.impacted) {
      w.impacted = true
      sfx.waveImpact()
      this.renderer.grade.uniforms.flash.value = 0.18
      this.shake = 1
      this.hitstop = 0.06
      for (let i = 0; i < 3; i++) setTimeout(() => this.ring(tipX, w.y, i === 1 ? COL.ivory : COL.ki, 6 + i * 5), i * 110)
      this.particles.burst({ x: tipX, y: w.y, z: 0.3, count: 160, color: [COL.ki, 0xffffff, 0xbff6ff], speed: [3, 15], life: [0.3, 0.9], size: [0.08, 0.22], drag: 1.5 })
      if (w.hitsWall)
        this.particles.burst({ x: tipX, y: w.y, z: 0, box: [0.4, 1.5, 3], count: 70, color: [0x8a8e82, 0x5a5e55, 0x6a5a48], speed: [3, 10], dir: [-w.dir, 0.4, 0], spread: 0.8, gravity: 20, drag: 0.5, life: [0.6, 1.3], size: [0.12, 0.28] })
    }
    // while it holds, the target keeps erupting
    if (w.impacted && fade > 0.2) {
      this.particles.burst({ x: tipX, y: w.y, z: 0.3, count: 6, color: [COL.ki, 0xffffff], speed: [2, 9], life: [0.2, 0.5], size: [0.08, 0.2] })
      if (w.hitsWall && Math.random() < dt * 30)
        this.particles.burst({ x: tipX, y: w.y, z: 0, box: [0.3, 1.2, 2], count: 3, color: [0x8a8e82, 0x5a5e55], speed: [2, 7], dir: [-w.dir, 0.5, 0], spread: 0.6, gravity: 20, drag: 0.5, life: [0.5, 1], size: [0.1, 0.22] })
    }
    if (fade <= 0) this.endWave()
  }

  private fireWave(w: Wave) {
    const h = this.hero
    const b = h.body
    w.phase = 'fire'
    w.t = 0
    w.stopHum?.(0.05)
    w.stopHum = null
    h.special = 'thrust'
    this.run.ki -= KI.waveCost
    // A released-early beam still blasts, just thinner and shorter; a full charge burns for the whole
    // recorded blast. Even a tap gets a proper beam.
    w.power = Math.max(0.25, w.power)
    w.hold = KAME_BLAST_TIME * (0.45 + 0.55 * w.power)
    w.stopBlast = sfx.kameBlast(w.power)
    w.dir = h.facing
    w.y = b.y + 1.12 // chest height in the crouch
    // Trace the path: through cracked stone (it breaks as the beam reaches it), to the first solid wall.
    const x0 = b.x + w.dir * 1.2
    const maxLen = 12 + w.power * 20
    w.maxLen = maxLen
    for (let d = 0; d < maxLen; d += 0.2) {
      const x = x0 + w.dir * d
      const cell = this.tiles.at(x, w.y)
      for (const dy of [-0.45, 0, 0.45]) {
        if (this.tiles.at(x, w.y + dy) === 'C') {
          const key: [number, number] = [Math.floor(x), Math.floor(-(w.y + dy))]
          if (!w.cracks.some(([c, r]) => c === key[0] && r === key[1])) w.cracks.push(key)
        }
      }
      if (cell !== 'C' && this.tiles.solid(cell)) {
        w.maxLen = d
        w.hitsWall = true
        break
      }
    }
    w.beam = buildWaveBeam()
    this.scene.add(w.beam)
    this.renderer.grade.uniforms.flash.value = 0.12
    this.shake = 0.7
    b.vx = -w.dir * 3.5 // the recoil
    this.particles.burst({ x: x0, y: w.y, count: 80, color: [COL.ki, 0xffffff], speed: [3, 10], dir: [w.dir, 0, 0], spread: 0.7, life: [0.2, 0.5], size: [0.08, 0.2] })
  }

  private endWave() {
    const w = this.wave
    if (!w) return
    w.stopHum?.()
    // a beam cut shorter than the recording fades its sound out with it
    if (w.stopBlast && w.hold < KAME_BLAST_TIME - 0.1) w.stopBlast(0.3)
    this.scene.remove(w.ball)
    w.light.intensity = 0
    if (w.beam) this.scene.remove(w.beam)
    this.hero.special = 'none'
    this.wave = null
    this.renderer.bloom.radius = 0.55
    this.applyLight()
  }

  private ring(x: number, y: number, color: number, size: number) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    )
    ring.position.set(x, y, 0.5)
    ring.scale.setScalar(0.1)
    this.scene.add(ring)
    const start = this.clock
    const grow = () => {
      const k = (this.clock - start) / 0.6
      ring.scale.setScalar(0.1 + k * size)
      ;(ring.material as THREE.MeshBasicMaterial).opacity = 1 - k
      if (k < 1) requestAnimationFrame(grow)
      else this.scene.remove(ring)
    }
    grow()
  }

  private dust(x: number, y: number, n: number) {
    this.particles.burst({ x, y: y + 0.05, z: 0.2, box: [0.5, 0.1, 0.8], count: n, color: [0xb8a888, 0x8a7a60], speed: [0.5, 2.5], dir: [0, 0.5, 0], spread: 0.9, life: [0.3, 0.7], size: [0.08, 0.2], drag: 3 })
  }

  // ---------- The relight ----------

  private checkSeal() {
    const b = this.hero.body
    if (this.finished || Math.hypot(b.x - this.sealPos.x, b.y + 1 - this.sealPos.y) > 1.3) return
    this.finished = true
    this.busy = true
    this.run.finishedAt = this.clock
    sfx.seal()
    this.hitstop = 0.3
    this.shake = 0.8
    this.renderer.grade.uniforms.flash.value = 1.2
    const sx = this.sealPos.x
    const sy = this.seal.position.y
    for (let i = 0; i < 5; i++) setTimeout(() => this.ring(sx, sy, i % 2 ? COL.ivory : COL.goldLight, 14 + i * 8), i * 220)
    this.particles.burst({ x: sx, y: sy, count: 300, color: [COL.goldLight, 0xffffff, COL.gold], speed: [3, 18], life: [0.8, 2], size: [0.08, 0.25], drag: 1 })
    this.scene.remove(this.seal)

    // Every wisp dissolves into gold, and every lantern lights.
    setTimeout(() => {
      this.wisps.filter((w) => w.alive).forEach((w, i) => setTimeout(() => this.popWisp(w), i * 120))
      for (const l of this.lanterns) if (!l.lit) this.lightLantern(l)
    }, 600)

    // The fog lifts, dusk turns to sunrise, and the colour comes back.
    const start = this.clock
    const dur = 5.5
    const step = () => {
      const k = Math.min(1, (this.clock - start) / dur)
      this.light = k * k * (3 - 2 * k)
      this.applyLight()
      if (k < 1) requestAnimationFrame(step)
      else {
        this.busy = false
        setTimeout(() => this.showEnd(), 3000)
      }
    }
    setTimeout(step, 400)
  }

  /** Caves and secret rooms are darker than outside: the sky light fades as you go in. */
  private updateIndoor(dt: number) {
    const b = this.hero.body
    const cx = b.x
    const cy = b.y + 0.9
    const inside = this.level.backwalls.some((r) => cx > r.x && cx < r.x + r.w && cy < -r.y && cy > -(r.y + r.h))
    const before = this.indoor
    this.indoor += ((inside ? 1 : 0) - this.indoor) * Math.min(1, dt * 2.5)
    if (Math.abs(before - this.indoor) > 1e-4) this.applyLight()
  }

  private applyLight() {
    this.atmos.set(this.light)
    this.atmos.sun.intensity *= 1 - this.indoor * 0.7
    this.atmos.hemi.intensity *= 1 - this.indoor * 0.55
    const g = this.renderer.grade.uniforms
    g.saturation.value = 0.72 + this.light * 0.4
    g.vignette.value = 0.38 - this.light * 0.15
    this.renderer.bloom.strength = 0.55 + Math.sin(this.light * Math.PI) * 0.35 - this.light * 0.2
    this.renderer.bloom.threshold = 0.85 + this.light * 0.2
  }

  private showEnd() {
    const secs = Math.round(this.run.finishedAt - this.run.startedAt)
    this.hud.end(
      [
        ['Coins', `${this.run.coins} / ${this.level.coins.length}`],
        ['Dragon Balls', `${this.run.gems} / ${this.level.gems.length}`],
        ['Secrets', `${this.run.secretsFound.length} / ${this.level.secrets.length}`],
        ['Time', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`],
        ['Power', Math.round(this.run.power).toLocaleString('en-US')],
      ],
      () => location.reload(),
    )
  }

  /** Dev-only: move Nour anywhere, for automated playtests. */
  debugTeleport(col: number, row: number) {
    this.hero.place(col + 0.5, -row - 1)
    this.camLook.set(col + 0.5, -row + 0.6, 0)
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const NO_INPUT: Actions = { left: false, right: false, jumpHeld: false, jumpPressed: false, firePressed: false, charge: false, transmit: false, beam: false, beamPressed: false, up: false, down: false, flyPressed: false, superPressed: false, leftPressed: false, rightPressed: false, anyPressed: false }

