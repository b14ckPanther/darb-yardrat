import './hud.css'
import { GAME_TITLE, KI, REGION_TITLE } from '../config'

// Everything drawn over the world, as plain HTML so text stays crisp at any size.

export type HudState = {
  hearts: number
  maxHearts: number
  ki: number
  coins: number
  gems: number
  secrets: number
  secretsTotal: number
  power: number
  scouter: number // 0 nothing near → 1 on top of a secret
}

const heartSvg = `<svg viewBox="0 0 26 24"><path d="M13 22 C4 15 1 10 1 6.5 1 3 3.8 1 7 1c2.6 0 4.6 1.6 6 3.6C14.4 2.6 16.4 1 19 1c3.2 0 6 2 6 5.5 0 3.5-3 8.5-12 15.5z" fill="#d2524a" stroke="#ffb0a0" stroke-width="1"/></svg>`

export class Hud {
  private el: HTMLElement
  private q = <T extends HTMLElement>(s: string) => this.el.querySelector(s) as T
  private shownPower = 0
  private toastTimer = 0
  private markers: HTMLElement[] = []

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'hud'
    this.el.innerHTML = `
      <div class="stats" hidden>
        <div class="hearts"></div>
        <div class="ki"><i></i></div>
        <div class="loot"><span class="coin">0</span><span class="gem">0</span><span class="secret">0/0</span></div>
      </div>
      <div class="scouter" hidden>
        <div class="scan"></div>
        <svg class="reticle" viewBox="0 0 42 42"><circle cx="21" cy="21" r="12"/><line x1="0" y1="21" x2="7" y2="21"/><line x1="35" y1="21" x2="42" y2="21"/><line x1="21" y1="0" x2="21" y2="7"/><circle class="dot" cx="21" cy="21" r="4"/></svg>
        <div class="pwr"><small>PWR</small><span>0</span></div>
        <div class="sig">scanning</div>
      </div>
      <div class="markers"></div>
      <div class="transmit"><b>瞬間移動</b><span class="hint">← → choose a ki signature · release to teleport</span></div>
      <div class="sign"></div>
      <div class="toast"><b></b><span></span></div>
      <div class="screen loading"><h2>${GAME_TITLE}</h2><div class="bar"><i></i></div></div>
    `
    document.body.appendChild(this.el)
  }

  progress(p: number) {
    this.q<HTMLElement>('.loading .bar i').style.transform = `scaleX(${p.toFixed(3)})`
  }

  title(onStart: () => void) {
    this.q<HTMLElement>('.loading').remove()
    const t = document.createElement('div')
    t.className = 'screen title'
    t.innerHTML = `
      <div class="jp">ヤードラット</div>
      <h1>${GAME_TITLE}</h1>
      <div class="region">Region 1 · ${REGION_TITLE}</div>
      <div class="blurb">The fog has taken the Darb world. Relight it.</div>
      <div class="press">PRESS ANY KEY</div>
      <div class="keys">
        <span><kbd>←</kbd><kbd>→</kbd>run</span>
        <span><kbd>Space</kbd>jump</span>
        <span><kbd>X</kbd>ki blast</span>
        <span><kbd>Shift</kbd>power up</span>
        <span><kbd>Q</kbd>instant transmission</span>
        <span><kbd>E</kbd>hold, release: kamehameha</span>
        <span><kbd>F</kbd>fly</span>
        <span><kbd>T</kbd>super saiyan</span>
        <span><kbd>M</kbd>music on/off · <kbd>N</kbd>next track</span>
      </div>`
    this.el.appendChild(t)
    return () => {
      t.classList.add('hide')
      setTimeout(() => t.remove(), 700)
      this.q<HTMLElement>('.stats').hidden = false
      this.q<HTMLElement>('.scouter').hidden = false
      onStart()
    }
  }

  update(s: HudState, dt: number) {
    const hearts = this.q<HTMLElement>('.hearts')
    if (hearts.childElementCount !== s.maxHearts) hearts.innerHTML = heartSvg.repeat(s.maxHearts)
    ;[...hearts.children].forEach((h, i) => h.classList.toggle('empty', i >= s.hearts))
    const ki = this.q<HTMLElement>('.ki')
    ki.classList.toggle('full', s.ki >= KI.max)
    ;(ki.firstElementChild as HTMLElement).style.transform = `scaleX(${(s.ki / KI.max).toFixed(3)})`
    this.q<HTMLElement>('.loot .coin').textContent = String(s.coins)
    this.q<HTMLElement>('.loot .gem').textContent = String(s.gems)
    this.q<HTMLElement>('.loot .secret').textContent = `${s.secrets}/${s.secretsTotal}`
    this.shownPower += (s.power - this.shownPower) * Math.min(1, dt * 8)
    this.q<HTMLElement>('.pwr span').textContent = Math.round(this.shownPower).toLocaleString('en-US')
    const sc = this.q<HTMLElement>('.scouter')
    sc.classList.toggle('ping', s.scouter > 0)
    sc.style.setProperty('--rate', `${(0.9 - s.scouter * 0.75).toFixed(2)}s`)
    this.q<HTMLElement>('.sig').textContent = s.scouter > 0.66 ? 'signal strong' : s.scouter > 0.3 ? 'signal' : s.scouter > 0 ? 'faint signal' : 'scanning'
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.q<HTMLElement>('.toast').classList.remove('on')
  }

  sign(text: string | null) {
    const el = this.q<HTMLElement>('.sign')
    if (text) el.textContent = text
    el.classList.toggle('on', !!text)
  }

  toast(title: string, sub = '') {
    this.q<HTMLElement>('.toast b').textContent = title
    this.q<HTMLElement>('.toast span').textContent = sub
    this.q<HTMLElement>('.toast').classList.add('on')
    this.toastTimer = 2.4
  }

  /** Instant Transmission overlay: markers on every ki signature, the chosen one spinning. */
  transmit(on: boolean, targets: Array<{ x: number; y: number }> = [], selected = -1, hint?: string) {
    this.q<HTMLElement>('.transmit').classList.toggle('on', on)
    if (hint) this.q<HTMLElement>('.transmit .hint').textContent = hint
    const host = this.q<HTMLElement>('.markers')
    while (this.markers.length < targets.length) {
      const m = document.createElement('div')
      m.className = 'marker'
      host.appendChild(m)
      this.markers.push(m)
    }
    this.markers.forEach((m, i) => {
      const t = targets[i]
      m.hidden = !on || !t
      if (!t) return
      m.style.left = `${t.x}px`
      m.style.top = `${t.y}px`
      m.classList.toggle('sel', i === selected)
    })
  }

  end(rows: Array<[string, string]>, onReplay: () => void) {
    const e = document.createElement('div')
    e.className = 'screen end hide'
    e.innerHTML = `<div class="card"><h2>${REGION_TITLE} · Relit</h2><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p>Next: The Forge, coming soon · press <kbd>Enter</kbd> to play again</p></div>`
    this.el.appendChild(e)
    requestAnimationFrame(() => e.classList.remove('hide'))
    const key = (ev: KeyboardEvent) => {
      if (ev.code !== 'Enter') return
      window.removeEventListener('keydown', key)
      onReplay()
    }
    window.addEventListener('keydown', key)
  }
}
