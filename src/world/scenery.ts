import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Level } from '../level/builder'
import { groundMaterial, NOISE_GLSL, TERRAIN_BACK, TERRAIN_FRONT } from './terrain'

// Everything around the play area: a hillside rising behind it, trees and rocks from Nour's World,
// grass that moves in the wind, and the mountain range far off in the fog.

const rand = (seed: number) => {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The walkable surface height of each column: the top of its highest solid cell. */
export function surfaceProfile(level: Level): number[] {
  const out: number[] = []
  for (let x = 0; x < level.w; x++) {
    let y = -level.h
    for (let r = 0; r < level.h; r++) {
      const c = level.grid[r][x]
      if (c === '#' || c === 'S') {
        y = -r
        break
      }
    }
    out.push(y)
  }
  // The world's edge walls rise to the top of the map; they are not ground, so they borrow
  // their neighbours' height instead of dragging the hillside up into a ramp.
  const raw = out.slice()
  const ground = (i: number) => i >= 0 && i < raw.length && raw[i] <= -3
  for (let i = 0; i < out.length; i++) {
    if (ground(i)) continue
    for (let j = 1; j < raw.length; j++) {
      if (ground(i + j)) {
        out[i] = raw[i + j]
        break
      }
      if (ground(i - j)) {
        out[i] = raw[i - j]
        break
      }
    }
  }
  return out
}

/** Returns a model's first mesh by name, or the named node itself. */
const node = (g: GLTF, name: string) => g.scene.getObjectByName(name)!

/**
 * Normalises a model to a target height, sitting on y = 0 and centred on x/z. The node keeps its own
 * rotation and scale (some models are stored lying down and stood up by their transform).
 */
function fitted(obj: THREE.Object3D, height: number) {
  const o = obj.clone(true)
  o.position.set(0, 0, 0)
  const inner = new THREE.Group()
  inner.add(o)
  inner.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(inner)
  const size = box.getSize(new THREE.Vector3())
  const k = height / Math.max(size.y, 1e-6)
  inner.scale.setScalar(k)
  inner.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k)
  const wrap = new THREE.Group()
  wrap.add(inner)
  wrap.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true
      m.receiveShadow = true
    }
  })
  return wrap
}

export type SceneryAssets = { trees: GLTF; rocks: GLTF; plants: GLTF; mountains: GLTF }

export function buildScenery(level: Level, a: SceneryAssets) {
  const group = new THREE.Group()
  const prof = surfaceProfile(level)
  const r = rand(91)
  const heightAt = (x: number) => {
    const i = THREE.MathUtils.clamp(Math.floor(x), 0, prof.length - 1)
    return prof[i]
  }
  const smooth = (x: number, span = 6) => {
    let s = 0
    let n = 0
    for (let i = -span; i <= span; i++) {
      s += heightAt(x + i)
      n++
    }
    return s / n
  }

  // ---- The hillside behind the play area ----
  {
    const segX = 260
    const segZ = 36
    const x0 = -30
    const x1 = level.w + 30
    const z0 = TERRAIN_BACK - 0.5
    const z1 = -90
    const geo = new THREE.PlaneGeometry(x1 - x0, z0 - z1, segX, segZ)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (x0 + x1) / 2
      const zl = pos.getZ(i) // -half..half
      const z = THREE.MathUtils.mapLinear(zl, (z0 - z1) / 2, -(z0 - z1) / 2, z0, z1)
      const back = (z0 - z) / (z0 - z1) // 0 at the play area, 1 far back
      const base = smooth(x, 8) - 1.2
      const hills = Math.sin(x * 0.045) * 4 + Math.sin(x * 0.11 + 2) * 2 + Math.sin(x * 0.023 + z * 0.05) * 6
      const y = base + back * (10 + hills * back) + Math.sin(x * 0.7 + z * 0.4) * 0.25
      pos.setXYZ(i, x, y, z)
    }
    geo.computeVertexNormals()
    const hill = new THREE.Mesh(geo, groundMaterial('earth'))
    hill.receiveShadow = true
    group.add(hill)
    ;(group.userData as { hillHeight?: (x: number, z: number) => number }).hillHeight = (x, z) => {
      const back = (z0 - z) / (z0 - z1)
      const hills = Math.sin(x * 0.045) * 4 + Math.sin(x * 0.11 + 2) * 2 + Math.sin(x * 0.023 + z * 0.05) * 6
      return smooth(x, 8) - 1.2 + back * (10 + hills * back)
    }
  }
  const hillHeight = (group.userData as { hillHeight: (x: number, z: number) => number }).hillHeight

  // ---- Trees: on the hillside, thinning into the fog, and a few right behind the path ----
  const treeKinds: Array<[string, number, number]> = [
    ['olive-near', 4.5, 6.5],
    ['cypress-near', 8, 11],
    ['pine-near', 9, 13],
  ]
  const protos = treeKinds.map(([name, lo, hi]) => ({ obj: fitted(node(a.trees, name), 1), lo, hi }))
  const place = (x: number, y: number, z: number) => {
    const p = protos[Math.floor(r() * protos.length)]
    const t = p.obj.clone(true)
    t.scale.setScalar(p.lo + r() * (p.hi - p.lo))
    t.position.set(x, y - 0.15, z)
    t.rotation.y = r() * Math.PI * 2
    group.add(t)
  }
  for (let x = -20; x < level.w + 20; x += 2.2 + r() * 2.5) {
    const z = -12 - r() * 55
    place(x, hillHeight(x, z), z)
  }
  // Behind the path, on the terrain itself, where there is open sky above.
  for (let x = 3; x < level.w - 3; x += 5 + r() * 7) {
    const col = Math.floor(x)
    const top = prof[col]
    const flat = [-2, -1, 0, 1, 2].every((d) => prof[col + d] === top)
    const openAbove = top > -level.h + 1 && level.grid.slice(0, Math.max(0, -top)).every((row) => row[col] === '.')
    if (flat && openAbove) place(x, top, TERRAIN_BACK + 1.2 + r() * 1.5)
  }

  // ---- Rocks and bushes ----
  const rocks = Array.from({ length: 8 }, (_, i) => fitted(node(a.rocks, `rock${i}`), 1))
  const bush = fitted(node(a.plants, 'bush'), 1)
  for (let x = 1; x < level.w - 1; x += 1.5 + r() * 4) {
    const top = prof[Math.floor(x)]
    if (top <= -level.h + 1) continue
    if (r() < 0.55) {
      const rock = rocks[Math.floor(r() * rocks.length)].clone(true)
      rock.scale.setScalar(0.4 + r() * 1.2)
      rock.position.set(x, top - 0.1, TERRAIN_BACK + 0.6 + r() * 2.5)
      rock.rotation.y = r() * 6
      group.add(rock)
    } else {
      const b = bush.clone(true)
      b.scale.setScalar(0.7 + r() * 0.9)
      b.position.set(x, top - 0.05, TERRAIN_BACK + 0.8 + r() * 3)
      b.rotation.y = r() * 6
      group.add(b)
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = -20 + r() * (level.w + 40)
    const z = -9 - r() * 40
    const rock = rocks[Math.floor(r() * rocks.length)].clone(true)
    rock.scale.setScalar(0.8 + r() * 2.5)
    rock.position.set(x, hillHeight(x, z) - 0.3, z)
    rock.rotation.y = r() * 6
    group.add(rock)
  }

  // ---- The mountain range, far off. Fog hides it at dusk; the relight reveals it. ----
  // It is the ring of peaks that surrounds Nour's island, so it is centred on the level and seen
  // on the horizon behind it, the way the island sees it.
  {
    const range = fitted(node(a.mountains, 'range'), 1)
    const box = new THREE.Box3().setFromObject(range)
    const size = box.getSize(new THREE.Vector3())
    const k = 1000 / Math.max(size.x, size.z)
    range.scale.setScalar(k)
    range.position.set(level.w / 2, -48, 0)
    range.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) {
        m.castShadow = false
        m.receiveShadow = false
      }
    })
    group.add(range)
  }

  group.add(buildGrass(level, prof))
  return group
}

/** Thousands of grass blades on every grassy top, swaying in a shared wind. */
function buildGrass(level: Level, prof: number[]) {
  const r = rand(17)
  const spots: Array<[number, number, number]> = []
  for (let row = 0; row < level.h; row++)
    for (let col = 0; col < level.w; col++) {
      if (level.grid[row][col] !== '#') continue
      const above = row > 0 ? level.grid[row - 1][col] : '.'
      if (above === '#' || above === 'S' || above === 'C') continue
      const n = 46
      for (let i = 0; i < n; i++) {
        // denser toward the front edge, where the silhouette shows
        const zt = Math.pow(r(), 0.6)
        spots.push([col + r(), -row, THREE.MathUtils.lerp(TERRAIN_BACK + 0.4, TERRAIN_FRONT - 0.15, zt)])
      }
    }
  void prof
  const blade = new THREE.PlaneGeometry(0.07, 1, 1, 4)
  blade.translate(0, 0.5, 0)
  // taper the blade to a point
  const bp = blade.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) * (1 - bp.getY(i)))
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 })
  const uniforms = { uTime: { value: 0 } }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\n${NOISE_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vec3 root = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float gust = fbm(vec3(root.x * 0.15 - uTime * 0.6, root.z * 0.2, uTime * 0.1));
        float bend = (sin(uTime * 2.2 + root.x * 0.9 + root.z * 0.6) * 0.12 + gust * 0.35) * position.y * position.y;
        transformed.x += bend;
        transformed.z += bend * 0.3;
        `,
      )
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(0.45, 1.15, position.y);')
  }
  const mesh = new THREE.InstancedMesh(blade, mat, spots.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const c = new THREE.Color()
  spots.forEach(([x, y, z], i) => {
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, r() * Math.PI, (r() - 0.5) * 0.3))
    const h = 0.25 + r() * 0.5
    s.set(1 + r(), h, 1)
    m.compose(new THREE.Vector3(x, y - 0.02, z), q, s)
    mesh.setMatrixAt(i, m)
    c.setHSL(0.24 + r() * 0.07, 0.45 + r() * 0.2, 0.22 + r() * 0.14)
    mesh.setColorAt(i, c)
  })
  mesh.receiveShadow = true
  mesh.userData.uniforms = uniforms
  mesh.name = 'grass'
  return mesh
}
