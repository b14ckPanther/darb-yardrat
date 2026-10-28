import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { buildLib, type AnimLib } from '../character/anims'

// The models come from Nour's World, compressed the same way (meshopt geometry, KTX2 textures).

export type Assets = {
  hero: GLTF
  anims: AnimLib
  trees: GLTF
  rocks: GLTF
  plants: GLTF
  mountains: GLTF
  dragonballs: GLTF
  /** Super Saiyan hair, cut from billal5745's Goku sculpt (CC-BY-4.0) by tools/cut-hair.mjs. */
  ssjHair: THREE.BufferGeometry
  /** Super Saiyan body, cut from the same sculpt by tools/cut-body.mjs, in the sculpt's own coordinates. */
  ssjBody: SuperBodyData
}

export type SuperBodyData = {
  pos: Float32Array
  nor: Float32Array
  col: Uint8Array // rgb + body part (0 torso, 1/2 left/right arm, 3/4 left/right leg)
  idx: Uint32Array
  xc: number
  zc: number
  neckBase: number
}

const base = import.meta.env.BASE_URL

export async function loadAssets(renderer: THREE.WebGLRenderer, onProgress: (p: number) => void): Promise<Assets> {
  const ktx2 = new KTX2Loader().setTranscoderPath(`${base}basis/`).detectSupport(renderer)
  const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)

  const files = ['owner', 'trees', 'rocks', 'plants', 'mountains', 'dragonballs'] as const
  const weights = { owner: 1.8, trees: 0.9, rocks: 1.4, plants: 0.3, mountains: 1.3, dragonballs: 5.7, anims: 0.5 }
  const total = Object.values(weights).reduce((a, b) => a + b, 0)
  const done: Record<string, number> = {}
  const report = () => onProgress(Object.entries(done).reduce((a, [k, v]) => a + v * weights[k as keyof typeof weights], 0) / total)

  const models = await Promise.all(
    files.map((f) =>
      gltf.loadAsync(`${base}models/${f}.glb`, (e) => {
        done[f] = e.total ? e.loaded / e.total : 0
        report()
      }),
    ),
  )
  const animBuf = await fetch(`${base}models/visitor-anims.bin`).then((r) => {
    if (!r.ok) throw new Error(`anims: ${r.status}`)
    return r.arrayBuffer()
  })
  done.anims = 1
  report()
  const hairBuf = await fetch(`${base}models/ssj-hair.bin`).then((r) => {
    if (!r.ok) throw new Error(`hair: ${r.status}`)
    return r.arrayBuffer()
  })
  const ssjHair = readHair(hairBuf)
  const bodyBuf = await fetch(`${base}models/ssj-body.bin`).then((r) => {
    if (!r.ok) throw new Error(`body: ${r.status}`)
    return r.arrayBuffer()
  })
  const [verts, count] = new Uint32Array(bodyBuf, 0, 2)
  const [xc, zc, neckBase] = new Float32Array(bodyBuf, 8, 3)
  const ssjBody: SuperBodyData = {
    pos: new Float32Array(bodyBuf, 32, verts * 3),
    nor: new Float32Array(bodyBuf, 32 + verts * 12, verts * 3),
    col: new Uint8Array(bodyBuf, 32 + verts * 24, verts * 4),
    idx: new Uint32Array(bodyBuf, 32 + verts * 28, count),
    xc,
    zc,
    neckBase,
  }

  const [hero, trees, rocks, plants, mountains, dragonballs] = models
  // Fit the clips to Nour's own legs, measured from the model's rest pose.
  hero.scene.updateMatrixWorld(true)
  const hips = hero.scene.getObjectByName('Hips')!
  const thigh = hero.scene.getObjectByName('ThighL')!
  const leg = thigh.getWorldPosition(new THREE.Vector3()).y
  const anims = buildLib(animBuf, hips.position.clone(), leg)
  return { hero, anims, trees, rocks, plants, mountains, dragonballs, ssjHair, ssjBody }
}

/** [u32 verts, u32 indices, f32 base width, pad] positions normals indices; centred on the crown, facing +z. */
function readHair(buf: ArrayBuffer) {
  const head = new Uint32Array(buf, 0, 4)
  const verts = head[0]
  const count = head[1]
  const width = new Float32Array(buf, 8, 1)[0]
  const pos = new Float32Array(buf, 16, verts * 3)
  const nor = new Float32Array(buf, 16 + verts * 12, verts * 3)
  const idx = new Uint32Array(buf, 16 + verts * 24, count)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.userData.baseWidth = width
  return g
}
