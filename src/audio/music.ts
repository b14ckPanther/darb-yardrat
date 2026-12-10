// Background music: every audio file in src/assets/music, shuffled, crossfaded from track to track,
// and ducked under the big moments (sensing ki, transforming, the kamehameha) so they cut through.

const files = import.meta.glob('../assets/music/*.{mp3,m4a,ogg,wav,flac}', { query: '?url', import: 'default', eager: true }) as Record<string, string>

export type Track = { title: string; url: string }

const VOLUME = 0.45
const FADE = 2.5 // seconds of crossfade between tracks

export class Music {
  readonly tracks: Track[]
  private order: number[] = []
  private pos = -1
  private current: HTMLAudioElement | null = null
  private fading: Array<{ el: HTMLAudioElement; t: number }> = []
  private duck = 1
  private duckTarget = 1
  muted = false

  constructor(private onTrack: (title: string) => void) {
    this.tracks = Object.entries(files)
      .map(([path, url]) => ({ title: decodeURIComponent(path.split('/').pop()!.replace(/\.[^.]+$/, '')).replace(/[_]+/g, ' '), url }))
      .sort((a, b) => a.title.localeCompare(b.title))
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.toggleMute()
      if (e.code === 'KeyN' && !e.repeat) this.next()
    })
  }

  get empty() {
    return this.tracks.length === 0
  }

  /** Starts the playlist (call from a key press, so the browser allows audio). */
  start() {
    if (this.empty || this.current) return
    this.next()
  }

  next() {
    if (this.empty) return
    if (this.pos < 0 || this.pos >= this.order.length - 1) {
      // reshuffle, never repeating the track that just played
      const last = this.order[this.pos]
      this.order = this.tracks.map((_, i) => i).sort(() => Math.random() - 0.5)
      if (this.order.length > 1 && this.order[0] === last) this.order.push(this.order.shift()!)
      this.pos = 0
    } else this.pos++
    const t = this.tracks[this.order[this.pos]]
    if (this.current) this.fading.push({ el: this.current, t: FADE })
    const el = new Audio(t.url)
    el.volume = 0
    el.addEventListener('ended', () => el === this.current && this.next())
    void el.play().catch(() => undefined)
    this.current = el
    this.onTrack(t.title)
  }

  toggleMute() {
    this.muted = !this.muted
    this.onTrack(this.muted ? 'Music off' : this.current ? this.tracks[this.order[this.pos]].title : 'Music on')
  }

  /** 1 = full volume, lower to sit under a big moment. */
  setDuck(level: number) {
    this.duckTarget = level
  }

  update(dt: number) {
    this.duck += (this.duckTarget - this.duck) * Math.min(1, dt * 4)
    const base = this.muted ? 0 : VOLUME * this.duck
    const el = this.current
    if (el) {
      // fade in at the start; begin the crossfade before the track ends
      const fadeIn = Math.min(1, el.currentTime / FADE)
      if (el.duration && el.duration - el.currentTime < FADE && this.fading.every((f) => f.el !== el)) this.next()
      if (el === this.current) el.volume = Math.max(0, Math.min(1, base * fadeIn))
    }
    for (const f of this.fading) {
      f.t -= dt
      f.el.volume = Math.max(0, Math.min(1, base * (f.t / FADE)))
      if (f.t <= 0) f.el.pause()
    }
    this.fading = this.fading.filter((f) => f.t > 0)
  }
}
