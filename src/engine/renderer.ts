import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * The final look: a colour grade (the fog drains colour; relighting brings it back), a vignette,
 * and the Instant Transmission focus, where the world goes cool and dim so ki signatures stand out.
 * Runs before tone mapping, on linear colour.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    saturation: { value: 0.8 },
    focus: { value: 0 },
    vignette: { value: 0.35 },
    time: { value: 0 },
    flash: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float saturation, focus, vignette, time, flash;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, saturation);
      // Instant Transmission: drain colour, push toward a cool blue, keep the brightest things (ki) bright.
      float bright = smoothstep(0.9, 2.2, l);
      vec3 cool = vec3(l * 0.55, l * 0.7, l * 0.95);
      c.rgb = mix(c.rgb, mix(cool, c.rgb, bright), focus);
      // A slow ripple at the edges while sensing.
      vec2 d = vUv - 0.5;
      float r = length(d);
      float ring = smoothstep(0.02, 0.0, abs(fract(r * 3.0 - time * 0.6) - 0.5) - 0.46) * focus * 0.15;
      c.rgb += vec3(0.45, 0.85, 1.0) * ring * smoothstep(0.2, 0.7, r);
      c.rgb *= 1.0 - vignette * smoothstep(0.35, 0.85, r) - focus * 0.35 * smoothstep(0.2, 0.8, r);
      c.rgb += flash;
      gl_FragColor = c;
    }
  `,
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer
  readonly composer: EffectComposer
  readonly grade: ShaderPass
  readonly bloom: UnrealBloomPass

  constructor(
    host: HTMLElement,
    readonly scene: THREE.Scene,
    readonly camera: THREE.PerspectiveCamera,
  ) {
    const gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.0
    gl.outputColorSpace = THREE.SRGBColorSpace
    gl.shadowMap.enabled = true
    gl.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(gl.domElement)
    this.gl = gl
    // Soft studio reflections, so gold and metal have something to shine with.
    const pmrem = new THREE.PMREMGenerator(gl)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.35

    this.composer = new EffectComposer(gl)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.55, 0.85)
    this.composer.addPass(this.bloom)
    this.grade = new ShaderPass(GradeShader)
    this.composer.addPass(this.grade)
    this.composer.addPass(new OutputPass())

    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.gl.setSize(w, h)
    this.composer.setSize(w, h)
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  }

  render(time: number) {
    this.grade.uniforms.time.value = time
    this.composer.render()
  }
}
