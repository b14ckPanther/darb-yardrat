// Reads every triangle of a (non-compressed) glb into world space (applies the Sketchfab root matrix: x, z, -y).
import { readFileSync } from 'node:fs'
export function load(src) {
  const b = readFileSync(src)
  const jl = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + jl).toString())
  const bin = 20 + jl + 8
  const view = (acc) => {
    const a = j.accessors[acc], bv = j.bufferViews[a.bufferView]
    const off = bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const n = a.count * ({ VEC3: 3, SCALAR: 1 }[a.type])
    const sz = a.componentType === 5123 ? 2 : 4
    const buf = b.buffer.slice(b.byteOffset + off, b.byteOffset + off + n * sz)
    return a.componentType === 5126 ? new Float32Array(buf) : a.componentType === 5125 ? new Uint32Array(buf) : new Uint16Array(buf)
  }
  const P = [], N = [], I = []
  for (const mesh of j.meshes) for (const prim of mesh.primitives) {
    const pos = view(prim.attributes.POSITION), nor = view(prim.attributes.NORMAL), idx = view(prim.indices)
    const base = P.length / 3
    for (let i = 0; i < pos.length; i += 3) { P.push(pos[i], pos[i + 2], -pos[i + 1]); N.push(nor[i], nor[i + 2], -nor[i + 1]) }
    for (const k of idx) I.push(base + k)
  }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) }
}
