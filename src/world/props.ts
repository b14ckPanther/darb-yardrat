import * as THREE from 'three'
import { COL } from '../config'
import type { Level } from '../level/builder'
import { NOISE_GLSL } from './terrain'

// The things in the world, built from simple shapes and lit like everything else.

export const glowTexture = (() => {
  let tex: THREE.CanvasTexture | null = null
  return () => {
    if (tex) return tex
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
    g.addColorStop(0.6, 'rgba(255,255,255,0.12)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
})()

export function glow(color: number, size: number, opacity = 1) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
  )
  s.scale.setScalar(size)
  return s
}

/** World centre of a grid cell. */
export const cellCentre = (x: number, y: number) => new THREE.Vector3(x + 0.5, -y - 0.5, 0)

// ---- Collectibles ----

export function buildCoins(level: Level) {
  const geo = new THREE.CylinderGeometry(0.24, 0.24, 0.06, 28)
  geo.rotateX(Math.PI / 2)
  // a raised rim reads as a coin, not a disc
  const mat = new THREE.MeshStandardMaterial({ color: 0xffd36b, metalness: 0.85, roughness: 0.22, emissive: 0xb07818, emissiveIntensity: 0.55, envMapIntensity: 2.2 })
  const mesh = new THREE.InstancedMesh(geo, mat, level.coins.length)
  mesh.castShadow = true
  return mesh
}

/**
 * Dragon ball n (1–7 stars), taken from the dragonballs model and scaled to a 0.55 m ball, with a warm
 * orange glow so it reads as treasure from across the level.
 */
export function buildDragonBall(model: THREE.Object3D, n: number) {
  // three.js turns spaces in node names into underscores on load ("2 Ball" → "2_Ball")
  const src = model.getObjectByName(n === 1 ? 'Ball' : `${n}_Ball`) ?? model.getObjectByName(`${n} Ball`)!
  const ball = src.clone(true)
  ball.position.set(0, 0, 0)
  const inner = new THREE.Group()
  inner.add(ball)
  inner.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(inner)
  const size = box.getSize(new THREE.Vector3())
  const k = 0.55 / Math.max(size.x, size.y, size.z)
  inner.scale.setScalar(k)
  const c = box.getCenter(new THREE.Vector3())
  inner.position.set(-c.x * k, -c.y * k, -c.z * k)
  inner.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = true
    // The model ships with full-white emission, which blooms the ball into a white blob. Tone it down,
    // and keep the shell glassy so the red stars floating inside show through it.
    const mat = (m.material as THREE.MeshStandardMaterial).clone()
    const isStar = /star/i.test(m.name + (m.parent?.name ?? ''))
    mat.envMapIntensity = 1.6
    if (isStar) {
      // the stars sit flat at the centre, facing the camera; a red glow makes them read through the glass
      mat.map = null
      mat.emissiveMap = null
      mat.color.set(0xd01808)
      mat.emissive.set(0xff2a10)
      mat.emissiveIntensity = 0.7
      mat.transparent = false
      mat.depthWrite = true
      mat.side = THREE.DoubleSide
      m.renderOrder = 1
    } else {
      mat.color.multiply(new THREE.Color(0xffb35a)) // a warmer, deeper orange
      mat.emissiveIntensity = 0.12
      mat.transparent = true
      mat.opacity = 0.62
      mat.depthWrite = false
      mat.side = THREE.FrontSide
      m.renderOrder = 2
    }
    m.material = mat
  })
  const g = new THREE.Group()
  // a faint halo behind the ball, not over it, so the stars stay readable
  const halo = glow(0xff9a30, 1.15, 0.22)
  halo.position.z = -0.35
  g.add(inner, halo)
  const light = new THREE.PointLight(0xff9a30, 0.9, 2.5, 1.8)
  g.add(light)
  return g
}

/** A ki crystal: what Instant Transmission locks onto. */
export function buildCrystal() {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0x9ff4ff, emissive: 0x3fc6e6, emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1 })
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat)
  core.scale.set(0.8, 2.1, 0.8)
  g.add(core)
  for (let i = 0; i < 3; i++) {
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), mat)
    shard.scale.set(0.7, 1.8, 0.7)
    shard.userData.orbit = i
    g.add(shard)
  }
  g.add(glow(COL.ki, 2.6, 0.55))
  g.userData.core = core
  return g
}

// ---- Lanterns, signs ----

const stoneMat = () => new THREE.MeshStandardMaterial({ color: 0x8a8e82, roughness: 0.9 })

export function buildLantern() {
  const g = new THREE.Group()
  const s = stoneMat()
  const add = (geo: THREE.BufferGeometry, y: number) => {
    const m = new THREE.Mesh(geo, s)
    m.position.y = y
    m.castShadow = m.receiveShadow = true
    g.add(m)
    return m
  }
  add(new THREE.BoxGeometry(0.75, 0.18, 0.75), 0.09)
  add(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 8), 0.53)
  add(new THREE.BoxGeometry(0.6, 0.12, 0.6), 0.94)
  // the light box, with openings
  const box = new THREE.Group()
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.08), s)
    post.position.set(x, 1.19, z)
    post.castShadow = true
    box.add(post)
  }
  g.add(box)
  const roof = add(new THREE.ConeGeometry(0.52, 0.32, 4), 1.55)
  roof.rotation.y = Math.PI / 4
  add(new THREE.SphereGeometry(0.07, 8, 6), 1.75)
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: COL.goldLight, emissiveIntensity: 0 }),
  )
  flame.scale.set(1, 1.5, 1)
  flame.position.y = 1.18
  g.add(flame)
  const halo = glow(COL.gold, 2.4, 0)
  halo.position.y = 1.2
  g.add(halo)
  const light = new THREE.PointLight(COL.gold, 0, 9, 1.6)
  light.position.y = 1.25
  g.add(light)
  g.userData = { flame, halo, light }
  return g
}

export function buildSign() {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.85 })
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), wood)
  post.position.y = 0.55
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 0.06), new THREE.MeshStandardMaterial({ color: 0x8a6236, roughness: 0.8 }))
  board.position.y = 1.0
  board.rotation.z = 0.04
  for (const m of [post, board]) {
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  // a small gold path mark burned into the board
  const mark = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 16), new THREE.MeshStandardMaterial({ color: COL.gold, emissive: COL.goldDeep, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 }))
  mark.position.set(0, 1.0, 0.04)
  g.add(mark)
  return g
}

// ---- Level furniture from the grid ----

export function buildPlanks(level: Level) {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5e34, roughness: 0.75 })
  const rope = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 1 })
  for (let r = 0; r < level.h; r++)
    for (let c = 0; c < level.w; c++) {
      if (level.grid[r][c] !== '=') continue
      for (let k = 0; k < 3; k++) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 2.6), wood)
        board.position.set(c + 0.17 + k * 0.33, -r - 0.07, 0)
        board.rotation.y = (k - 1) * 0.03
        board.castShadow = board.receiveShadow = true
        group.add(board)
      }
      for (const z of [-1.1, 1.1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.08), rope)
        strap.position.set(c + 0.5, -r - 0.01, z)
        group.add(strap)
      }
    }
  return group
}

export function buildThorns(level: Level) {
  const spots: THREE.Vector3[] = []
  for (let r = 0; r < level.h; r++)
    for (let c = 0; c < level.w; c++)
      if (level.grid[r][c] === 't') for (let i = 0; i < 14; i++) spots.push(new THREE.Vector3(c + Math.random(), -r - 1, -6 + Math.random() * 7.4))
  const geo = new THREE.ConeGeometry(0.07, 0.8, 5)
  geo.translate(0, 0.4, 0)
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a3a22, roughness: 0.6, emissive: 0x2a0606, emissiveIntensity: 0.4 })
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
  const m = new THREE.Matrix4()
  spots.forEach((p, i) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7))
    m.compose(p, q, new THREE.Vector3(1, 0.6 + Math.random() * 0.8, 1))
    mesh.setMatrixAt(i, m)
  })
  mesh.castShadow = true
  return mesh
}

/** One breakable rock per cracked cell: rough stone with glowing gold seams, the hint that it hides something. */
export function buildCracked(col: number, row: number) {
  const geo = new THREE.BoxGeometry(0.98, 0.98, 8.4, 3, 3, 6)
  const p = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const k = Math.sin(p.getX(i) * 13 + p.getY(i) * 7 + p.getZ(i) * 3 + col * 1.7 + row * 2.3) * 0.04
    p.setXYZ(i, p.getX(i) * (1 + k), p.getY(i) * (1 + k), p.getZ(i))
  }
  geo.computeVertexNormals()
  const seams = new THREE.MeshStandardMaterial({ roughness: 0.9, color: 0x4a4c45 })
  seams.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${NOISE_GLSL}`)
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        float n = fbm(vWPos * 2.2);
        float crack = smoothstep(0.018, 0.0, abs(n - 0.5));
        totalEmissiveRadiance += vec3(1.0, 0.62, 0.2) * crack * 0.85;
        diffuseColor.rgb = mix(vec3(0.3, 0.31, 0.29), vec3(0.45, 0.46, 0.42), vnoise(vWPos * 3.0)) * (1.0 - crack * 0.6);
        `,
      )
  }
  const mesh = new THREE.Mesh(geo, seams)
  mesh.position.set(col + 0.5, -row - 0.5, -2.6)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function buildWaterfall(x: number, top: number, bottom: number) {
  const h = bottom - top
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec2 uv = vUv;
        float streak = fbm(vec3(uv.x * 9.0, uv.y * ${h.toFixed(1)} * 0.6 + uTime * 3.2, 0.0));
        float edge = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
        vec3 col = mix(vec3(0.25, 0.55, 0.65), vec3(0.85, 0.97, 1.0), smoothstep(0.45, 0.8, streak));
        float foam = smoothstep(0.12, 0.0, uv.y);
        col = mix(col, vec3(1.0), foam);
        float a = (0.55 + streak * 0.4) * edge + foam * 0.5;
        gl_FragColor = vec4(col * 1.2, a);
      }
    `,
  })
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, h), mat)
  m.position.set(x + 0.5, -top - h / 2, -0.9)
  m.userData.uniforms = mat.uniforms
  return m
}

/** A fog wisp: a soft pale light with a darker core and two ember eyes. */
export function buildWisp() {
  const g = new THREE.Group()
  const body = glow(0xd8d0f0, 1.5, 0.85)
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x1a1426, emissive: 0x5a4a7a, emissiveIntensity: 0.6, roughness: 0.4 }))
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5040 })
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), eyeMat)
    eye.position.set(s * 0.08, 0.04, 0.18)
    core.add(eye)
  }
  g.add(body, core)
  g.userData.core = core
  return g
}

// ---- The shrine and the Path Seal ----

function sealTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#fff'
  ctx.lineCap = 'round'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(128, 128, 112, 0, Math.PI * 2)
  ctx.stroke()
  // Darb's path: a road winding up to a point
  ctx.lineWidth = 16
  ctx.beginPath()
  ctx.moveTo(72, 200)
  ctx.bezierCurveTo(150, 180, 170, 140, 128, 118)
  ctx.bezierCurveTo(88, 98, 110, 70, 146, 62)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(150, 52, 12, 0, Math.PI * 2)
  ctx.fillStyle = '#fff'
  ctx.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function buildSeal() {
  const g = new THREE.Group()
  const tex = sealTexture()
  const gold = new THREE.MeshStandardMaterial({ color: 0xf0b850, metalness: 1, roughness: 0.22, emissive: 0xffd78a, emissiveMap: tex, emissiveIntensity: 2.2 })
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 48), [
    new THREE.MeshStandardMaterial({ color: 0xc8902e, metalness: 1, roughness: 0.3 }),
    gold,
    gold,
  ])
  disc.rotation.x = Math.PI / 2
  g.add(disc)
  g.add(glow(COL.goldLight, 4.5, 0.7))
  const light = new THREE.PointLight(COL.goldLight, 14, 14, 1.4)
  g.add(light)
  g.userData = { disc, light }
  return g
}

/** The shrine: two carved columns with gold capitals and a lintel, standing behind the path. */
export function buildShrine(x0: number, x1: number, floorY: number, height: number) {
  const g = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0xb8b4a4, roughness: 0.82 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0ac52, metalness: 1, roughness: 0.3, envMapIntensity: 1.6 })
  const z = -2.2
  for (const x of [x0, x1]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, height, 20, 1), stone)
    shaft.position.set(x, floorY + height / 2, z)
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), stone)
    base.position.set(x, floorY + 0.25, z)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.5, 0.45, 20), gold)
    cap.position.set(x, floorY + height + 0.2, z)
    for (const m of [shaft, base, cap]) {
      m.castShadow = m.receiveShadow = true
      g.add(m)
    }
    // fluting: thin gold rings up the shaft
    for (const k of [0.2, 0.55, 0.85]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.035, 6, 24), gold)
      ring.rotation.x = Math.PI / 2
      ring.position.set(x, floorY + height * k, z)
      g.add(ring)
    }
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 2.4, 0.7, 1.6), stone)
  lintel.position.set((x0 + x1) / 2, floorY + height + 0.75, z)
  const trim = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 2.5, 0.12, 1.65), gold)
  trim.position.set((x0 + x1) / 2, floorY + height + 0.45, z)
  for (const m of [lintel, trim]) {
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  return g
}

export function buildBanner() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#154734'
  ctx.fillRect(0, 0, 64, 256)
  ctx.fillStyle = '#d9a54c'
  ctx.fillRect(0, 0, 5, 256)
  ctx.fillRect(59, 0, 5, 256)
  ctx.fillRect(0, 0, 64, 8)
  ctx.strokeStyle = '#f3cf7a'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(18, 170)
  ctx.bezierCurveTo(50, 160, 52, 135, 32, 125)
  ctx.bezierCurveTo(14, 115, 22, 92, 40, 86)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(42, 76, 5, 0, Math.PI * 2)
  ctx.fillStyle = '#f3cf7a'
  ctx.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const geo = new THREE.PlaneGeometry(1.1, 4.4, 4, 12)
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.85 }))
  m.castShadow = true
  return m
}

/**
 * Golden, spiked hair: built in the head's own frame (facing +z, up +y, centred on the crown).
 * The longest spikes sweep up and back; a few short ones frame the face.
 */
export function buildSuperHair() {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xffd45e, emissive: 0xffa816, emissiveIntensity: 0.55, roughness: 0.45, metalness: 0.1 })
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), mat)
  cap.scale.set(1.02, 0.85, 1.12)
  cap.position.set(0, -0.02, -0.01)
  g.add(cap)
  // [azimuth (0 = forward, 180 = back), elevation, length], degrees and metres
  const spikes: Array<[number, number, number]> = [
    [0, 72, 0.3], [35, 58, 0.27], [-35, 58, 0.27], [80, 45, 0.26], [-80, 45, 0.26],
    [180, 50, 0.38], [145, 42, 0.35], [-145, 42, 0.35], [115, 32, 0.3], [-115, 32, 0.3],
    [180, 18, 0.32], [160, 8, 0.27], [-160, 8, 0.27],
    [15, 18, 0.17], [-15, 18, 0.17], [45, 12, 0.14], [-45, 12, 0.14],
  ]
  const up = new THREE.Vector3(0, 1, 0)
  for (const [az, el, len] of spikes) {
    const a = THREE.MathUtils.degToRad(az)
    const e = THREE.MathUtils.degToRad(el)
    const out = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
    // sweep: everything bends up, and the back half bends further back
    const d = out.clone().addScaledVector(up, 0.55).add(new THREE.Vector3(0, 0, az > 90 || az < -90 ? -0.35 : -0.1)).normalize()
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.048, len, 6), mat)
    cone.geometry.translate(0, len / 2, 0)
    cone.quaternion.setFromUnitVectors(up, d)
    cone.position.copy(out).multiplyScalar(0.085)
    g.add(cone)
  }
  g.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true
  })
  return g
}

/**
 * The beam: a white-hot core, a cyan shell and a soft haze, each a unit-length tube along +x that is
 * stretched to the beam's length, and a blazing tip where it lands.
 */
export function buildWaveBeam() {
  const g = new THREE.Group()
  const tube = (r: number) => {
    const geo = new THREE.CylinderGeometry(r, r, 1, 28, 1, true)
    geo.rotateZ(Math.PI / 2)
    geo.translate(0.5, 0, 0)
    return geo
  }
  const layer = (r: number, color: THREE.Color, opacity: number) => {
    const m = new THREE.Mesh(
      tube(r),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    )
    g.add(m)
    return m
  }
  const core = layer(0.15, new THREE.Color(1.5, 1.8, 1.9), 1)
  const shell = layer(0.36, new THREE.Color(0.12, 0.75, 1.15), 0.5)
  const haze = layer(0.6, new THREE.Color(0.03, 0.2, 0.38), 0.18)
  const tip = new THREE.Group()
  tip.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.8, 3), fog: false })),
    new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.3, 1.9), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    ),
    glow(COL.ki, 4, 0.7),
  )
  g.add(tip)
  g.userData = { core, shell, haze, tip }
  return g
}

/** The ball of ki gathered between the palms. */
export function buildKiBall() {
  const g = new THREE.Group()
  g.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), fog: false })),
    new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 20, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.4, 3.4), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    ),
    glow(COL.ki, 2.4, 1),
  )
  return g
}

/** A ki blast: a white-hot core in a cyan shell (gold when transformed). */
export function buildBlast(big: boolean, gold = false) {
  const g = new THREE.Group()
  const r = big ? 0.42 : 0.22
  const core = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3) }))
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.5, 20, 14),
    new THREE.MeshBasicMaterial({ color: gold ? new THREE.Color(3, 2, 0.5) : new THREE.Color(0.4, 2.2, 2.8), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  g.add(core, shell, glow(gold ? COL.goldLight : COL.ki, big ? 4 : 2.2, 0.9))
  return g
}
