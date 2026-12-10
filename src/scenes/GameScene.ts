import Phaser from 'phaser'
import { T, TILE_ID } from '../art/textures'
import { sfx } from '../audio/sfx'
import { KI, PAL, TILE, VIEW_H, VIEW_W } from '../config'
import { Player } from '../entities/Player'
import { Input } from '../input'
import { buildSprings } from '../level/springs'
import type { Level } from '../level/builder'
import { mix, multiply } from '../art/draw'
import { bus, EV, newRun, type RunState } from '../state'

const SOLID: number[] = [TILE_ID.grass, TILE_ID.earth, TILE_ID.stone, TILE_ID.mossStone, TILE_ID.cracked, TILE_ID.deepEarth, TILE_ID.deepStone, TILE_ID.rootEarth]

type Wisp = Phaser.Physics.Arcade.Sprite & { home: Phaser.Math.Vector2; phase: number }
type Parallax = { obj: Phaser.GameObjects.TileSprite; skirt: Phaser.GameObjects.Rectangle; fx: number; fy: number; base: number; dusk: number }

export class GameScene extends Phaser.Scene {
  run!: RunState
  private level!: Level
  private layer!: Phaser.Tilemaps.TilemapLayer
  private player!: Player
  private input2!: Input
  private checkpoint = new Phaser.Math.Vector2()
  private started = false
  private finished = false
  private dying = false
  private hitstopUntil = 0

  private coins!: Phaser.Physics.Arcade.Group
  private gems!: Phaser.Physics.Arcade.Group
  private wisps!: Phaser.Physics.Arcade.Group
  private blasts!: Phaser.Physics.Arcade.Group
  private lanterns: Array<{ img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; lit: boolean }> = []
  private signs: Array<{ x: number; y: number; text: string }> = []
  private seal!: Phaser.GameObjects.Image
  private sealHalo!: Phaser.GameObjects.Image
  private waterfalls: Phaser.GameObjects.TileSprite[] = []
  private parallax: Parallax[] = []
  private fogLayers: Array<{ obj: Phaser.GameObjects.TileSprite; drift: number; baseAlpha: number }> = []
  private skyDawn!: Phaser.GameObjects.Image
  private stars!: Phaser.GameObjects.TileSprite
  private rays!: Phaser.GameObjects.Image
  private fireflies!: Phaser.GameObjects.Particles.ParticleEmitter
  private debris!: Phaser.GameObjects.Particles.ParticleEmitter
  private sparkle!: Phaser.GameObjects.Particles.ParticleEmitter
  private grade!: Phaser.Filters.ColorMatrix
  private light = 0 // 0 = fog-bound dusk, 1 = relit
  private lookAhead = 0
  private refScroll: number | null = null
  private pingTimer = 0
  private activeSign: string | null = null

  constructor() {
    super('game')
  }

  create() {
    this.run = newRun()
    this.registry.set('run', this.run)
    this.started = false
    this.finished = false
    this.dying = false
    this.light = 0
    this.lanterns = []
    this.signs = []
    this.waterfalls = []
    this.parallax = []
    this.fogLayers = []
    this.refScroll = null
    this.level = buildSprings()
    this.input2 = new Input(this)

    const worldW = this.level.w * TILE
    const worldH = this.level.h * TILE
    this.physics.world.setBounds(0, 0, worldW, worldH + 64)

    this.makeBackdrop()
    this.makeTiles()
    this.makeBackwalls()
    this.makeWater()
    this.makePickups()
    this.makeWisps()
    this.makeSeal()
    this.makeEffects()

    const p = this.level.player
    this.checkpoint.set(p.x * TILE + TILE / 2, (p.y + 1) * TILE)
    this.player = new Player(this, this.checkpoint.x, this.checkpoint.y, this.run, (x, y) => this.solidAt(x, y), (x, y, d, big) =>
      this.fire(x, y, d, big),
    )
    this.player.frozen = true
    this.physics.add.collider(this.player, this.layer)

    this.blasts = this.physics.add.group({ allowGravity: false })
    this.physics.add.collider(this.blasts, this.layer, (blast, tile) =>
      this.blastHitsTile(blast as Phaser.Physics.Arcade.Image, tile as unknown as Phaser.Tilemaps.Tile),
    )
    this.physics.add.overlap(this.blasts, this.wisps, (blast, wisp) =>
      this.blastHitsWisp(blast as Phaser.Physics.Arcade.Image, wisp as Wisp),
    )
    this.physics.add.overlap(this.player, this.coins, (_p, c) => this.collectCoin(c as Phaser.Physics.Arcade.Sprite))
    this.physics.add.overlap(this.player, this.gems, (_p, g) => this.collectGem(g as Phaser.Physics.Arcade.Image))
    this.physics.add.overlap(this.player, this.wisps, (_p, w) => this.touchWisp(w as Wisp))

    const cam = this.cameras.main
    cam.setBounds(0, 0, worldW, worldH)
    cam.startFollow(this.player, true, 0.1, 0.12)
    cam.setDeadzone(16, 36)
    cam.setRoundPixels(true)
    this.setupGrading()

    this.run.secretsTotal = this.level.secrets.length
    this.run.coinsTotal = this.level.coins.length
    this.run.gemsTotal = this.level.gems.length

    bus.removeAllListeners(EV.begin)
    bus.once(EV.begin, () => {
      this.started = true
      this.player.frozen = false
      this.run.startedAt = this.time.now
    })
    this.scene.launch('hud')
  }

  // ---------- Building the world ----------

  private makeBackdrop() {
    const sky = this.add.image(0, 0, T.skyDusk).setOrigin(0).setScrollFactor(0).setDisplaySize(VIEW_W, VIEW_H).setDepth(-100)
    this.skyDawn = this.add.image(0, 0, T.skyDawn).setOrigin(0).setScrollFactor(0).setDisplaySize(VIEW_W, VIEW_H).setDepth(-99).setAlpha(0)
    void sky
    this.stars = this.add.tileSprite(0, 0, VIEW_W, VIEW_H, T.stars).setOrigin(0).setScrollFactor(0).setDepth(-98)
    // Each layer has a solid "skirt" below it, so vertical parallax never opens a gap at its bottom edge.
    // Layers are drawn in daylight colours and tinted toward dusk; the tint lifts as the region relights.
    const layer = (key: string, fx: number, fy: number, depth: number, base: number, dusk: number) => {
      const obj = this.add.tileSprite(0, 0, VIEW_W, VIEW_H, key).setOrigin(0).setScrollFactor(0).setDepth(depth)
      const skirt = this.add.rectangle(0, VIEW_H, VIEW_W, VIEW_H * 2, base).setOrigin(0).setScrollFactor(0).setDepth(depth)
      this.parallax.push({ obj, skirt, fx, fy, base, dusk })
    }
    layer(T.far, 0.08, 0.05, -90, 0x7d9cc4, 0x7a5aa8)
    layer(T.mid, 0.22, 0.12, -80, 0x3f7a5e, 0x8a6aa0)
    layer(T.near, 0.45, 0.25, -70, 0x2a4a2c, 0x8070a0)
    this.tintLayers()
    const fog = (y: number, drift: number, alpha: number, depth: number, sf: number) => {
      const obj = this.add.tileSprite(0, y, VIEW_W, 128, T.fog).setOrigin(0).setScrollFactor(0).setDepth(depth).setAlpha(alpha)
      obj.setData('sf', sf)
      this.fogLayers.push({ obj, drift, baseAlpha: alpha })
    }
    fog(VIEW_H * 0.3, 6, 0.6, -65, 0.5)
    fog(VIEW_H * 0.55, 10, 0.5, -60, 0.6)
    fog(VIEW_H * 0.68, 16, 0.32, 50, 1.1) // in front of everything: the fog you walk through
  }

  private tintLayers() {
    for (const p of this.parallax) {
      const tint = mix(p.dusk, 0xffffff, this.light)
      p.obj.setTint(tint)
      p.skirt.fillColor = multiply(p.base, tint)
    }
  }

  private makeTiles() {
    const map = this.make.tilemap({ data: this.level.tiles, tileWidth: TILE, tileHeight: TILE })
    const tileset = map.addTilesetImage(T.tiles, T.tiles, TILE, TILE, 0, 0)!
    this.layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer
    this.layer.setDepth(0)
    this.layer.setCollision(SOLID)
    // Planks are one-way: solid only on their top face, so you jump up through them.
    this.layer.forEachTile((t) => {
      if (t.index === TILE_ID.plank) t.setCollision(false, false, true, false)
    })
  }

  private makeBackwalls() {
    for (const w of this.level.backwalls) {
      this.add.tileSprite(w.x * TILE, w.y * TILE, w.w * TILE, w.h * TILE, T.backrock).setOrigin(0).setDepth(-6)
    }
  }

  private makeWater() {
    for (const w of this.level.water) {
      const x = w.x * TILE
      const y = w.y * TILE + 6
      this.add.rectangle(x, y, w.w * TILE, w.h * TILE - 6, PAL.water, 0.55).setOrigin(0).setDepth(12)
      this.add.rectangle(x, y, w.w * TILE, 1, PAL.waterLight, 0.9).setOrigin(0).setDepth(12)
    }
    for (const f of this.level.waterfalls) {
      const h = (f.bottom - f.top) * TILE
      if (h <= 0) continue
      const ts = this.add.tileSprite(f.x * TILE, f.top * TILE, TILE, h, T.waterfall).setOrigin(0).setDepth(-5).setAlpha(0.85)
      this.waterfalls.push(ts)
      this.add.particles(f.x * TILE + TILE / 2, f.bottom * TILE, T.dot, {
        lifespan: 450,
        speedX: { min: -40, max: 40 },
        speedY: { min: -70, max: -20 },
        gravityY: 260,
        scale: { start: 1, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: [PAL.waterLight, 0xffffff],
        frequency: 45,
      }).setDepth(-4)
    }
  }

  private makePickups() {
    if (!this.anims.exists('coin-spin'))
      this.anims.create({ key: 'coin-spin', frames: this.anims.generateFrameNumbers(T.coin, { start: 0, end: 3 }), frameRate: 9, repeat: -1 })
    if (!this.anims.exists('wisp-flicker'))
      this.anims.create({ key: 'wisp-flicker', frames: this.anims.generateFrameNumbers(T.wisp, { start: 0, end: 1 }), frameRate: 5, repeat: -1 })

    this.coins = this.physics.add.group({ allowGravity: false, immovable: true })
    this.level.coins.forEach((c, i) => {
      const s = this.coins.create(c.x * TILE + TILE / 2, c.y * TILE + TILE / 2, T.coin) as Phaser.Physics.Arcade.Sprite
      s.play({ key: 'coin-spin', startFrame: i % 4 }).setDepth(5)
      s.setData('y', s.y).setData('phase', i * 0.6)
    })
    this.gems = this.physics.add.group({ allowGravity: false, immovable: true })
    this.level.gems.forEach((g, i) => {
      const s = this.gems.create(g.x * TILE + TILE / 2, g.y * TILE + TILE / 2, T.gem) as Phaser.Physics.Arcade.Image
      s.setDepth(5).setData('y', s.y).setData('phase', i)
      s.enableFilters()
      s.filters!.internal.addGlow(PAL.sprout, 2, 0, 1, false, 8, 4)
    })
    for (const l of this.level.lanterns) {
      const x = l.x * TILE + TILE / 2
      const y = (l.y + 1) * TILE
      const glow = this.add.image(x, y - 14, T.soft).setScale(2.2).setTint(PAL.gold).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(4)
      const img = this.add.image(x, y, T.lantern, 0).setOrigin(0.5, 1).setDepth(4)
      this.lanterns.push({ img, glow, lit: false })
    }
    for (const s of this.level.signs) {
      this.add.image(s.x * TILE + TILE / 2, (s.y + 1) * TILE, T.sign).setOrigin(0.5, 1).setDepth(3)
      this.signs.push({ x: s.x * TILE + TILE / 2, y: (s.y + 1) * TILE, text: s.text })
    }
  }

  private makeWisps() {
    this.wisps = this.physics.add.group({ allowGravity: false })
    this.level.wisps.forEach((w, i) => {
      const s = this.wisps.create(w.x * TILE + TILE / 2, w.y * TILE + TILE / 2, T.wisp) as Wisp
      s.play('wisp-flicker').setDepth(8)
      ;(s.body as Phaser.Physics.Arcade.Body).setSize(10, 10)
      s.home = new Phaser.Math.Vector2(s.x, s.y)
      s.phase = i * 1.7
    })
  }

  private makeSeal() {
    const s = this.level.seal
    const x = s.x * TILE + TILE / 2
    const y = s.y * TILE + TILE / 2
    const beam = this.add.image(x, (this.level.seal.y + 4) * TILE, T.beam).setOrigin(0.5, 1).setScale(1.2, 2).setBlendMode(Phaser.BlendModes.ADD).setDepth(3)
    this.tweens.add({ targets: beam, alpha: 0.55, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    for (const bx of [178, 191]) this.add.image(bx * TILE + TILE / 2, 11 * TILE, T.banner).setOrigin(0.5, 0).setDepth(2)
    this.sealHalo = this.add.image(x, y, T.soft).setScale(3.4).setTint(PAL.gold).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6).setDepth(4)
    this.seal = this.add.image(x, y, T.seal).setDepth(5)
    this.seal.enableFilters()
    this.seal.filters!.internal.addGlow(PAL.goldLight, 3, 0, 1, false, 10, 6)
    this.physics.add.existing(this.seal)
    ;(this.seal.body as Phaser.Physics.Arcade.Body).setAllowGravity(false).setSize(18, 18)
  }

  private makeEffects() {
    this.rays = this.add.image(0, 0, T.rays).setOrigin(0).setScrollFactor(0).setDepth(60).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
    // Fireflies drift around the camera at dusk; after the relight they become gold motes.
    this.fireflies = this.add.particles(0, 0, T.dot, {
      x: { min: 0, max: VIEW_W },
      y: { min: 20, max: VIEW_H },
      lifespan: { min: 2500, max: 4500 },
      speedX: { min: -8, max: 8 },
      speedY: { min: -10, max: 4 },
      alpha: { onEmit: () => 0, onUpdate: (_p, _k, t) => Math.sin(t * Math.PI) * 0.9 },
      tint: [PAL.goldLight, PAL.sprout],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 220,
    })
    this.fireflies.setScrollFactor(0).setDepth(55)
    this.debris = this.add.particles(0, 0, T.dot, {
      lifespan: { min: 400, max: 800 },
      speedX: { min: -140, max: 140 },
      speedY: { min: -200, max: -40 },
      gravityY: 600,
      scale: { min: 1, max: 2 },
      tint: [PAL.stone, PAL.stoneDark, PAL.stoneLight, PAL.goldLight],
      emitting: false,
    }).setDepth(20)
    this.sparkle = this.add.particles(0, 0, T.dot, {
      lifespan: { min: 300, max: 700 },
      speed: { min: 30, max: 110 },
      scale: { start: 1, end: 0 },
      tint: [PAL.goldLight, PAL.ivory, PAL.gold],
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    }).setDepth(21)
  }

  private setupGrading() {
    const cam = this.cameras.main
    this.grade = cam.filters.internal.addColorMatrix()
    cam.filters.internal.addVignette(0.5, 0.5, 0.9, 0.22, PAL.night)
    Phaser.Actions.AddEffectBloom(cam, { threshold: 0.78, blurRadius: 2, blurSteps: 2, blurQuality: 1, blendAmount: 0.45 })
    this.applyGrade()
  }

  /** The fog drains colour from the world; relighting it brings the colour back and then some. */
  private applyGrade() {
    const cm = this.grade.colorMatrix
    cm.reset()
    cm.saturate(-0.18 + this.light * 0.45)
    cm.brightness(1 + this.light * 0.06, true)
  }

  // ---------- Queries ----------

  solidAt(x: number, y: number) {
    const t = this.layer.getTileAtWorldXY(x, y)
    return !!t && SOLID.includes(t.index)
  }

  // ---------- Combat ----------

  private fire(x: number, y: number, dir: 1 | -1, big: boolean) {
    const b = this.blasts.create(x, y, T.blast) as Phaser.Physics.Arcade.Image
    b.setDepth(15).setBlendMode(Phaser.BlendModes.ADD).setScale(big ? 2 : 1)
    b.setData('big', big).setData('born', this.time.now)
    const body = b.body as Phaser.Physics.Arcade.Body
    body.setSize(big ? 10 : 8, big ? 10 : 8)
    body.setVelocityX(dir * (big ? KI.chargedBlastSpeed : KI.blastSpeed))
    const trail = this.add.particles(0, 0, T.dot, {
      follow: b,
      lifespan: big ? 380 : 220,
      speedX: { min: -dir * 40, max: -dir * 10 },
      speedY: { min: -14, max: 14 },
      scale: { start: big ? 2 : 1, end: 0 },
      tint: [PAL.ki, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: big ? 10 : 22,
    }).setDepth(14)
    b.setData('trail', trail)
    if (big) {
      sfx.bigBlast()
      this.cameras.main.shake(180, 0.006)
      this.shockwave(x, y, PAL.ki, 0.6)
    } else sfx.blast()
  }

  private killBlast(b: Phaser.Physics.Arcade.Image) {
    const trail = b.getData('trail') as Phaser.GameObjects.Particles.ParticleEmitter | undefined
    if (trail) {
      trail.stop()
      this.time.delayedCall(500, () => trail.destroy())
    }
    this.sparkle.explode(b.getData('big') ? 18 : 8, b.x, b.y)
    b.destroy()
  }

  private blastHitsTile(b: Phaser.Physics.Arcade.Image, tile: Phaser.Tilemaps.Tile) {
    if (!b.active) return
    if (tile.index === TILE_ID.cracked) this.breakCracked(tile.x, tile.y)
    this.killBlast(b)
  }

  /** Breaks the whole connected patch of cracked stone, so a wall goes down in one satisfying hit. */
  private breakCracked(tx: number, ty: number) {
    const stack = [[tx, ty]]
    const seen = new Set<string>()
    while (stack.length) {
      const [x, y] = stack.pop()!
      const key = `${x},${y}`
      if (seen.has(key)) continue
      seen.add(key)
      const t = this.layer.getTileAt(x, y)
      if (!t || t.index !== TILE_ID.cracked) continue
      this.layer.removeTileAt(x, y)
      this.debris.explode(10, x * TILE + TILE / 2, y * TILE + TILE / 2)
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    sfx.breakStone()
    this.cameras.main.shake(200, 0.008)
    this.hitstop(70)
  }

  private blastHitsWisp(b: Phaser.Physics.Arcade.Image, w: Wisp) {
    if (!b.active || !w.active) return
    this.popWisp(w)
    if (!b.getData('big')) this.killBlast(b)
  }

  private popWisp(w: Wisp) {
    this.sparkle.explode(16, w.x, w.y)
    this.shockwave(w.x, w.y, PAL.ivory, 0.35)
    sfx.wispPop()
    this.run.power += 60
    w.destroy()
    this.hitstop(40)
  }

  private touchWisp(w: Wisp) {
    if (this.time.now < this.player.invulnUntil || this.finished) return
    this.damage(w.x)
  }

  private damage(fromX: number) {
    this.run.hearts -= 1
    sfx.hurt()
    bus.emit(EV.hurt)
    this.cameras.main.shake(160, 0.007)
    this.hitstop(90)
    if (this.run.hearts <= 0) this.die()
    else this.player.hurt(fromX, this.time.now)
  }

  private die() {
    if (this.dying) return
    this.dying = true
    this.player.frozen = true
    const cam = this.cameras.main
    cam.fadeOut(450, 11, 20, 16)
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.run.hearts = this.run.maxHearts
      this.player.respawn(this.checkpoint.x, this.checkpoint.y)
      this.player.invulnUntil = this.time.now + 1500
      this.player.frozen = false
      this.dying = false
      cam.fadeIn(450, 11, 20, 16)
    })
  }

  private hitstop(ms: number) {
    this.hitstopUntil = Math.max(this.hitstopUntil, this.time.now + ms)
    this.physics.world.pause()
  }

  private shockwave(x: number, y: number, tint: number, scale: number) {
    const r = this.add.image(x, y, T.ring).setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setScale(0.1).setDepth(22)
    this.tweens.add({ targets: r, scale, alpha: 0, duration: 380, ease: 'Cubic.easeOut', onComplete: () => r.destroy() })
  }

  // ---------- Pickups ----------

  private collectCoin(c: Phaser.Physics.Arcade.Sprite) {
    if (!c.active) return
    this.run.coins++
    sfx.coin()
    this.sparkle.explode(6, c.x, c.y)
    c.destroy()
  }

  private collectGem(g: Phaser.Physics.Arcade.Image) {
    if (!g.active) return
    this.run.gems++
    sfx.gem()
    this.sparkle.explode(20, g.x, g.y)
    this.shockwave(g.x, g.y, PAL.sprout, 0.5)
    bus.emit(EV.toast, 'GEM', `${this.run.gems} / ${this.run.gemsTotal}`)
    g.destroy()
  }

  // ---------- The loop ----------

  update(time: number, deltaMs: number) {
    const dt = Math.min(deltaMs / 1000, 1 / 30)
    const a = this.input2.read()

    if (!this.started) {
      this.animateWorld(time, dt)
      return
    }

    if (time < this.hitstopUntil) return
    if (this.physics.world.isPaused) this.physics.world.resume()

    this.player.update(dt, a, time)
    this.animateWorld(time, dt)
    this.updateWisps(time, dt)
    this.updateBlasts(time)
    this.checkLanterns()
    this.checkSigns()
    this.checkSecrets(dt)
    this.checkThorns()
    this.checkSeal()
    if (this.player.y > this.level.h * TILE + 40 && !this.dying) this.die()

    // Look ahead in the direction you face, eased, so you see where you're going.
    const cam = this.cameras.main
    this.lookAhead += (this.player.facing * 38 - this.lookAhead) * Math.min(1, dt * 2.5)
    cam.setFollowOffset(-this.lookAhead, 16)
  }

  private animateWorld(time: number, dt: number) {
    const cam = this.cameras.main
    // Layers are anchored to where the camera starts, so the horizon sits just above the meadow there.
    this.refScroll ??= cam.scrollY
    for (const p of this.parallax) {
      p.obj.tilePositionX = cam.scrollX * p.fx
      p.obj.y = Math.round(-(cam.scrollY - this.refScroll) * p.fy)
      p.skirt.y = p.obj.y + VIEW_H
    }
    this.stars.tilePositionX = cam.scrollX * 0.02
    for (const f of this.fogLayers) {
      f.obj.tilePositionX = cam.scrollX * (f.obj.getData('sf') as number) + (time / 1000) * f.drift
      f.obj.setAlpha(f.baseAlpha * (1 - this.light))
    }
    for (const w of this.waterfalls) w.tilePositionY -= dt * 150
    this.coins.getChildren().forEach((c) => {
      const s = c as Phaser.Physics.Arcade.Sprite
      s.y = (s.getData('y') as number) + Math.sin(time / 260 + (s.getData('phase') as number)) * 1.5
    })
    this.gems.getChildren().forEach((c) => {
      const s = c as Phaser.Physics.Arcade.Image
      s.y = (s.getData('y') as number) + Math.sin(time / 380 + (s.getData('phase') as number)) * 2
    })
    if (this.seal?.active) {
      this.seal.y = this.level.seal.y * TILE + TILE / 2 + Math.sin(time / 500) * 3
      this.sealHalo.setPosition(this.seal.x, this.seal.y).setAlpha(0.45 + Math.sin(time / 300) * 0.15)
    }
    for (const l of this.lanterns) if (l.lit) l.glow.setAlpha(0.5 + Math.sin(time / 180 + l.img.x) * 0.08)
  }

  private updateWisps(time: number, dt: number) {
    this.wisps.getChildren().forEach((o) => {
      const w = o as Wisp
      const body = w.body as Phaser.Physics.Arcade.Body
      const dx = this.player.x - w.x
      const dy = this.player.y - 12 - w.y
      const dist = Math.hypot(dx, dy)
      if (dist < 110 && !this.finished) {
        // Drift toward Nour, slowly; wisps are a nuisance, not a wall.
        body.setVelocity((dx / dist) * 38, (dy / dist) * 38)
      } else {
        const tx = w.home.x + Math.cos(time / 900 + w.phase) * 18
        const ty = w.home.y + Math.sin(time / 600 + w.phase) * 10
        body.setVelocity((tx - w.x) * 1.5, (ty - w.y) * 1.5)
      }
      w.setFlipX(dx < 0)
      void dt
    })
  }

  private updateBlasts(time: number) {
    this.blasts.getChildren().forEach((o) => {
      const b = o as Phaser.Physics.Arcade.Image
      if (time - (b.getData('born') as number) > 900) this.killBlast(b)
    })
  }

  private checkLanterns() {
    for (const l of this.lanterns) {
      if (l.lit || Math.abs(this.player.x - l.img.x) > 12 || Math.abs(this.player.y - l.img.y) > 24) continue
      l.lit = true
      l.img.setFrame(1)
      this.tweens.add({ targets: l.glow, alpha: 0.55, duration: 400 })
      this.checkpoint.set(l.img.x, l.img.y)
      this.run.hearts = this.run.maxHearts
      sfx.lantern()
      this.sparkle.explode(14, l.img.x, l.img.y - 12)
      bus.emit(EV.toast, 'LANTERN LIT', 'Checkpoint · hearts restored')
    }
  }

  private checkSigns() {
    let near: string | null = null
    for (const s of this.signs) if (Math.abs(this.player.x - s.x) < 22 && Math.abs(this.player.y - s.y) < 26) near = s.text
    if (near !== this.activeSign) {
      this.activeSign = near
      bus.emit(EV.sign, near)
    }
  }

  /** The scouter: it beeps faster and higher the closer you are to a secret you haven't found. */
  private checkSecrets(dt: number) {
    let closeness = 0
    const b = this.player.body as Phaser.Physics.Arcade.Body
    for (const s of this.level.secrets) {
      if (this.run.secretsFound.includes(s.name)) continue
      const rx = s.x * TILE
      const ry = s.y * TILE
      const rw = s.w * TILE
      const rh = s.h * TILE
      if (b.center.x > rx && b.center.x < rx + rw && b.center.y > ry && b.center.y < ry + rh) {
        this.run.secretsFound.push(s.name)
        sfx.secret()
        this.run.power += 500
        this.sparkle.explode(30, b.center.x, b.center.y)
        this.shockwave(b.center.x, b.center.y, PAL.goldLight, 0.8)
        bus.emit(EV.toast, 'SECRET FOUND', `${s.name} · ${this.run.secretsFound.length} / ${this.run.secretsTotal}`)
        continue
      }
      const dx = Math.max(rx - b.center.x, 0, b.center.x - (rx + rw))
      const dy = Math.max(ry - b.center.y, 0, b.center.y - (ry + rh))
      const d = Math.hypot(dx, dy)
      closeness = Math.max(closeness, 1 - d / (TILE * 8))
    }
    this.run.scouter = Math.max(0, closeness)
    if (this.run.scouter > 0) {
      this.pingTimer -= dt
      if (this.pingTimer <= 0) {
        sfx.scouterPing(this.run.scouter)
        this.pingTimer = 0.9 - this.run.scouter * 0.72
      }
    }
  }

  private checkThorns() {
    if (this.time.now < this.player.invulnUntil) return
    const b = this.player.body as Phaser.Physics.Arcade.Body
    const tiles = this.layer.getTilesWithinWorldXY(b.left + 1, b.bottom - 4, b.width - 2, 5)
    if (tiles.some((t) => t.index === TILE_ID.thorns)) {
      // Thorns cost a heart and send you back to the last lantern, the classic way.
      this.run.hearts -= 1
      sfx.hurt()
      bus.emit(EV.hurt)
      if (this.run.hearts <= 0) return this.die()
      this.player.invulnUntil = this.time.now + 1500
      this.player.frozen = true
      const cam = this.cameras.main
      cam.fadeOut(250, 11, 20, 16)
      cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.player.respawn(this.checkpoint.x, this.checkpoint.y)
        this.player.frozen = false
        cam.fadeIn(300, 11, 20, 16)
      })
    }
  }

  // ---------- The relight ----------

  private checkSeal() {
    if (this.finished || !this.seal.active) return
    if (!this.physics.overlap(this.player, this.seal)) return
    this.finished = true
    this.run.finishedAt = this.time.now
    this.player.frozen = true
    const cam = this.cameras.main
    const sx = this.seal.x
    const sy = this.seal.y

    sfx.seal()
    this.hitstop(260)
    cam.flash(500, 255, 236, 190)
    cam.shake(600, 0.01)
    this.tweens.add({ targets: cam, zoom: 1.25, duration: 900, ease: 'Sine.easeInOut', yoyo: true, hold: 1200 })
    for (let i = 0; i < 4; i++) this.time.delayedCall(i * 220, () => this.shockwave(sx, sy, i % 2 ? PAL.ivory : PAL.goldLight, 2.5 + i))
    this.sparkle.explode(60, sx, sy)
    this.tweens.add({ targets: [this.seal, this.sealHalo], y: sy - 10, scale: '+=0.6', alpha: 0, duration: 1400, ease: 'Cubic.easeIn' })

    // Every wisp dissolves into gold, and every lantern lights.
    this.time.delayedCall(500, () => {
      this.wisps.getChildren().slice().forEach((w, i) => this.time.delayedCall(i * 90, () => w.active && this.popWisp(w as Wisp)))
      for (const l of this.lanterns) {
        l.lit = true
        l.img.setFrame(1)
        this.tweens.add({ targets: l.glow, alpha: 0.55, duration: 600 })
      }
    })

    // The fog lifts, dusk turns to sunrise, and the colour comes back.
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 4200,
      delay: 400,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        this.light = tw.getValue() ?? 0
        this.skyDawn.setAlpha(this.light)
        this.stars.setAlpha(1 - this.light)
        this.rays.setAlpha(Math.sin(this.light * Math.PI) * 0.8 + this.light * 0.25)
        this.applyGrade()
        this.tintLayers()
      },
      onComplete: () => {
        // Hand control back and let the player take in the sunrise before the results appear.
        this.player.frozen = false
        this.time.delayedCall(2800, () => bus.emit(EV.relit))
      },
    })
  }
}
