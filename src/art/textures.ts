import Phaser from 'phaser'
import { PAL, TILE, VIEW_H, VIEW_W } from '../config'
import { canvas, mix, px, register, rng, sprite, type Ctx } from './draw'

// Every texture in the game is drawn here in code, so the first region needs no image files.
// The hero is a stand-in until the sprite rendered from Nour's own 3D model replaces it.

export const T = {
  tiles: 'tiles',
  hero: 'hero',
  coin: 'coin',
  gem: 'gem',
  seal: 'seal',
  lantern: 'lantern',
  wisp: 'wisp',
  blast: 'blast',
  dot: 'dot',
  soft: 'soft',
  ring: 'ring',
  flame: 'flame',
  sign: 'sign',
  skyDusk: 'sky-dusk',
  skyDawn: 'sky-dawn',
  stars: 'stars',
  far: 'far',
  mid: 'mid',
  near: 'near',
  fog: 'fog',
  waterfall: 'waterfall',
  rays: 'rays',
  backrock: 'backrock',
  banner: 'banner',
  beam: 'beam',
} as const

/** Tile indices in the tileset, in drawing order. */
export const TILE_ID = { grass: 0, earth: 1, stone: 2, mossStone: 3, cracked: 4, plank: 5, thorns: 6, deepEarth: 7, deepStone: 8, rootEarth: 9 } as const
const TILE_COUNT = 10

export function makeTextures(scene: Phaser.Scene) {
  tiles(scene)
  hero(scene)
  pickups(scene)
  lantern(scene)
  wisp(scene)
  effects(scene)
  sign(scene)
  backgrounds(scene)
}

function tiles(scene: Phaser.Scene) {
  const [c, ctx] = canvas(TILE * TILE_COUNT, TILE)
  const r = rng(7)
  const speckle = (ox: number, base: number, dark: number, light: number, n = 18) => {
    px(ctx, ox, 0, base, TILE, TILE)
    for (let i = 0; i < n; i++) px(ctx, ox + Math.floor(r() * TILE), Math.floor(r() * TILE), r() < 0.5 ? dark : light)
  }

  // Grass on earth
  speckle(0, PAL.earth, PAL.earthDark, mix(PAL.earth, PAL.sand, 0.35))
  for (let x = 0; x < TILE; x++) {
    const depth = 3 + (r() < 0.4 ? 1 : 0) + (x % 5 === 2 ? 1 : 0)
    px(ctx, x, 0, PAL.leaf, 1, depth)
    px(ctx, x, 0, PAL.sprout)
    px(ctx, x, depth, PAL.moss)
  }

  // Earth
  speckle(TILE, PAL.earth, PAL.earthDark, mix(PAL.earth, PAL.sand, 0.35))

  // Stone blocks, with a mortar line and a lit top-left edge
  const stone = (ox: number, top?: number) => {
    px(ctx, ox, 0, PAL.stone, TILE, TILE)
    for (let i = 0; i < 14; i++) px(ctx, ox + Math.floor(r() * TILE), Math.floor(r() * TILE), r() < 0.5 ? PAL.stoneDark : PAL.stoneLight)
    px(ctx, ox, 7, PAL.stoneDark, TILE, 1)
    px(ctx, ox + 5, 0, PAL.stoneDark, 1, 7)
    px(ctx, ox + 11, 8, PAL.stoneDark, 1, 8)
    px(ctx, ox, 0, PAL.stoneLight, TILE, 1)
    px(ctx, ox, 0, PAL.stoneLight, 1, TILE)
    if (top) for (let x = 0; x < TILE; x++) px(ctx, ox + x, 0, top, 1, 1 + (x % 3 === 0 ? 2 : r() < 0.5 ? 1 : 0))
  }
  stone(TILE * 2)
  stone(TILE * 3, PAL.moss)

  // Cracked stone: the breakable wall that hides secrets. The gold glint is the hint.
  stone(TILE * 4)
  const crack = [[3, 2], [4, 3], [5, 4], [6, 4], [7, 5], [8, 6], [8, 7], [9, 8], [10, 9], [9, 10], [8, 11], [7, 12], [11, 9], [12, 10], [13, 10], [4, 4], [3, 5]]
  crack.forEach(([x, y]) => px(ctx, TILE * 4 + x, y, PAL.night))
  px(ctx, TILE * 4 + 9, 7, PAL.goldLight)

  // Wooden plank: a one-way platform you can jump up through
  px(ctx, TILE * 5, 0, PAL.goldDeep, TILE, 5)
  px(ctx, TILE * 5, 0, PAL.gold, TILE, 1)
  px(ctx, TILE * 5, 4, PAL.earthDark, TILE, 1)
  for (const x of [1, 14]) px(ctx, TILE * 5 + x, 5, PAL.earthDark, 1, 4)

  // Thorns
  for (let i = 0; i < 4; i++) {
    const ox = TILE * 6 + i * 4
    for (let y = 0; y < 8; y++) px(ctx, ox + Math.floor(y / 4), 15 - y, y > 5 ? PAL.sand : PAL.forest, Math.max(1, 4 - Math.floor(y / 2)), 1)
  }
  px(ctx, TILE * 6, 15, PAL.forestDeep, TILE, 1)

  // Deep earth and stone: darker the further from the surface, so the ground has depth instead of a flat wall.
  speckle(TILE * 7, PAL.earthDark, 0x24170d, PAL.earth, 22)
  {
    const ox = TILE * 8
    px(ctx, ox, 0, PAL.stoneDark, TILE, TILE)
    for (let i = 0; i < 16; i++) px(ctx, ox + Math.floor(r() * TILE), Math.floor(r() * TILE), r() < 0.5 ? 0x33362f : PAL.stone)
    px(ctx, ox, 7, 0x33362f, TILE, 1)
    px(ctx, ox + 5, 0, 0x33362f, 1, 7)
    px(ctx, ox + 11, 8, 0x33362f, 1, 8)
  }
  // Deep earth with a buried pebble and a root, for variety.
  speckle(TILE * 9, PAL.earthDark, 0x24170d, PAL.earth, 22)
  px(ctx, TILE * 9 + 3, 9, PAL.stone, 4, 3)
  px(ctx, TILE * 9 + 3, 9, PAL.stoneLight, 4, 1)
  for (let y = 0; y < 8; y++) px(ctx, TILE * 9 + 10 + (y % 3 === 0 ? 1 : 0), y, PAL.goldDeep)

  register(scene, T.tiles, c, TILE, TILE)
}

// The hero stand-in: 16x24, dark hair and short beard, Darb-green jacket with gold trim, ivory shirt.
const HERO_W = 16
const HERO_H = 24
export const HERO_FRAMES = { idle: [0, 1], run: [2, 3, 4, 5, 6, 7], jump: 8, fall: 9, wall: 10, charge: 11, hurt: 12, blast: 13 }

function hero(scene: Phaser.Scene) {
  const frames = 14
  const [c, ctx] = canvas(HERO_W * frames, HERO_H)
  const col = { h: 0x1c1410, s: 0xc98e64, d: 0x9c6646, b: 0x2a1d16, e: 0x0b0b0b, j: PAL.forest, k: PAL.forestDeep, g: PAL.gold, i: PAL.ivory, p: 0x23262b, o: 0x14100c }

  const head = (ox: number, oy: number) =>
    sprite(ctx, ox, oy, [
      '..hhhhh..',
      '.hhhhhhh.',
      '.hhsssshh',
      '.hsseses.',
      '.hsssssd.',
      '.hbsssbd.',
      '..bbbbb..',
    ], col)

  // Body parts are offset per frame, which makes an animated stand-in without hand-drawing every frame.
  type Pose = { bob: number; legL: number; legR: number; armF: number; armB: number; lean: number; arms?: 'up' | 'forward' | 'wall' }
  const draw = (f: number, p: Pose) => {
    const ox = f * HERO_W + 3 + p.lean
    const oy = 1 + p.bob
    head(ox + 1, oy)
    // back arm
    if (p.arms !== 'up') px(ctx, ox + 1, oy + 8 + p.armB, col.k, 2, 6)
    // torso: jacket, shirt, gold trim
    px(ctx, ox + 2, oy + 7, col.j, 7, 8)
    px(ctx, ox + 5, oy + 7, col.i, 2, 6)
    px(ctx, ox + 4, oy + 7, col.g, 1, 8)
    px(ctx, ox + 2, oy + 14, col.k, 7, 1)
    // legs
    const leg = (x: number, lift: number, color: number) => {
      px(ctx, ox + x, oy + 15, color, 2, 6 - Math.max(0, lift))
      px(ctx, ox + x + (lift > 0 ? 1 : 0), oy + 21 - Math.max(0, lift), col.o, 3, 1)
    }
    leg(3, p.legL, col.p)
    leg(6, p.legR, mix(col.p, 0x000000, 0.25))
    // front arm
    if (p.arms === 'up') {
      px(ctx, ox + 1, oy + 2, col.j, 2, 6)
      px(ctx, ox + 8, oy + 2, col.j, 2, 6)
      px(ctx, ox + 1, oy + 1, col.s, 2, 2)
      px(ctx, ox + 8, oy + 1, col.s, 2, 2)
    } else if (p.arms === 'forward') {
      px(ctx, ox + 7, oy + 9, col.j, 5, 2)
      px(ctx, ox + 12, oy + 8, col.s, 2, 3)
    } else if (p.arms === 'wall') {
      px(ctx, ox + 8, oy + 6, col.j, 2, 5)
      px(ctx, ox + 9, oy + 5, col.s, 2, 2)
    } else {
      px(ctx, ox + 7, oy + 8 + p.armF, col.j, 2, 6)
      px(ctx, ox + 7, oy + 14 + p.armF, col.s, 2, 1)
    }
  }

  const base: Pose = { bob: 0, legL: 0, legR: 0, armF: 0, armB: 0, lean: 0 }
  draw(0, base)
  draw(1, { ...base, bob: 1 })
  const run: Array<[number, number, number, number]> = [
    // bob, left leg lift, right leg lift, arm swing
    [0, 2, -1, -1], [1, 1, 0, 0], [0, 0, 2, 1], [0, -1, 2, 1], [1, 0, 1, 0], [0, 2, 0, -1],
  ]
  run.forEach(([bob, l, rr, a], i) => draw(2 + i, { ...base, bob, legL: l, legR: rr, armF: a, armB: -a, lean: 1 }))
  draw(8, { ...base, legL: 3, legR: 1, armF: -2, armB: -2 })
  draw(9, { ...base, legL: 1, legR: 2, armF: -1, armB: 1 })
  draw(10, { ...base, legL: 2, legR: 0, arms: 'wall' })
  draw(11, { ...base, bob: 1, legL: 0, legR: 0, arms: 'up' })
  draw(12, { ...base, lean: -1, legL: 1, legR: 2, armF: -2, armB: -2 })
  draw(13, { ...base, arms: 'forward', lean: 1, legL: 0, legR: 1 })

  register(scene, T.hero, c, HERO_W, HERO_H)
}

function pickups(scene: Phaser.Scene) {
  // Coin: a gold disc that spins by narrowing.
  {
    const [c, ctx] = canvas(8 * 4, 8)
    const widths = [6, 4, 2, 4]
    widths.forEach((w, f) => {
      const ox = f * 8 + (8 - w) / 2
      px(ctx, ox, 1, PAL.gold, w, 6)
      px(ctx, ox, 1, PAL.goldLight, Math.max(1, w - 1), 5)
      if (w > 2) px(ctx, ox + 1, 2, 0xffffff, 1, 2)
      px(ctx, ox + (w > 2 ? 1 : 0), 0, PAL.goldLight, Math.max(1, w - 2), 1)
      px(ctx, ox + (w > 2 ? 1 : 0), 7, PAL.gold, Math.max(1, w - 2), 1)
    })
    register(scene, T.coin, c, 8, 8)
  }
  // Gem: a sprout-green crystal, worth more than coins.
  {
    const [c, ctx] = canvas(10, 10)
    sprite(ctx, 0, 0, [
      '...aaaa...',
      '..abbbca..',
      '.abbbbcca.',
      'adddddddda',
      '.adddddea.',
      '..addeea..',
      '...adea...',
      '....aa....',
    ], { a: PAL.forestDeep, b: PAL.sprout, c: PAL.ivory, d: PAL.leaf, e: PAL.moss })
    register(scene, T.gem, c)
  }
  // The Path Seal: the region's treasure, a gold disc with Darb's path mark.
  {
    const [c, ctx] = canvas(24, 24)
    const cx = 11.5
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 24; x++) {
        const d = Math.hypot(x - cx, y - cx)
        if (d < 11.5) px(ctx, x, y, d > 10 ? PAL.goldDeep : d > 8.5 ? PAL.gold : mix(PAL.goldLight, PAL.gold, d / 9))
      }
    // the path: a road that winds up to a dot
    ;[[7, 18], [8, 17], [9, 16], [10, 15], [11, 14], [12, 13], [13, 12], [13, 11], [12, 10], [11, 9], [11, 8], [12, 7]].forEach(([x, y]) => {
      px(ctx, x, y, PAL.forest, 2, 1)
    })
    px(ctx, 12, 5, PAL.forest, 2, 2)
    px(ctx, 6, 5, PAL.ivory, 2, 1)
    register(scene, T.seal, c)
  }
}

function lantern(scene: Phaser.Scene) {
  // Two frames: unlit stone lantern, and lit with a gold flame. These are the checkpoints.
  const [c, ctx] = canvas(12 * 2, 20)
  for (let f = 0; f < 2; f++) {
    const ox = f * 12
    px(ctx, ox + 1, 2, PAL.stoneDark, 10, 2)
    px(ctx, ox + 3, 0, PAL.stone, 6, 2)
    px(ctx, ox + 2, 4, PAL.stone, 8, 7)
    px(ctx, ox + 4, 6, f ? PAL.goldLight : PAL.night, 4, 4)
    if (f) px(ctx, ox + 5, 7, PAL.ivory, 2, 2)
    px(ctx, ox + 1, 11, PAL.stoneDark, 10, 2)
    px(ctx, ox + 4, 13, PAL.stone, 4, 5)
    px(ctx, ox + 2, 18, PAL.stoneDark, 8, 2)
  }
  register(scene, T.lantern, c, 12, 20)
}

function wisp(scene: Phaser.Scene) {
  // Fog wisps: the creatures the fog breeds. Two frames of a flickering tail.
  const [c, ctx] = canvas(16 * 2, 16)
  for (let f = 0; f < 2; f++) {
    const ox = f * 16
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, (y - 6) * 1.1)
        if (d < 5.5) px(ctx, ox + x, y, d < 3 ? PAL.ivory : PAL.fog, 1, 1, d < 3 ? 1 : 0.9)
      }
    const tail = f ? [[5, 11], [6, 12], [7, 13], [6, 14]] : [[9, 11], [9, 12], [8, 13], [9, 14]]
    tail.forEach(([x, y]) => px(ctx, ox + x, y, PAL.fog, 2, 1, 0.8))
    px(ctx, ox + 5, 5, PAL.dusk, 2, 2)
    px(ctx, ox + 9, 5, PAL.dusk, 2, 2)
    px(ctx, ox + 5, 5, PAL.danger)
    px(ctx, ox + 9, 5, PAL.danger)
  }
  register(scene, T.wisp, c, 16, 16)
}

function effects(scene: Phaser.Scene) {
  {
    const [c, ctx] = canvas(2, 2)
    px(ctx, 0, 0, 0xffffff, 2, 2)
    register(scene, T.dot, c)
  }
  {
    // Soft round light, used for glows, dust and fog puffs.
    const [c, ctx] = canvas(32, 32)
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.4, 'rgba(255,255,255,0.45)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 32, 32)
    register(scene, T.soft, c)
  }
  {
    // Ki blast: a bright pixel core.
    const [c, ctx] = canvas(12, 12)
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const d = Math.hypot(x - 5.5, y - 5.5)
        if (d < 5.5) px(ctx, x, y, d < 2.5 ? 0xffffff : d < 4 ? PAL.ki : 0x3fb6d6)
      }
    register(scene, T.blast, c)
  }
  {
    // Flame: a small teardrop of light, the building block of the power-up aura.
    const [c, ctx] = canvas(6, 10)
    sprite(ctx, 0, 0, ['..a...', '..a...', '.aba..', '.aba..', 'abbba.', 'abcba.', 'abcba.', 'abbba.', '.aba..', '..a...'], {
      a: 0xffffff, b: 0xffffff, c: 0xffffff,
    })
    register(scene, T.flame, c)
  }
  {
    // Ring: a shockwave outline.
    const [c, ctx] = canvas(64, 64)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(32, 32, 29, 0, Math.PI * 2)
    ctx.stroke()
    register(scene, T.ring, c)
  }
}

function sign(scene: Phaser.Scene) {
  const [c, ctx] = canvas(16, 16)
  px(ctx, 7, 8, PAL.earthDark, 2, 8)
  px(ctx, 1, 2, PAL.goldDeep, 14, 7)
  px(ctx, 1, 2, PAL.gold, 14, 1)
  px(ctx, 3, 4, PAL.earthDark, 8, 1)
  px(ctx, 3, 6, PAL.earthDark, 10, 1)
  register(scene, T.sign, c)
}

// ---- Backgrounds: layered for parallax depth ----

const BG_W = 512

function backgrounds(scene: Phaser.Scene) {
  skies(scene)
  stars(scene)
  ridge(scene, T.far, 11, { base: 0x7d9cc4, snow: 0xf0f4ff, peak: VIEW_H * 0.5, rough: VIEW_H * 0.32, steps: 3 })
  cliffs(scene)
  canopy(scene)
  fog(scene)
  waterfall(scene)
  rays(scene)
  backrock(scene)
  shrine(scene)
}

function skies(scene: Phaser.Scene) {
  const make = (key: string, stops: number[]) => {
    const [c, ctx] = canvas(4, VIEW_H)
    // Banded rather than smooth: dithered stripes read as pixel art.
    const bands = 18
    for (let b = 0; b < bands; b++) {
      const t = b / (bands - 1)
      const seg = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)))
      const local = t * (stops.length - 1) - seg
      px(ctx, 0, Math.floor((b * VIEW_H) / bands), mix(stops[seg], stops[seg + 1], local), 4, Math.ceil(VIEW_H / bands))
    }
    register(scene, key, c)
  }
  make(T.skyDusk, [0x241a46, 0x3d2a66, 0x7a4278, 0xc9677c, 0xf2a27a, 0xf7c98c])
  make(T.skyDawn, [0x3f6f9a, 0x7fb3c9, 0xc9dcc0, PAL.dawn, 0xffe2a8])
}

function stars(scene: Phaser.Scene) {
  const [c, ctx] = canvas(BG_W, VIEW_H)
  const r = rng(3)
  for (let i = 0; i < 90; i++) px(ctx, Math.floor(r() * BG_W), Math.floor(r() * VIEW_H * 0.55), PAL.ivory, 1, 1, 0.3 + r() * 0.7)
  register(scene, T.stars, c)
}

/** A mountain ridge across the full width, seamless when tiled. */
function ridge(scene: Phaser.Scene, key: string, seed: number, o: { base: number; snow: number; peak: number; rough: number; steps: number }) {
  const [c, ctx] = canvas(BG_W, VIEW_H)
  const r = rng(seed)
  const n = 9
  const peaks = Array.from({ length: n }, () => o.peak - r() * o.rough)
  const heightAt = (x: number) => {
    const f = (x / BG_W) * n
    const i = Math.floor(f)
    const t = f - i
    const a = peaks[i % n]
    const b = peaks[(i + 1) % n]
    const tri = Math.abs(((x * 0.07) % 2) - 1) * 6
    return a + (b - a) * (t * t * (3 - 2 * t)) - tri
  }
  for (let x = 0; x < BG_W; x++) {
    const h = Math.floor(heightAt(x) / o.steps) * o.steps
    px(ctx, x, h, o.base, 1, VIEW_H - h)
    px(ctx, x, h, o.snow, 1, 2 + ((x * 7) % 3))
  }
  register(scene, key, c)
}

function cliffs(scene: Phaser.Scene) {
  // Mid layer: green terraced cliffs with distant waterfalls, The Springs' signature.
  const [c, ctx] = canvas(BG_W, VIEW_H)
  const r = rng(21)
  const top = (x: number) => Math.round(VIEW_H * 0.46 + Math.sin(x * 0.021) * 12 + Math.sin(x * 0.057 + 1) * 6)
  for (let x = 0; x < BG_W; x++) {
    const h = Math.floor(top(x) / 3) * 3
    px(ctx, x, h, 0x3f7a5e, 1, VIEW_H - h)
    px(ctx, x, h, 0x7cc27a, 1, 3)
    if (x % 23 < 2) px(ctx, x, h + 6, 0x346a50, 1, VIEW_H - h - 6) // terrace cracks
  }
  for (const fx of [70, 260, 410]) {
    const h = Math.floor(top(fx) / 3) * 3
    for (let y = h; y < VIEW_H; y++) {
      px(ctx, fx, y, 0x6fb8c8, 3, 1, 0.75)
      if (r() < 0.35) px(ctx, fx + Math.floor(r() * 3), y, 0xd8f2f4, 1, 1, 0.8)
    }
  }
  register(scene, T.mid, c)
}

function canopy(scene: Phaser.Scene) {
  // Near layer: dark tree silhouettes, the closest thing behind the playfield.
  const [c, ctx] = canvas(BG_W, VIEW_H)
  const r = rng(33)
  for (let i = 0; i < 16; i++) {
    const x = Math.floor((i / 16) * BG_W + r() * 18)
    const h = Math.floor(VIEW_H * (0.5 + r() * 0.3))
    const base = VIEW_H
    px(ctx, x + 6, base - h + 20, 0x2a4a2c, 4, h)
    for (let y = 0; y < 34; y++) {
      const w = Math.floor(22 * Math.sin((y / 34) * Math.PI)) + 4
      const yy = base - h + y
      px(ctx, x + 8 - w / 2, yy, 0x2f5f3a, w, 1)
      // the canopy wraps around the tile edge so it stays seamless
      if (x + 8 + w / 2 > BG_W) px(ctx, x + 8 - w / 2 - BG_W, yy, 0x2f5f3a, w, 1)
    }
  }
  register(scene, T.near, c)
}

function fog(scene: Phaser.Scene) {
  const [c, ctx] = canvas(BG_W, 128)
  const r = rng(44)
  for (let i = 0; i < 70; i++) {
    const x = r() * BG_W
    const y = 30 + r() * 80
    const rad = 14 + r() * 26
    for (const dx of [0, -BG_W, BG_W]) {
      const g = ctx.createRadialGradient(x + dx, y, 0, x + dx, y, rad)
      g.addColorStop(0, 'rgba(220,214,235,0.22)')
      g.addColorStop(1, 'rgba(220,214,235,0)')
      ctx.fillStyle = g
      ctx.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2)
    }
  }
  register(scene, T.fog, c)
}

function waterfall(scene: Phaser.Scene) {
  // One 16x32 strip that scrolls downward to animate a falling column of water.
  const [c, ctx] = canvas(TILE, 32)
  const r = rng(55)
  px(ctx, 0, 0, PAL.water, TILE, 32)
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(r() * TILE)
    const y = Math.floor(r() * 32)
    px(ctx, x, y, r() < 0.5 ? PAL.waterLight : 0xffffff, 1, 2 + Math.floor(r() * 4), 0.85)
  }
  px(ctx, 0, 0, 0x2c6e86, 1, 32)
  px(ctx, TILE - 1, 0, 0x2c6e86, 1, 32)
  register(scene, T.waterfall, c)
}

function backrock(scene: Phaser.Scene) {
  // The dark rock wall behind caves and secret rooms, so you feel enclosed instead of seeing the sky.
  const [c, ctx] = canvas(32, 32)
  const r = rng(77)
  px(ctx, 0, 0, 0x1c221d, 32, 32)
  for (const [x, y, w, h] of [[0, 0, 15, 10], [16, 0, 16, 7], [0, 11, 9, 11], [10, 11, 22, 9], [0, 23, 20, 9], [21, 21, 11, 11]]) {
    px(ctx, x + 1, y + 1, 0x252c26, w - 1, h - 1)
    px(ctx, x + 1, y + 1, 0x2d352e, w - 1, 1)
  }
  for (let i = 0; i < 30; i++) px(ctx, Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? 0x161b17 : 0x323b33)
  register(scene, T.backrock, c)
}

function shrine(scene: Phaser.Scene) {
  // A Darb-green banner with gold trim and the path mark, hung from the shrine's pillars.
  {
    const [c, ctx] = canvas(12, 44)
    px(ctx, 0, 0, PAL.goldDeep, 12, 2)
    px(ctx, 1, 2, PAL.forest, 10, 36)
    px(ctx, 1, 2, PAL.gold, 1, 36)
    px(ctx, 10, 2, PAL.gold, 1, 36)
    for (let i = 0; i < 5; i++) px(ctx, 1 + i, 38 + i, PAL.forest, 10 - i * 2, 1)
    ;[[4, 26], [5, 25], [6, 24], [7, 23], [7, 22], [6, 21], [5, 20], [5, 19], [6, 18]].forEach(([x, y]) => px(ctx, x, y, PAL.goldLight))
    px(ctx, 6, 15, PAL.goldLight, 2, 2)
    register(scene, T.banner, c)
  }
  // A soft vertical beam of light for the seal.
  {
    const [c, ctx] = canvas(32, 128)
    const g = ctx.createLinearGradient(0, 0, 32, 0)
    g.addColorStop(0, 'rgba(255,230,170,0)')
    g.addColorStop(0.5, 'rgba(255,230,170,0.55)')
    g.addColorStop(1, 'rgba(255,230,170,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 32, 128)
    const fade = ctx.createLinearGradient(0, 0, 0, 128)
    fade.addColorStop(0, 'rgba(0,0,0,1)')
    fade.addColorStop(0.3, 'rgba(0,0,0,0)')
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 32, 128)
    register(scene, T.beam, c)
  }
}

function rays(scene: Phaser.Scene) {
  // Light shafts for the moment the region relights.
  const [c, ctx] = canvas(VIEW_W, VIEW_H)
  const r = rng(66)
  for (let i = 0; i < 7; i++) {
    const x = 40 + r() * (VIEW_W - 80)
    const w = 10 + r() * 26
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H)
    g.addColorStop(0, 'rgba(255,236,190,0.35)')
    g.addColorStop(1, 'rgba(255,236,190,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + w, 0)
    ctx.lineTo(x + w * 2.4 - 40, VIEW_H)
    ctx.lineTo(x - 40, VIEW_H)
    ctx.closePath()
    ctx.fill()
  }
  register(scene, T.rays, c)
}

export type { Ctx }
