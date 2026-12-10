import { TILE_ID } from '../art/textures'

// Builds a level from readable calls ("ground from x to x at this height", "a plank here")
// instead of a hand-typed grid, which is easy to get wrong at 200 tiles wide.
// All positions are in tiles. Entity positions name the tile the thing stands in.

type Cell = '.' | '#' | 'S' | 'C' | '=' | 't'
export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export type Level = {
  w: number
  h: number
  tiles: number[][] // -1 = empty
  player: Point
  coins: Point[]
  gems: Point[]
  lanterns: Point[]
  wisps: Point[]
  signs: Array<Point & { text: string }>
  seal: Point
  waterfalls: Array<{ x: number; top: number; bottom: number }>
  water: Rect[]
  secrets: Array<Rect & { name: string }>
  backwalls: Rect[]
}

export class LevelBuilder {
  private grid: Cell[][]
  private lv: Omit<Level, 'tiles' | 'w' | 'h'> = {
    player: { x: 2, y: 2 },
    coins: [],
    gems: [],
    lanterns: [],
    wisps: [],
    signs: [],
    seal: { x: 0, y: 0 },
    waterfalls: [],
    water: [],
    secrets: [],
    backwalls: [],
  }

  constructor(readonly w: number, readonly h: number) {
    this.grid = Array.from({ length: h }, () => Array<Cell>(w).fill('.'))
  }

  private set(x: number, y: number, c: Cell) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.grid[y][x] = c
  }

  fill(x: number, y: number, w: number, h: number, c: Cell) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c)
  }

  clear(x: number, y: number, w: number, h: number) {
    this.fill(x, y, w, h, '.')
  }

  /** Solid ground from column x0 to x1 (inclusive), with its surface at row `top`, down to the bottom. */
  ground(x0: number, x1: number, top: number, c: Cell = '#') {
    this.fill(x0, top, x1 - x0 + 1, this.h - top, c)
  }

  plank(x: number, y: number, w: number) {
    this.fill(x, y, w, 1, '=')
  }

  thorns(x0: number, x1: number, y: number) {
    this.fill(x0, y, x1 - x0 + 1, 1, 't')
  }

  player(x: number, y: number) {
    this.lv.player = { x, y }
  }

  coins(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) this.lv.coins.push({ x: x + i, y })
  }

  /** Coins along a small arch, which reads as "jump here". */
  coinArc(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) this.lv.coins.push({ x: x + i, y: y - Math.round(Math.sin((i / Math.max(1, n - 1)) * Math.PI) * 2) })
  }

  gem(x: number, y: number) {
    this.lv.gems.push({ x, y })
  }

  lantern(x: number, y: number) {
    this.lv.lanterns.push({ x, y })
  }

  wisp(x: number, y: number) {
    this.lv.wisps.push({ x, y })
  }

  sign(x: number, y: number, text: string) {
    this.lv.signs.push({ x, y, text })
  }

  seal(x: number, y: number) {
    this.lv.seal = { x, y }
  }

  waterfall(x: number, top: number, bottom: number) {
    this.lv.waterfalls.push({ x, top, bottom })
  }

  water(x0: number, x1: number, top: number, bottom: number) {
    this.lv.water.push({ x: x0, y: top, w: x1 - x0 + 1, h: bottom - top + 1 })
  }

  /** Dark rock drawn behind an enclosed space, like a cave or a secret room. */
  backwall(x: number, y: number, w: number, h: number) {
    this.lv.backwalls.push({ x, y, w, h })
  }

  secret(x: number, y: number, w: number, h: number, name: string) {
    this.lv.secrets.push({ x, y, w, h, name })
  }

  done(): Level {
    // Cracked stone doesn't count as cover: whatever is under it should look right once it's blasted away.
    const solid = (x: number, y: number) => y >= 0 && ['#', 'S'].includes(this.grid[y][x])
    // How many solid tiles sit above this one; deeper tiles are drawn darker.
    const depth = (x: number, y: number) => {
      let d = 0
      while (d < 4 && solid(x, y - d - 1)) d++
      return d
    }
    const tiles = this.grid.map((row, y) =>
      row.map((c, x) => {
        const d = depth(x, y)
        switch (c) {
          case '#':
            return d === 0 ? TILE_ID.grass : d < 3 ? TILE_ID.earth : (x * 7 + y * 13) % 11 === 0 ? TILE_ID.rootEarth : TILE_ID.deepEarth
          case 'S':
            return d === 0 ? TILE_ID.mossStone : d < 3 ? TILE_ID.stone : TILE_ID.deepStone
          case 'C':
            return TILE_ID.cracked
          case '=':
            return TILE_ID.plank
          case 't':
            return TILE_ID.thorns
          default:
            return -1
        }
      }),
    )
    // A waterfall falls through planks and stops at the first solid tile below its top.
    const passable = (t: number | undefined) => t === -1 || t === TILE_ID.plank
    const waterfalls = this.lv.waterfalls.map((f) => {
      let bottom = f.top
      while (bottom < f.bottom && passable(tiles[bottom]?.[f.x])) bottom++
      return { ...f, bottom }
    })
    return { w: this.w, h: this.h, tiles, ...this.lv, waterfalls }
  }
}
