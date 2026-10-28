// Turns keyboard and gamepad into actions, so the game never asks about keys.
// Keyboard: ← → or A D run · SPACE / ↑ / W jump · X or J ki blast · hold C or K power up
//           · hold Q or E Instant Transmission (← → choose a target, release to teleport)
// Gamepad:  stick or d-pad · A jump · X blast · B or right trigger power up · Y or left trigger transmission

export type Actions = {
  left: boolean
  right: boolean
  jumpHeld: boolean
  jumpPressed: boolean
  firePressed: boolean
  charge: boolean
  transmit: boolean
  leftPressed: boolean
  rightPressed: boolean
  anyPressed: boolean
}

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'ArrowUp', 'KeyW'],
  fire: ['KeyX', 'KeyJ'],
  charge: ['KeyC', 'KeyK'],
  transmit: ['KeyQ', 'KeyE'],
}

export class Input {
  private down = new Set<string>()
  // Presses are latched from keydown events and consumed once per frame, so no tap is ever lost.
  private latched = new Set<string>()
  private prevPad: Record<string, boolean> = {}

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (Object.values(KEYS).flat().includes(e.code)) e.preventDefault()
      if (e.repeat) return
      this.down.add(e.code)
      this.latched.add(e.code)
    })
    window.addEventListener('keyup', (e) => this.down.delete(e.code))
    window.addEventListener('blur', () => this.down.clear())
  }

  read(): Actions {
    const held = (k: keyof typeof KEYS) => KEYS[k].some((c) => this.down.has(c))
    const tapped = (k: keyof typeof KEYS) => KEYS[k].some((c) => this.latched.has(c))
    const pad = navigator.getGamepads?.().find((p) => p) ?? null
    const btn = (i: number) => !!pad?.buttons[i]?.pressed
    const ax = pad ? pad.axes[0] : 0
    const p = {
      left: ax < -0.35 || btn(14),
      right: ax > 0.35 || btn(15),
      jump: btn(0),
      fire: btn(2),
      charge: btn(1) || (pad?.buttons[7]?.value ?? 0) > 0.4,
      transmit: btn(3) || (pad?.buttons[6]?.value ?? 0) > 0.4,
    }
    const edge = (k: keyof typeof p) => p[k] && !this.prevPad[k]
    const out: Actions = {
      left: held('left') || p.left,
      right: held('right') || p.right,
      jumpHeld: held('jump') || p.jump,
      jumpPressed: tapped('jump') || edge('jump'),
      firePressed: tapped('fire') || edge('fire'),
      charge: held('charge') || p.charge,
      transmit: held('transmit') || p.transmit,
      leftPressed: tapped('left') || edge('left'),
      rightPressed: tapped('right') || edge('right'),
      anyPressed: this.latched.size > 0 || Object.keys(p).some((k) => edge(k as keyof typeof p)),
    }
    this.latched.clear()
    this.prevPad = { ...p }
    return out
  }
}
