import * as THREE from 'three'
import type { Cell, Level } from '../level/builder'

// The ground you walk on, built from the level grid: each solid region's outline is traced,
// its corners rounded and its walls roughened, then extruded toward and away from the camera.
// The cut-away front shows caves and sealed rooms as hollows, like a diorama.

export const TERRAIN_BACK = -7
export const TERRAIN_FRONT = 1.6

type P = [number, number]

/** Traces the outlines of all cells matching `kind`, in world coordinates (x right, y up). */
export function traceOutlines(level: Level, kind: (c: Cell) => boolean): P[][] {
  const { w, h, grid } = level
  const solid = (c: number, r: number) => c >= 0 && r >= 0 && c < w && r < h && kind(grid[r][c])
  // Directed boundary edges, with solid on the left when walking them in world space (y up).
  // Grid corners are (X, R): world point (X, -R).
  const edges = new Map<string, Array<[number, number]>>()
  const add = (x0: number, r0: number, x1: number, r1: number) => {
    const k = `${x0},${r0}`
    if (!edges.has(k)) edges.set(k, [])
    edges.get(k)!.push([x1, r1])
  }
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      if (!solid(c, r)) continue
      if (!solid(c, r + 1)) add(c, r + 1, c + 1, r + 1) // bottom, left to right
      if (!solid(c + 1, r)) add(c + 1, r + 1, c + 1, r) // right, going up
      if (!solid(c, r - 1)) add(c + 1, r, c, r) // top, right to left
      if (!solid(c - 1, r)) add(c, r, c, r + 1) // left, going down
    }

  const loops: P[][] = []
  for (;;) {
    const startKey = [...edges.keys()].find((k) => edges.get(k)!.length > 0)
    if (!startKey) break
    const [sx, sr] = startKey.split(',').map(Number)
    const loop: Array<[number, number]> = [[sx, sr]]
    let [cx, cr] = [sx, sr]
    let dir: [number, number] | null = null
    for (let guard = 0; guard < 100000; guard++) {
      const outs = edges.get(`${cx},${cr}`)!
      // Where two edges leave one corner (diagonally touching cells), take the right-hand turn,
      // which keeps the two regions as separate outlines.
      let pick = 0
      if (outs.length > 1 && dir) {
        const score = (o: [number, number]) => {
          const d = [o[0] - cx, o[1] - cr]
          return dir![0] * d[1] - dir![1] * d[0] // turn direction in grid space
        }
        pick = outs.map(score).indexOf(Math.max(...outs.map(score)))
      }
      const [nx, nr] = outs.splice(pick, 1)[0]
      dir = [nx - cx, nr - cr]
      ;[cx, cr] = [nx, nr]
      if (cx === sx && cr === sr) break
      loop.push([cx, cr])
    }
    loops.push(simplify(loop.map(([x, r]) => [x, -r] as P)))
  }
  return loops
}

/** Drops points in the middle of straight runs. */
function simplify(pts: P[]): P[] {
  const out: P[] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n]
    const b = pts[i]
    const c = pts[(i + 1) % n]
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cross) > 1e-9) out.push(b)
  }
  return out
}

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Rounds each corner a little and roughens walls and ceilings, but keeps walking surfaces flat,
 * so what you see lines up with where you stand.
 */
export function naturalise(pts: P[], radius = 0.28): P[] {
  const out: P[] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n]
    const b = pts[i]
    const c = pts[(i + 1) % n]
    const inDir = norm([b[0] - a[0], b[1] - a[1]])
    const outDir = norm([c[0] - b[0], c[1] - b[1]])
    const r = Math.min(radius, dist(a, b) / 2, dist(b, c) / 2)
    const p0: P = [b[0] - inDir[0] * r, b[1] - inDir[1] * r]
    const p2: P = [b[0] + outDir[0] * r, b[1] + outDir[1] * r]
    out.push(p0)
    for (const t of [0.33, 0.66]) {
      // quadratic Bézier through the corner
      const u = 1 - t
      out.push([u * u * p0[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * b[1] + t * t * p2[1]])
    }
    out.push(p2)
    // Subdivide the following straight run and roughen it unless it is a floor.
    const len = dist(p2, [c[0] - outDir[0] * Math.min(radius, dist(b, c) / 2), c[1] - outDir[1] * Math.min(radius, dist(b, c) / 2)])
    const steps = Math.floor(len / 0.5)
    const isFloor = outDir[0] < -0.5 // top surfaces run right-to-left (solid on the left, below)
    for (let s = 1; s < steps; s++) {
      const t = s / steps
      const q: P = [p2[0] + outDir[0] * len * t, p2[1] + outDir[1] * len * t]
      if (!isFloor) {
        const amp = Math.abs(outDir[1]) > 0.5 ? 0.12 : 0.06
        const k = (hash(q[0], q[1]) - 0.5) * 2 * amp
        // push outward-ish (right-hand normal of the direction is the empty side)
        q[0] += outDir[1] * k
        q[1] += -outDir[0] * k
      }
      out.push(q)
    }
  }
  return out
}

const norm = (v: [number, number]): [number, number] => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Groups outer outlines with the holes inside them and extrudes them. */
export function extrude(loops: P[][]): THREE.BufferGeometry {
  const outers: Array<{ shape: THREE.Shape; pts: P[] }> = []
  const holes: P[][] = []
  for (const l of loops) {
    const v = l.map(([x, y]) => new THREE.Vector2(x, y))
    if (THREE.ShapeUtils.isClockWise(v)) holes.push(l)
    else outers.push({ shape: new THREE.Shape(v), pts: l })
  }
  for (const h of holes) {
    const owner = outers.find((o) => pointInPoly(h[0], o.pts))
    owner?.shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
  }
  const geo = new THREE.ExtrudeGeometry(
    outers.map((o) => o.shape),
    {
      depth: TERRAIN_FRONT - TERRAIN_BACK,
      bevelEnabled: true,
      bevelThickness: 0.35,
      bevelSize: 0.22,
      bevelOffset: -0.22, // keeps the outline where the physics has it
      bevelSegments: 3,
      curveSegments: 1,
    },
  )
  geo.translate(0, 0, TERRAIN_BACK)
  geo.computeVertexNormals()
  return geo
}

function pointInPoly(p: P, poly: P[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// ---- Materials ----

export const NOISE_GLSL = /* glsl */ `
  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`

/**
 * Earth or stone, coloured in the shader from world position and facing:
 * grass or moss where it faces up, layered earth or blocky rock elsewhere.
 */
export function groundMaterial(kind: 'earth' | 'stone' | 'backrock'): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKind = { value: kind === 'earth' ? 0 : kind === 'stone' ? 1 : 2 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNormal = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;\nuniform int uKind;\n${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 p = vWPos;
        float n = fbm(p * 1.3);
        float fine = vnoise(p * 7.0);
        float up = smoothstep(0.45, 0.8, vWNormal.y);
        vec3 col;
        if (uKind == 0) {
          // earth: dark layered soil with fine grit, small stones and thin roots
          float strata = sin(p.y * 4.3 + n * 3.0) * 0.5 + 0.5;
          vec3 soil = mix(vec3(0.105, 0.075, 0.05), vec3(0.19, 0.14, 0.095), strata * 0.45 + fine * 0.55);
          soil *= mix(0.6, 1.0, smoothstep(-34.0, -18.0, p.y));
          float pebble = smoothstep(0.83, 0.86, vnoise(p * 6.5));
          soil = mix(soil, vec3(0.3, 0.29, 0.26), pebble * 0.55);
          float root = smoothstep(0.04, 0.0, abs(vnoise(vec3(p.x * 1.5, p.y * 6.0, p.z)) - 0.5)) * smoothstep(0.55, 0.7, vnoise(p * 0.8));
          soil = mix(soil, vec3(0.24, 0.17, 0.1), root * 0.6);
          // the cut-away face toward the camera sits in its own shade
          soil *= mix(1.0, 0.72, smoothstep(0.6, 0.95, vWNormal.z));
          vec3 grass = mix(vec3(0.16, 0.34, 0.12), vec3(0.32, 0.52, 0.18), n) * (0.85 + fine * 0.3);
          col = mix(soil, grass, up);
        } else if (uKind == 1) {
          // stone: blocky masonry-like rock, mossy on top
          vec2 b = vec2(p.x + floor(p.y * 1.25) * 0.5, p.y * 1.25);
          vec2 g = abs(fract(b) - 0.5);
          float seam = smoothstep(0.47, 0.5, max(g.x * 0.9, g.y));
          vec3 rock = mix(vec3(0.17, 0.18, 0.165), vec3(0.32, 0.33, 0.3), n * 0.7 + fine * 0.3);
          rock *= mix(1.0, 0.7, smoothstep(0.6, 0.95, vWNormal.z));
          rock *= 1.0 - seam * 0.45;
          vec3 moss = mix(vec3(0.12, 0.22, 0.1), vec3(0.24, 0.36, 0.16), n);
          // moss on top, and in thin streaks that run down the rock from it
          float streak = smoothstep(0.66, 0.82, fbm(vec3(p.x * 3.0, p.y * 0.7, p.z * 3.0))) * smoothstep(0.55, 0.75, fine);
          float mossy = clamp(up + streak * 0.55 * (1.0 - up), 0.0, 1.0);
          col = mix(rock, moss, mossy);
        } else {
          // back rock of caves: dark, damp, a hint of green
          col = mix(vec3(0.06, 0.07, 0.065), vec3(0.14, 0.16, 0.14), n * 0.8 + fine * 0.2);
        }
        diffuseColor.rgb = col;
        `,
      )
  }
  return mat
}

/** The terrain meshes for the whole level: earth, stone, and the back walls of caves. */
export function buildTerrain(level: Level): THREE.Group {
  const group = new THREE.Group()
  const make = (kind: 'earth' | 'stone', match: (c: Cell) => boolean) => {
    const loops = traceOutlines(level, match).map((l) => naturalise(l))
    const mesh = new THREE.Mesh(extrude(loops), groundMaterial(kind))
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  make('earth', (c) => c === '#')
  make('stone', (c) => c === 'S')

  const back = groundMaterial('backrock')
  for (const r of level.backwalls) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h), back)
    m.position.set(r.x + r.w / 2, -(r.y + r.h / 2), TERRAIN_BACK + 0.4)
    m.receiveShadow = true
    group.add(m)
  }
  return group
}
