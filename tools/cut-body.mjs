// Cuts the body (below the neck) out of the Super Saiyan Goku sculpt, simplifies it, labels each vertex
// with the body part it belongs to and paints it (skin, gi, belt, wristbands, boots), and writes it in
// Goku's own coordinates (y up, facing +x, his left at -z) for the game to fit onto Nour's skeleton.
// Out: [u32 verts, u32 indices, f32 xc, f32 zc, f32 neckBase, f32 cut, 2×pad]
//      positions f32x3, normals f32x3, colours u8x4 (rgb + part), indices u32
import { writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'
import { load } from './glbmesh.mjs'

const [src, out] = process.argv.slice(2)
const CUT = 0.1095 // the narrowest part of the neck
const NECK_BASE = 0.106 // where the neck meets the shoulders
const XC = -0.69, ZC = -0.582 // the body's centre line (front-back, side-to-side)
const { P, N, I } = load(src)

// keep triangles below the cut, then weld duplicate vertices (the sculpt is split into chunks)
const keep = []
for (let t = 0; t < I.length; t += 3) if ([0, 1, 2].every((k) => P[I[t + k] * 3 + 1] < CUT)) keep.push(I[t], I[t + 1], I[t + 2])
const weld = new Map(), pos = [], nor = [], idx = []
for (const v of keep) {
  const key = `${Math.round(P[v * 3] * 2e5)},${Math.round(P[v * 3 + 1] * 2e5)},${Math.round(P[v * 3 + 2] * 2e5)}`
  let n = weld.get(key)
  if (n === undefined) {
    n = pos.length / 3
    weld.set(key, n)
    pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])
    nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2])
  }
  idx.push(n)
}
await MeshoptSimplifier.ready
const target = 90000 // indices: 30k triangles
const [simple] = MeshoptSimplifier.simplify(new Uint32Array(idx), new Float32Array(pos), 3, target, 0.01, ['LockBorder'])
// compact the vertex list to the ones still used
const remap = new Map(), P2 = [], N2 = [], I2 = []
for (const v of simple) {
  if (!remap.has(v)) {
    remap.set(v, P2.length / 3)
    P2.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
    N2.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2])
  }
  I2.push(remap.get(v))
}

// Parts: 0 torso, 1 left arm, 2 right arm, 3 left leg, 4 right leg (Goku's left is -z)
const part = (x, y, z) => {
  const dz = z - ZC, side = dz < 0 ? 0 : 1
  const out = Math.abs(dz)
  if (y >= 0.064 && y < 0.0855 && out > 0.0106) return 1 + side
  if (y >= 0.0855 && y < 0.1 && out > 0.0118) return 1 + side
  if (y >= 0.058 && y < 0.064 && out > 0.0125) return 1 + side
  if (y < 0.064) return 3 + side
  return 0
}
const SKIN = [190, 128, 92], GI = [226, 84, 10], BLUE = [38, 70, 150], BAND = [40, 66, 140], BOOT = [44, 74, 160], TRIM = [190, 40, 34]
const C = new Uint8Array((P2.length / 3) * 4)
for (let i = 0; i < P2.length / 3; i++) {
  const x = P2[i * 3], y = P2[i * 3 + 1], z = P2[i * 3 + 2]
  const p = part(x, y, z)
  const fwd = x - XC
  let c = SKIN
  if (p === 1 || p === 2) c = y < 0.0735 && y > 0.0655 ? BAND : SKIN
  else if (y > 0.0705) c = SKIN
  else if (y > 0.0655) c = BLUE // the belt
  else if (p === 0 || fwd > 0.008) c = fwd > 0.0085 && y > 0.044 && Math.abs(z - ZC) < 0.006 ? BLUE : GI // the belt's knot hangs in front
  else if (y < 0.0125) c = y > 0.0105 ? TRIM : BOOT
  else c = GI
  C.set([...c, p], i * 4)
}
const head = new ArrayBuffer(32)
new Uint32Array(head, 0, 2).set([P2.length / 3, I2.length])
new Float32Array(head, 8, 4).set([XC, ZC, NECK_BASE, CUT])
writeFileSync(out, Buffer.concat([Buffer.from(head), Buffer.from(new Float32Array(P2).buffer), Buffer.from(new Float32Array(N2).buffer), Buffer.from(C.buffer), Buffer.from(new Uint32Array(I2).buffer)]))
console.log('welded verts', pos.length / 3, 'tris', idx.length / 3, '→ verts', P2.length / 3, 'tris', I2.length / 3)
