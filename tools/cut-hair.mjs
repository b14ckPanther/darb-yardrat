// Cuts the hair out of the Super Saiyan Goku sculpt (one merged mesh, no hair object): keeps every
// triangle above the hairline, re-centres it on the crown and turns it to face +z, and writes a compact
// binary: [u32 vertCount, u32 indexCount, f32 baseWidth, f32 pad] positions(f32x3) normals(f32x3) indices(u32).
import { readFileSync, writeFileSync } from 'node:fs'
const [src, out, cutArg] = process.argv.slice(2)
const CUT = Number(cutArg ?? 0.1175)
const LOW = 0.1105 // the nape
const BACK = -0.6875 // just behind the ears (the face is toward +x)
const HEAD_Z = -0.582 // the head's centre, side to side
const b = readFileSync(src)
const jl = b.readUInt32LE(12)
const j = JSON.parse(b.subarray(20, 20 + jl).toString())
const binStart = 20 + jl + 8
const view = (acc) => {
  const a = j.accessors[acc]
  const bv = j.bufferViews[a.bufferView]
  const off = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const n = a.count * ({ VEC3: 3, SCALAR: 1 }[a.type])
  const buf = b.buffer.slice(b.byteOffset + off, b.byteOffset + off + n * (a.componentType === 5123 ? 2 : 4))
  return a.componentType === 5126 ? new Float32Array(buf) : a.componentType === 5125 ? new Uint32Array(buf) : new Uint16Array(buf)
}
const P = [], N = [], I = []
const map = new Map()
for (const mesh of j.meshes)
  for (const prim of mesh.primitives) {
    const pos = view(prim.attributes.POSITION), nor = view(prim.attributes.NORMAL), idx = view(prim.indices)
    // node matrix: world = (x, z, -y)
    const wy = (i) => pos[i * 3 + 2]
    const key = (i) => `${mesh.name}:${i}`
    const add = (i) => {
      const k = key(i)
      if (!map.has(k)) {
        map.set(k, P.length / 3)
        P.push(pos[i * 3], pos[i * 3 + 2], -pos[i * 3 + 1])
        N.push(nor[i * 3], nor[i * 3 + 2], -nor[i * 3 + 1])
      }
      return map.get(k)
    }
    for (let t = 0; t < idx.length; t += 3) {
      const [a, c, d] = [idx[t], idx[t + 1], idx[t + 2]]
      // Above the hairline everywhere; behind the face (x < BACK) the hair runs further down, over the
      // back and sides of the head, so it wraps the skull instead of sitting on it like a hat.
      // over the ears the side spikes come down too
      const side = (i) => Math.abs(-pos[i * 3 + 1] - HEAD_Z) > 0.0095
      const inHair = (i) => wy(i) > CUT || (wy(i) > LOW && (pos[i * 3] < BACK || side(i)))
      if (inHair(a) && inHair(c) && inHair(d)) I.push(add(a), add(c), add(d))
    }
  }
// centre on the base ring, bottom at y = 0, then turn so the face direction (+x) becomes +z
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
for (let i = 0; i < P.length; i += 3)
  if (P[i + 1] > CUT && P[i + 1] < CUT + 0.004) {
    minX = Math.min(minX, P[i]); maxX = Math.max(maxX, P[i]); minZ = Math.min(minZ, P[i + 2]); maxZ = Math.max(maxZ, P[i + 2])
  }
const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
const width = Math.max(maxX - minX, maxZ - minZ)
for (let i = 0; i < P.length; i += 3) {
  const x = P[i] - cx, y = P[i + 1] - CUT, z = P[i + 2] - cz // y = 0 stays at the hairline
  P[i] = -z; P[i + 1] = y; P[i + 2] = x
  const nx = N[i], nz = N[i + 2]
  N[i] = -nz; N[i + 2] = nx
}
const head = new Uint32Array([P.length / 3, I.length, 0, 0])
new Float32Array(head.buffer)[2] = width
writeFileSync(out, Buffer.concat([Buffer.from(head.buffer), Buffer.from(new Float32Array(P).buffer), Buffer.from(new Float32Array(N).buffer), Buffer.from(new Uint32Array(I).buffer)]))
console.log('verts', P.length / 3, 'tris', I.length / 3, 'base width', width.toFixed(4), 'bytes', 16 + P.length * 8 + I.length * 4)
