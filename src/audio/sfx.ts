// Every sound is synthesised with the Web Audio API: square and triangle waves and noise,
// the same raw ingredients early-2000s handheld and arcade sound was made from. No audio files.

let ctx: AudioContext | null = null
let master: GainNode | null = null

function audio() {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.32
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return { ctx, out: master! }
}

type Tone = { type?: OscillatorType; from: number; to?: number; dur: number; vol?: number; delay?: number }

function tone({ type = 'square', from, to = from, dur, vol = 0.5, delay = 0 }: Tone) {
  const { ctx, out } = audio()
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.02)
}

function noise(dur: number, vol = 0.4, cutoff = 1800, delay = 0) {
  const { ctx, out } = audio()
  const t = ctx.currentTime + delay
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  const f = ctx.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.setValueAtTime(cutoff, t)
  f.frequency.exponentialRampToValueAtTime(120, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  src.connect(f).connect(g).connect(out)
  src.start(t)
}

// ---- Recorded clips ----

const clips = new Map<string, AudioBuffer>()

/** Fetches and decodes the recorded clips once; synthesised sounds stand in until they arrive. */
export async function loadClips(base: string) {
  const { ctx } = audio()
  await Promise.all(
    ['kame-charge', 'kame-blast', 'instant-transmission', 'ki-blast', 'jump', 'land', 'ssj-aura'].map(async (name) => {
      const res = await fetch(`${base}audio/${name}.m4a`)
      if (res.ok) clips.set(name, await ctx.decodeAudioData(await res.arrayBuffer()))
    }),
  )
}

/** Plays a clip, optionally looping a section of it once it gets there. Returns a fade-out-and-stop. */
function playClip(name: string, vol: number, loop?: [number, number]) {
  const buf = clips.get(name)
  if (!buf) return null
  const { ctx, out } = audio()
  const src = ctx.createBufferSource()
  src.buffer = buf
  if (loop) {
    src.loop = true
    src.loopStart = loop[0]
    src.loopEnd = loop[1]
  }
  const g = ctx.createGain()
  g.gain.value = vol
  src.connect(g).connect(out)
  src.start()
  return (fade = 0.08) => {
    const t = ctx.currentTime
    g.gain.cancelScheduledValues(t)
    g.gain.setValueAtTime(g.gain.value, t)
    g.gain.linearRampToValueAtTime(0, t + fade)
    src.stop(t + fade + 0.02)
  }
}

/** The recorded charge runs this long before it would end; past it, its peak loops (seconds). */
export const KAME_CHARGE_TIME = 6.28
/** The recorded blast's length (seconds). */
export const KAME_BLAST_TIME = 4.76

let lastJump: ((fade?: number) => void) | null = null

export const sfx = {
  /** The Super Saiyan aura: loops for as long as it's on. Returns a fade-out-and-stop. */
  ssjAura: (): ((fade?: number) => void) => playClip('ssj-aura', 1.3, [0, 19.3]) ?? (() => {}),
  /** The kamehameha chant, from the first syllable; held past its end, its last stretch loops. */
  kameCharge: (): ((fade?: number) => void) => playClip('kame-charge', 2.4, [3.4, 6.0]) ?? sfx.waveCharge(),
  /** The kamehameha blast, from the moment it fires. Returns a fade-out for a beam cut short. */
  kameBlast: (power: number): ((fade?: number) => void) => {
    const stop = playClip('kame-blast', 2.4)
    if (stop) return stop
    sfx.waveFire(power)
    return () => {}
  },
  jump: () => {
    // one whoosh at a time: a new jump cuts the last one short instead of stacking on it
    lastJump?.(0.06)
    lastJump = playClip('jump', 1.6)
    if (!lastJump) tone({ from: 220, to: 520, dur: 0.12, vol: 0.18 })
  },
  wallJump: () => sfx.jump(),
  /** Normal landings get a soft footstep; only a long fall gets the recorded impact. */
  land: (hard = false) => {
    if (!hard || !playClip('land', 2)) noise(0.06, 0.12, 900)
  },
  coin: () => {
    tone({ from: 988, dur: 0.06, vol: 0.16 })
    tone({ from: 1319, dur: 0.14, vol: 0.16, delay: 0.06 })
  },
  gem: () => [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.14, vol: 0.3, delay: i * 0.05 })),
  blast: () => {
    if (playClip('ki-blast', 1.5)) return
    tone({ type: 'sawtooth', from: 900, to: 140, dur: 0.22, vol: 0.14 })
    noise(0.12, 0.15, 3000)
  },
  bigBlast: () => {
    if (playClip('ki-blast', 2.6)) {
      tone({ type: 'sine', from: 90, to: 40, dur: 0.5, vol: 0.4 }) // a deeper body under the bigger shot
      return
    }
    tone({ type: 'sawtooth', from: 700, to: 60, dur: 0.5, vol: 0.2 })
    noise(0.35, 0.25, 2400)
  },
  chargeTick: (level: number) => tone({ type: 'triangle', from: 300 + level * 6, dur: 0.05, vol: 0.08 }),
  charged: () => [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, dur: 0.08, vol: 0.12, delay: i * 0.04 })),
  breakStone: () => {
    noise(0.35, 0.4, 1400)
    tone({ type: 'triangle', from: 140, to: 50, dur: 0.3, vol: 0.3 })
  },
  hurt: () => {
    tone({ from: 400, to: 90, dur: 0.25, vol: 0.2 })
    noise(0.1, 0.15, 2000)
  },
  wispPop: () => tone({ type: 'triangle', from: 1200, to: 300, dur: 0.18, vol: 0.18 }),
  lantern: () => [392, 523, 659].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.3, vol: 0.2, delay: i * 0.09 })),
  secret: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.22, vol: 0.22, delay: i * 0.08 })),
  /** The scouter's proximity beep; higher and brighter the closer you are to a hidden place. */
  scouterPing: (closeness: number) => tone({ from: 1400 + closeness * 900, dur: 0.05, vol: 0.06 + closeness * 0.06 }),
  /** Instant Transmission: a rising shimmer while sensing, then the vanish and the arrival. */
  sense: () => [880, 1320, 1760].forEach((f, i) => tone({ type: 'sine', from: f, to: f * 1.02, dur: 0.5, vol: 0.06, delay: i * 0.06 })),
  vanish: () => {
    // the recorded Instant Transmission sound; its hit lands on the vanish and its tail on the arrival
    if (playClip('instant-transmission', 2.2)) return
    tone({ type: 'sine', from: 400, to: 3200, dur: 0.14, vol: 0.22 })
    noise(0.08, 0.12, 6000)
  },
  arrive: () => {
    if (clips.has('instant-transmission')) return // the recording already covers it
    tone({ type: 'sine', from: 2600, to: 500, dur: 0.18, vol: 0.2 })
    tone({ type: 'triangle', from: 130, to: 70, dur: 0.25, vol: 0.3 })
  },
  /**
   * The beam gathering: a growl that climbs in pitch and opens up, pulsing faster the longer it's held.
   * Returns a function that stops it.
   */
  waveCharge: () => {
    const { ctx, out } = audio()
    const t = ctx.currentTime
    const RISE = 2.2
    const growl = ctx.createOscillator()
    growl.type = 'sawtooth'
    growl.frequency.setValueAtTime(65, t)
    growl.frequency.exponentialRampToValueAtTime(240, t + RISE)
    const sing = ctx.createOscillator()
    sing.type = 'sine'
    sing.frequency.setValueAtTime(220, t)
    sing.frequency.exponentialRampToValueAtTime(1180, t + RISE)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 7
    filter.frequency.setValueAtTime(260, t)
    filter.frequency.exponentialRampToValueAtTime(3400, t + RISE)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.35)
    // the pulse
    const lfo = ctx.createOscillator()
    lfo.frequency.setValueAtTime(5, t)
    lfo.frequency.linearRampToValueAtTime(24, t + RISE)
    const depth = ctx.createGain()
    depth.gain.value = 0.12
    lfo.connect(depth).connect(gain.gain)
    growl.connect(filter)
    sing.connect(filter)
    filter.connect(gain).connect(out)
    const nodes = [growl, sing, lfo]
    nodes.forEach((n) => n.start(t))
    return () => {
      const n = ctx.currentTime
      gain.gain.cancelScheduledValues(n)
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), n)
      gain.gain.exponentialRampToValueAtTime(0.0001, n + 0.1)
      nodes.forEach((o) => o.stop(n + 0.12))
    }
  },
  /** The beam firing: a crack, a roaring rush and a deep body that rolls under it. */
  waveFire: (power: number) => {
    const dur = 1 + power * 0.9
    noise(0.12, 0.5, 9000)
    noise(dur, 0.45, 4200)
    tone({ type: 'sawtooth', from: 260, to: 50, dur, vol: 0.28 })
    tone({ type: 'sine', from: 70, to: 38, dur: dur + 0.4, vol: 0.5 })
    tone({ type: 'square', from: 1400, to: 300, dur: 0.35, vol: 0.08 })
  },
  /** Where the beam lands. */
  waveImpact: () => {
    noise(0.9, 0.55, 2400)
    tone({ type: 'sine', from: 90, to: 30, dur: 1.1, vol: 0.55 })
    tone({ type: 'triangle', from: 300, to: 60, dur: 0.5, vol: 0.25 })
  },
  seal: () => {
    const notes = [392, 494, 587, 784, 988, 1175, 1568]
    notes.forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.6, vol: 0.22, delay: i * 0.11 }))
    tone({ type: 'sine', from: 98, to: 196, dur: 2.2, vol: 0.35, delay: 0.1 })
  },
}
