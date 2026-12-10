import type { Cell, Level } from '../level/builder'

// The level grid as the physics sees it. World x is the column; world y is up, so a cell's row is -y.
// Cell (col, row) covers x ∈ [col, col+1) and y ∈ (-(row+1), -row].

export class Tiles {
  constructor(private level: Level) {}

  get w() {
    return this.level.w
  }
  get h() {
    return this.level.h
  }

  cell(col: number, row: number): Cell {
    if (col < 0 || col >= this.level.w) return 'S'
    if (row < 0) return '.'
    if (row >= this.level.h) return '#'
    return this.level.grid[row][col]
  }

  at(x: number, y: number): Cell {
    return this.cell(Math.floor(x), Math.floor(-y))
  }

  solid(c: Cell) {
    return c === '#' || c === 'S' || c === 'C'
  }

  solidAt(x: number, y: number) {
    return this.solid(this.at(x, y))
  }

  set(col: number, row: number, c: Cell) {
    if (row >= 0 && row < this.level.h && col >= 0 && col < this.level.w) this.level.grid[row][col] = c
  }

  /** The y of the first floor at or below (x, y), or null if there is none. */
  floorBelow(x: number, y: number): number | null {
    const col = Math.floor(x)
    for (let row = Math.max(0, Math.floor(-y)); row < this.level.h; row++) {
      const c = this.cell(col, row)
      if (this.solid(c) || c === '=') return -row
    }
    return null
  }
}

export type Body = { x: number; y: number; vx: number; vy: number; w: number; h: number; grounded: boolean }

const EPS = 1e-4

/**
 * Moves a box (x = centre, y = feet) through the grid, one axis at a time, stopping at solid cells.
 * Planks are one-way: they only stop you from above, and only if you were above them already.
 */
export function moveBody(t: Tiles, b: Body, dt: number) {
  // Horizontal
  let nx = b.x + b.vx * dt
  const top = b.y + b.h - EPS
  const bottom = b.y + EPS
  const rows = rowsSpanning(bottom, top)
  if (b.vx > 0) {
    const edge = nx + b.w / 2
    const col = Math.floor(edge)
    if (rows.some((r) => t.solid(t.cell(col, r)))) {
      nx = col - b.w / 2 - EPS
      b.vx = 0
    }
  } else if (b.vx < 0) {
    const edge = nx - b.w / 2
    const col = Math.floor(edge)
    if (rows.some((r) => t.solid(t.cell(col, r)))) {
      nx = col + 1 + b.w / 2 + EPS
      b.vx = 0
    }
  }
  b.x = nx

  // Vertical
  const prevFeet = b.y
  let ny = b.y + b.vy * dt
  const cols = colsSpanning(b.x - b.w / 2 + EPS, b.x + b.w / 2 - EPS)
  b.grounded = false
  if (b.vy <= 0) {
    const row = Math.floor(-ny)
    const surface = -row
    const hit = cols.some((c) => {
      const cell = t.cell(c, row)
      return t.solid(cell) || (cell === '=' && prevFeet >= surface - EPS)
    })
    if (hit && ny < surface) {
      ny = surface
      b.vy = 0
      b.grounded = true
    }
  } else {
    const head = ny + b.h
    const row = Math.floor(-head)
    if (cols.some((c) => t.solid(t.cell(c, row)))) {
      ny = -(row + 1) - b.h - EPS
      b.vy = 0
    }
  }
  b.y = ny

  // Standing exactly on a surface counts as grounded even when not moving down this frame.
  if (!b.grounded && b.vy <= 0) {
    const row = Math.floor(-(b.y - 0.02))
    if (Math.abs(b.y + row) < 0.02 && cols.some((c) => t.solid(t.cell(c, row)) || t.cell(c, row) === '=')) b.grounded = true
  }
}

function rowsSpanning(bottom: number, top: number) {
  const out: number[] = []
  for (let r = Math.floor(-top); r <= Math.floor(-bottom); r++) out.push(r)
  return out
}

function colsSpanning(left: number, right: number) {
  const out: number[] = []
  for (let c = Math.floor(left); c <= Math.floor(right); c++) out.push(c)
  return out
}
