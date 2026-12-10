import Phaser from 'phaser'

// One place that turns keyboard and gamepad into actions, so the player code never asks about keys.
// Keyboard: ← → or A D to run, SPACE / ↑ / W to jump, X or J to fire, C or K to power up.
// Gamepad: stick or d-pad, A to jump, X to fire, right trigger or B to power up.

export type Actions = {
  left: boolean
  right: boolean
  jumpHeld: boolean
  jumpPressed: boolean
  fireHeld: boolean
  firePressed: boolean
  charge: boolean
  any: boolean
}

export class Input {
  private k: Record<string, Phaser.Input.Keyboard.Key>
  private prevPad = { jump: false, fire: false }
  // Presses are latched from raw keydown events and consumed once, so no tap is ever lost, however short.
  private latched = { jump: false, fire: false, any: false }

  constructor(private scene: Phaser.Scene) {
    const kb = scene.input.keyboard!
    const K = Phaser.Input.Keyboard.KeyCodes
    this.k = kb.addKeys({
      left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D,
      up: K.UP, w: K.W, space: K.SPACE,
      x: K.X, j: K.J, c: K.C, kk: K.K, enter: K.ENTER,
    }) as Record<string, Phaser.Input.Keyboard.Key>
    kb.addCapture([K.SPACE, K.UP, K.DOWN, K.LEFT, K.RIGHT])
    const jumpCodes: number[] = [K.SPACE, K.UP, K.W]
    const fireCodes: number[] = [K.X, K.J]
    kb.on('keydown', (e: KeyboardEvent) => {
      if (e.repeat) return
      const code = e.keyCode
      if (jumpCodes.includes(code)) this.latched.jump = true
      if (fireCodes.includes(code)) this.latched.fire = true
      this.latched.any = true
    })
  }

  read(): Actions {
    const k = this.k
    const pad = this.scene.input.gamepad?.getPad(0)
    const axis = pad ? pad.leftStick.x : 0
    const left = k.left.isDown || k.a.isDown || axis < -0.35 || !!pad?.left
    const right = k.right.isDown || k.d.isDown || axis > 0.35 || !!pad?.right
    const jump = k.space.isDown || k.up.isDown || k.w.isDown || !!pad?.A
    const fire = k.x.isDown || k.j.isDown || !!pad?.X
    const jumpTap = this.latched.jump || (!!pad?.A && !this.prevPad.jump)
    const fireTap = this.latched.fire || (!!pad?.X && !this.prevPad.fire)
    const anyTap = this.latched.any
    this.latched = { jump: false, fire: false, any: false }
    const charge = k.c.isDown || k.kk.isDown || !!pad?.B || (pad?.R2 ?? 0) > 0.4
    const out: Actions = {
      left,
      right,
      jumpHeld: jump,
      jumpPressed: jumpTap,
      fireHeld: fire,
      firePressed: fireTap,
      charge,
      any: left || right || jump || fire || charge || anyTap || jumpTap || fireTap,
    }
    this.prevPad = { jump: !!pad?.A, fire: !!pad?.X }
    return out
  }
}
