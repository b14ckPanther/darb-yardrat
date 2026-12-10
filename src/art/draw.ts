import Phaser from 'phaser'

// Small helpers for drawing pixel art onto canvases and registering them as Phaser textures.

export type Ctx = CanvasRenderingContext2D

export const hex = (c: number, a = 1) =>
  a >= 1
    ? `#${c.toString(16).padStart(6, '0')}`
    : `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`

export const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** Multiplies two colours channel by channel, the way a tint does. */
export const multiply = (a: number, b: number) => {
  const ch = (s: number) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** Deterministic random numbers, so the art looks the same on every load. */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  return [c, ctx]
}

export const px = (ctx: Ctx, x: number, y: number, color: number, w = 1, h = 1, a = 1) => {
  ctx.fillStyle = hex(color, a)
  ctx.fillRect(x, y, w, h)
}

/** Registers a canvas as a texture. With a frame size, it is cut into numbered frames like a spritesheet. */
export function register(scene: Phaser.Scene, key: string, c: HTMLCanvasElement, frameW?: number, frameH?: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key)
  const tex = scene.textures.addCanvas(key, c)!
  if (frameW && frameH) {
    const cols = Math.floor(c.width / frameW)
    const rows = Math.floor(c.height / frameH)
    let i = 0
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) tex.add(i++, 0, q * frameW, r * frameH, frameW, frameH)
  }
  return tex
}

/** Draws a sprite from rows of characters, where each character maps to a colour ('.' is transparent). */
export function sprite(ctx: Ctx, ox: number, oy: number, rows: string[], colors: Record<string, number>) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = colors[row[x]]
      if (c !== undefined) px(ctx, ox + x, oy + y, c)
    }
  })
}
