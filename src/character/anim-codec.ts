import * as THREE from 'three';

/**
 * The visitor's motion-captured clips (public/media/models/visitor-anims.bin,
 * built by scripts/build-visitor-anims.mjs from Mixamo FBX files): the bone
 * map and the retarget math the build uses, and the compact binary both
 * sides share. Pure (three's maths only), so the build script (Node, type
 * stripping) and the unit tests import it as it is.
 *
 * The retarget, per bone and frame, in world space: the source bone's turn
 * away from its own rest (Mixamo's T-pose), applied to the visitor's bone
 * after a fixed rest correction that swings the visitor's rest direction
 * (arms hanging, identity bind rotations) onto the source's rest direction
 * (arms out):
 *
 *   Qt(t) = Qs(t) · Qs_rest⁻¹ · A,   A = the shortest arc from the visitor's
 *   rest bone direction to Mixamo's
 *
 * then made local to the visitor's parent bone. Mixamo's shoulders fold into
 * the arms (the arm's world turn already carries them), its toes are dropped.
 */

/** The visitor's animated bones, parents first (Root stays at rest). */
export const BONES = [
  'Hips',
  'Spine',
  'Spine1',
  'Chest',
  'Neck',
  'Head',
  'ArmL',
  'ForeArmL',
  'HandL',
  'ArmR',
  'ForeArmR',
  'HandR',
  'ThighL',
  'ShinL',
  'FootL',
  'ThighR',
  'ShinR',
  'FootR',
] as const;
export type BoneName = (typeof BONES)[number];

/** Each bone's parent (an index into BONES; −1: the Root, which is at the origin). */
export const PARENT: readonly number[] = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 3, 9, 10, 0, 12, 13, 0, 15, 16];

/**
 * Mixamo's bone for each of the visitor's (the "mixamorig" prefix dropped).
 * Spine2 is the chest; LeftShoulder/RightShoulder fold into the arms.
 */
export const MIXAMO: Record<BoneName, string> = {
  Hips: 'Hips',
  Spine: 'Spine',
  Spine1: 'Spine1',
  Chest: 'Spine2',
  Neck: 'Neck',
  Head: 'Head',
  ArmL: 'LeftArm',
  ForeArmL: 'LeftForeArm',
  HandL: 'LeftHand',
  ArmR: 'RightArm',
  ForeArmR: 'RightForeArm',
  HandR: 'RightHand',
  ThighL: 'LeftUpLeg',
  ShinL: 'LeftLeg',
  FootL: 'LeftFoot',
  ThighR: 'RightUpLeg',
  ShinR: 'RightLeg',
  FootR: 'RightFoot',
};

/**
 * Where each bone points at rest, for the rest correction: toward this
 * child joint, on each skeleton. `null`: the same correction as another bone
 * (the hands continue the forearms), or none (the head, the hips — both
 * skeletons stand upright facing +z). The feet point at the toe tips.
 */
export const AIM: Record<BoneName, { src: string; dst: BoneName | 'toe' } | { same: BoneName } | null> = {
  Hips: null,
  Spine: { src: 'Spine1', dst: 'Spine1' },
  Spine1: { src: 'Spine2', dst: 'Chest' },
  Chest: { src: 'Neck', dst: 'Neck' },
  Neck: { src: 'Head', dst: 'Head' },
  Head: null,
  ArmL: { src: 'LeftForeArm', dst: 'ForeArmL' },
  ForeArmL: { src: 'LeftHand', dst: 'HandL' },
  HandL: { same: 'ForeArmL' },
  ArmR: { src: 'RightForeArm', dst: 'ForeArmR' },
  ForeArmR: { src: 'RightHand', dst: 'HandR' },
  HandR: { same: 'ForeArmR' },
  ThighL: { src: 'LeftLeg', dst: 'ShinL' },
  ShinL: { src: 'LeftFoot', dst: 'FootL' },
  FootL: { src: 'LeftToe_End', dst: 'toe' },
  ThighR: { src: 'RightLeg', dst: 'ShinR' },
  ShinR: { src: 'RightFoot', dst: 'FootR' },
  FootR: { src: 'RightToe_End', dst: 'toe' },
};

const _q = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** The rest correction A: the shortest arc taking the visitor's rest direction onto the source's. */
export function restCorrection(visitorDir: THREE.Vector3, sourceDir: THREE.Vector3, out = new THREE.Quaternion()) {
  return out.setFromUnitVectors(_a.copy(visitorDir).normalize(), _b.copy(sourceDir).normalize());
}

/**
 * One frame: the visitor's world rotations from the source's (Qs, world) and
 * the per-bone rest data (Qs_rest⁻¹ and A), written as LOCAL rotations into
 * `out` (4 floats per bone, BONES order). `world` is scratch (4 per bone).
 */
export function retargetFrame(
  srcWorld: readonly THREE.Quaternion[],
  srcRestInv: readonly THREE.Quaternion[],
  correction: readonly THREE.Quaternion[],
  world: THREE.Quaternion[],
  out: Float32Array,
  o = 0,
) {
  for (let i = 0; i < BONES.length; i++) {
    world[i].copy(srcWorld[i]).multiply(srcRestInv[i]).multiply(correction[i]);
    const p = PARENT[i];
    if (p < 0) _q.copy(world[i]);
    else _q.copy(world[p]).invert().multiply(world[i]);
    out[o + i * 4] = _q.x;
    out[o + i * 4 + 1] = _q.y;
    out[o + i * 4 + 2] = _q.z;
    out[o + i * 4 + 3] = _q.w;
  }
}

// ------------------------------------------------------------------ binary --

/**
 * One clip as stored: `fps` frames a second, `frames` of them; the hips'
 * local position (m, 3 per frame) and every bone's local rotation (4 per
 * bone per frame, BONES order); `meta` what the engine needs to know about
 * it (see build-visitor-anims.mjs), and optional per-frame curves (root
 * motion taken out of the hips: `dist`, forward metres; `yaw`, radians).
 */
export interface ClipData {
  name: string;
  fps: number;
  frames: number;
  hips: Float32Array;
  quats: Float32Array;
  curves: Record<string, Float32Array>;
  meta: Record<string, number | number[] | string | boolean>;
}

const MAGIC = 0x4d4e4156; // "VANM"
const VERSION = 1;
/** hips positions: int16 in quarter millimetres (±8 m) */
const POS_UNIT = 1 / 4000;
const SQ = Math.SQRT1_2;
/** smallest-three components: 15 bits over ±1/√2 */
const QS = 16383 / SQ;

/**
 * A unit quaternion as three int16s: the three smallest components (the
 * largest, dropped, made positive), the dropped one's index in the low bits
 * of the first two.
 */
export function packQuat(x: number, y: number, z: number, w: number, out: Int16Array, o: number) {
  const c = [x, y, z, w];
  let big = 0;
  for (let i = 1; i < 4; i++) if (Math.abs(c[i]) > Math.abs(c[big])) big = i;
  const s = c[big] < 0 ? -1 : 1;
  let k = 0;
  for (let i = 0; i < 4; i++) {
    if (i === big) continue;
    const v = Math.max(-16383, Math.min(16383, Math.round(c[i] * s * QS)));
    const bit = k === 0 ? big & 1 : k === 1 ? (big >> 1) & 1 : 0;
    out[o + k] = k < 2 ? v * 2 + bit : v;
    k++;
  }
}

export function unpackQuat(src: Int16Array, o: number, out: Float32Array, p: number) {
  const a = src[o];
  const b = src[o + 1];
  const big = (a & 1) | ((b & 1) << 1);
  const v0 = (a >> 1) / QS;
  const v1 = (b >> 1) / QS;
  const v2 = src[o + 2] / QS;
  const rest = Math.sqrt(Math.max(0, 1 - v0 * v0 - v1 * v1 - v2 * v2));
  let k = 0;
  const vs = [v0, v1, v2];
  for (let i = 0; i < 4; i++) out[p + i] = i === big ? rest : vs[k++];
}

/** Write the clips into one buffer: a header (JSON), then int16 frames, then float32 curves. */
export function encodeClips(clips: ClipData[]): Uint8Array {
  const n = BONES.length;
  const header: {
    v: number;
    bones: readonly string[];
    clips: {
      name: string;
      fps: number;
      frames: number;
      meta: ClipData['meta'];
      curves: string[];
    }[];
  } = { v: VERSION, bones: BONES, clips: [] };
  const parts: Int16Array[] = [];
  const curves: Float32Array[] = [];
  for (const c of clips) {
    const q = new Int16Array(c.frames * (3 + n * 3));
    let o = 0;
    for (let f = 0; f < c.frames; f++) {
      for (let k = 0; k < 3; k++) q[o++] = Math.max(-32767, Math.min(32767, Math.round(c.hips[f * 3 + k] / POS_UNIT)));
      for (let b = 0; b < n; b++) {
        const i = (f * n + b) * 4;
        packQuat(c.quats[i], c.quats[i + 1], c.quats[i + 2], c.quats[i + 3], q, o);
        o += 3;
      }
    }
    parts.push(q);
    const names = Object.keys(c.curves);
    for (const k of names) curves.push(c.curves[k]);
    header.clips.push({ name: c.name, fps: c.fps, frames: c.frames, meta: c.meta, curves: names });
  }
  const json = new TextEncoder().encode(JSON.stringify(header));
  const pad = (4 - ((12 + json.length) % 4)) % 4;
  let size = 12 + json.length + pad;
  for (const p of parts) size += p.byteLength;
  size += (4 - (size % 4)) % 4;
  for (const c of curves) size += c.byteLength;
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, VERSION, true);
  dv.setUint32(8, json.length + pad, true);
  out.set(json, 12);
  for (let i = 0; i < pad; i++) out[12 + json.length + i] = 0x20;
  let at = 12 + json.length + pad;
  for (const p of parts) {
    out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at);
    at += p.byteLength;
  }
  at += (4 - (at % 4)) % 4;
  for (const c of curves) {
    out.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), at);
    at += c.byteLength;
  }
  return out;
}

/** Read the clips back (little-endian hosts: every browser and Node here). */
export function decodeClips(buf: ArrayBuffer): ClipData[] {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('visitor-anims: not an animation file');
  if (dv.getUint32(4, true) !== VERSION) throw new Error('visitor-anims: unknown version');
  const len = dv.getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, len))) as {
    bones: string[];
    clips: { name: string; fps: number; frames: number; meta: ClipData['meta']; curves: string[] }[];
  };
  const n = header.bones.length;
  if (n !== BONES.length || header.bones.some((b, i) => b !== BONES[i]))
    throw new Error('visitor-anims: bone list differs');
  let at = 12 + len;
  const out: ClipData[] = [];
  for (const c of header.clips) {
    const count = c.frames * (3 + n * 3);
    const q = new Int16Array(buf.slice(at, at + count * 2));
    at += count * 2;
    const hips = new Float32Array(c.frames * 3);
    const quats = new Float32Array(c.frames * n * 4);
    let o = 0;
    for (let f = 0; f < c.frames; f++) {
      for (let k = 0; k < 3; k++) hips[f * 3 + k] = q[o++] * POS_UNIT;
      for (let b = 0; b < n; b++) {
        unpackQuat(q, o, quats, (f * n + b) * 4);
        o += 3;
      }
    }
    out.push({ name: c.name, fps: c.fps, frames: c.frames, meta: c.meta, hips, quats, curves: {} });
  }
  at += (4 - (at % 4)) % 4;
  header.clips.forEach((c, i) => {
    for (const k of c.curves) {
      out[i].curves[k] = new Float32Array(buf.slice(at, at + c.frames * 4));
      at += c.frames * 4;
    }
  });
  return out;
}
