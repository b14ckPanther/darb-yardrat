import * as THREE from 'three'

// Sky, fog and light. One number drives all of it: `light`, 0 at fog-bound dusk, 1 once the
// region is relit at sunrise.

const DUSK = {
  zenith: new THREE.Color(0x1d1640),
  horizon: new THREE.Color(0xc4687a),
  glow: new THREE.Color(0xffa070),
  fog: new THREE.Color(0x5a4466),
  fogDensity: 0.03,
  hemiSky: new THREE.Color(0x8577b8),
  hemiGround: new THREE.Color(0x2a2620),
  hemi: 1.15,
  sun: new THREE.Color(0xff9f74),
  sunIntensity: 2.1,
  sunDir: new THREE.Vector3(-0.55, 0.38, 0.75).normalize(),
}

const DAWN = {
  zenith: new THREE.Color(0x2f6fb4),
  horizon: new THREE.Color(0xe8c896),
  glow: new THREE.Color(0xffd890),
  fog: new THREE.Color(0x9fbcd6),
  fogDensity: 0.0035,
  hemiSky: new THREE.Color(0xcfe2ff),
  hemiGround: new THREE.Color(0x4d5a36),
  hemi: 1.25,
  sun: new THREE.Color(0xffe2b0),
  sunIntensity: 3.0,
  sunDir: new THREE.Vector3(0.45, 0.55, 0.7).normalize(),
}

export class Atmosphere {
  readonly sun: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight
  readonly fog: THREE.FogExp2
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private sunDir = new THREE.Vector3()

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(DUSK.fog.getHex(), DUSK.fogDensity)
    scene.fog = this.fog

    this.hemi = new THREE.HemisphereLight(DUSK.hemiSky, DUSK.hemiGround, DUSK.hemi)
    scene.add(this.hemi)

    this.sun = new THREE.DirectionalLight(DUSK.sun, DUSK.sunIntensity)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const s = this.sun.shadow.camera
    s.left = -22
    s.right = 22
    s.top = 14
    s.bottom = -14
    s.near = 1
    s.far = 80
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.03
    scene.add(this.sun, this.sun.target)

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          zenith: { value: DUSK.zenith.clone() },
          horizon: { value: DUSK.horizon.clone() },
          glow: { value: DUSK.glow.clone() },
          sunDir: { value: DUSK.sunDir.clone() },
          stars: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 zenith, horizon, glow, sunDir;
          uniform float stars;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 c = mix(horizon, zenith, pow(smoothstep(-0.05, 0.75, h), 0.7));
            // the sun's glow along the horizon
            vec3 sd = normalize(vec3(sunDir.x, max(sunDir.y * 0.25, 0.02), -abs(sunDir.z)));
            float g = max(dot(vDir, sd), 0.0);
            c += glow * (pow(g, 8.0) * 0.6 + pow(g, 90.0) * 1.6) * smoothstep(-0.1, 0.25, h + 0.1);
            // stars, high up, fading with the dawn
            vec3 q = floor(vDir * 420.0);
            float s = step(0.9975, hash(q)) * smoothstep(0.15, 0.6, h) * stars;
            c += vec3(s) * 1.4;
            gl_FragColor = vec4(c, 1.0);
          }
        `,
      }),
    )
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    scene.add(this.sky)
    this.set(0)
  }

  /** Sets every part of the sky and light for a given amount of relighting (0 dusk → 1 sunrise). */
  set(light: number) {
    const t = THREE.MathUtils.smoothstep(light, 0, 1)
    const u = this.sky.material.uniforms
    u.zenith.value.copy(DUSK.zenith).lerp(DAWN.zenith, t)
    u.horizon.value.copy(DUSK.horizon).lerp(DAWN.horizon, t)
    u.glow.value.copy(DUSK.glow).lerp(DAWN.glow, t)
    this.sunDir.copy(DUSK.sunDir).lerp(DAWN.sunDir, t).normalize()
    u.sunDir.value.copy(this.sunDir)
    u.stars.value = 1 - t
    this.fog.color.copy(DUSK.fog).lerp(DAWN.fog, t)
    this.fog.density = THREE.MathUtils.lerp(DUSK.fogDensity, DAWN.fogDensity, t)
    this.hemi.color.copy(DUSK.hemiSky).lerp(DAWN.hemiSky, t)
    this.hemi.groundColor.copy(DUSK.hemiGround).lerp(DAWN.hemiGround, t)
    this.hemi.intensity = THREE.MathUtils.lerp(DUSK.hemi, DAWN.hemi, t)
    this.sun.color.copy(DUSK.sun).lerp(DAWN.sun, t)
    this.sun.intensity = THREE.MathUtils.lerp(DUSK.sunIntensity, DAWN.sunIntensity, t)
  }

  /** Keeps the sky centred on the camera and the sun's shadow box around the hero. */
  follow(camera: THREE.Camera, focus: THREE.Vector3) {
    this.sky.position.copy(camera.position)
    this.sun.target.position.copy(focus)
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 40)
  }
}
