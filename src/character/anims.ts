import * as THREE from 'three'
import { BONES, decodeClips } from './anim-codec'

// Nour's motion-captured clips (Mixamo, retargeted and baked in Nour's World into visitor-anims.bin),
// decoded into three.js clips and fitted to the body that plays them.
// Adapted from MyPortfolio's engine/mansion/visitor-anims.ts.

export type ClipName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'runJump'
  | 'fallIdle'
  | 'land'
  | 'hardLand'
  | 'impact'
  | 'wave'
  | 'think'
  | 'tread'
  | (string & {})

export type AnimLib = Map<string, THREE.AnimationClip>

/** Root motion the clips carry, in metres for this body: how far a climb rises and reaches. */
export type ClipMeta = { rise: number; dist: number; duration: number }
export const clipMeta = new Map<string, ClipMeta>()

/** The rest of the body the clips were baked on (visitor.glb): its hips and hip-joint height. */
const VISITOR_HIPS: readonly [number, number, number] = [0, 0.91288, 0.01764]
const VISITOR_LEG = 0.87128

/**
 * Decodes the clips and fits them to a body on the same rig: rotations are shared as they are, and
 * the hips' motion is scaled by the body's leg length against the original's, so longer legs don't
 * sink into the floor.
 */
export function buildLib(buf: ArrayBuffer, hipsRest: THREE.Vector3, leg: number): AnimLib {
  const k = leg / VISITOR_LEG
  const vy = VISITOR_HIPS[1]
  const lib: AnimLib = new Map()
  for (const c of decodeClips(buf)) {
    const n = c.frames
    const times = new Float32Array(n)
    for (let f = 0; f < n; f++) times[f] = f / c.fps
    const hips = new Float32Array(c.hips.length)
    for (let i = 0; i < hips.length; i += 3) {
      // Side-scroller: keep the hips' bounce, but pin them over the feet (no drift in x or z).
      hips[i] = hipsRest.x
      hips[i + 1] = (c.hips[i + 1] - vy) * k + hipsRest.y
      hips[i + 2] = hipsRest.z
    }
    const tracks: THREE.KeyframeTrack[] = [new THREE.VectorKeyframeTrack('Hips.position', times, hips)]
    const nb = BONES.length
    BONES.forEach((b, i) => {
      const v = new Float32Array(n * 4)
      for (let f = 0; f < n; f++) v.set(c.quats.subarray((f * nb + i) * 4, (f * nb + i) * 4 + 4), f * 4)
      tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, v))
    })
    lib.set(c.name, new THREE.AnimationClip(c.name, (n - 1) / c.fps, tracks))
    const num = (key: string) => (typeof c.meta[key] === 'number' ? (c.meta[key] as number) : 0)
    clipMeta.set(c.name, { rise: num('rise') * k, dist: num('dist') * k, duration: (n - 1) / c.fps })
  }
  return lib
}
