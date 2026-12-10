import * as THREE from 'three'

// One pool of glowing points for every effect: fireflies, dust, debris, ki trails, aura flames,
// sparkles and the Instant Transmission flash. Updated on the CPU, drawn in one call.

export type Burst = {
  x: number
  y: number
  z?: number
  count: number
  color: number | number[]
  speed?: [number, number]
  dir?: [number, number, number] // bias direction
  spread?: number // 0..1, how much the direction is randomised
  life?: [number, number]
  size?: [number, number]
  gravity?: number
  drag?: number
  additive?: boolean
  box?: [number, number, number] // spawn volume
}

type P = { alive: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; size: number; r: number; g: number; b: number; gravity: number; drag: number }

export class Particles {
  readonly points: THREE.Points
  private ps: P[]
  private pos: Float32Array
  private col: Float32Array
  private size: Float32Array
  private alpha: Float32Array
  private next = 0
  private c = new THREE.Color()

  constructor(max = 4000) {
    this.ps = Array.from({ length: max }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, age: 0, size: 1, r: 1, g: 1, b: 1, gravity: 0, drag: 0 }))
    this.pos = new Float32Array(max * 3)
    this.col = new Float32Array(max * 3)
    this.size = new Float32Array(max)
    this.alpha = new Float32Array(max)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { scale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; attribute vec3 color;
        uniform float scale;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          a *= a;
          gl_FragColor = vec4(vColor * (1.0 + a * 2.0), a * vAlpha);
        }
      `,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
  }

  setScale(px: number) {
    ;(this.points.material as THREE.ShaderMaterial).uniforms.scale.value = px
  }

  burst(o: Burst) {
    const colors = Array.isArray(o.color) ? o.color : [o.color]
    const [s0, s1] = o.speed ?? [1, 4]
    const [l0, l1] = o.life ?? [0.4, 0.9]
    const [z0, z1] = o.size ?? [0.08, 0.18]
    const spread = o.spread ?? 1
    for (let i = 0; i < o.count; i++) {
      const p = this.ps[this.next]
      this.next = (this.next + 1) % this.ps.length
      const box = o.box ?? [0, 0, 0]
      p.x = o.x + (Math.random() - 0.5) * box[0]
      p.y = o.y + (Math.random() - 0.5) * box[1]
      p.z = (o.z ?? 0.4) + (Math.random() - 0.5) * box[2]
      // random direction on a sphere, biased toward `dir`
      const u = Math.random() * 2 - 1
      const th = Math.random() * Math.PI * 2
      const rx = Math.sqrt(1 - u * u) * Math.cos(th)
      const ry = Math.sqrt(1 - u * u) * Math.sin(th)
      const rz = u
      const d = o.dir ?? [0, 0, 0]
      const sp = s0 + Math.random() * (s1 - s0)
      p.vx = (d[0] * (1 - spread) + rx * spread) * sp
      p.vy = (d[1] * (1 - spread) + ry * spread) * sp
      p.vz = (d[2] * (1 - spread) + rz * spread * 0.5) * sp
      p.life = l0 + Math.random() * (l1 - l0)
      p.age = 0
      p.size = z0 + Math.random() * (z1 - z0)
      this.c.setHex(colors[Math.floor(Math.random() * colors.length)])
      p.r = this.c.r
      p.g = this.c.g
      p.b = this.c.b
      p.gravity = o.gravity ?? 0
      p.drag = o.drag ?? 1.5
      p.alive = true
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i]
      if (!p.alive) {
        this.alpha[i] = 0
        this.size[i] = 0
        continue
      }
      p.age += dt
      if (p.age >= p.life) {
        p.alive = false
        this.alpha[i] = 0
        continue
      }
      const k = Math.max(0, 1 - p.drag * dt)
      p.vx *= k
      p.vy = p.vy * k - p.gravity * dt
      p.vz *= k
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      const t = p.age / p.life
      this.pos[i * 3] = p.x
      this.pos[i * 3 + 1] = p.y
      this.pos[i * 3 + 2] = p.z
      this.col[i * 3] = p.r
      this.col[i * 3 + 1] = p.g
      this.col[i * 3 + 2] = p.b
      this.size[i] = p.size * (1 - t * 0.6)
      this.alpha[i] = Math.min(1, t * 8) * (1 - t)
    }
    const g = this.points.geometry
    for (const k of ['position', 'color', 'size', 'alpha']) (g.attributes[k] as THREE.BufferAttribute).needsUpdate = true
  }
}
