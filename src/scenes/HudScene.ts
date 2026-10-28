import Phaser from 'phaser'
import { T } from '../art/textures'
import { KI, PAL, VIEW_H, VIEW_W } from '../config'
import { Input } from '../input'
import { bus, EV, GAME_TITLE, REGION_TITLE, type RunState } from '../state'

const FONT = '"Pixelify Sans", monospace'
const hexStr = (c: number) => `#${c.toString(16).padStart(6, '0')}`

/** Everything drawn on top of the world: the title, the stats, the scouter, signs, toasts and the end card. */
export class HudScene extends Phaser.Scene {
  private run!: RunState
  private input2!: Input
  private g!: Phaser.GameObjects.Graphics
  private coinText!: Phaser.GameObjects.Text
  private gemText!: Phaser.GameObjects.Text
  private secretText!: Phaser.GameObjects.Text
  private powerText!: Phaser.GameObjects.Text
  private scanText!: Phaser.GameObjects.Text
  private signBox!: Phaser.GameObjects.Container
  private signText!: Phaser.GameObjects.Text
  private toast!: Phaser.GameObjects.Container
  private toastTitle!: Phaser.GameObjects.Text
  private toastSub!: Phaser.GameObjects.Text
  private title!: Phaser.GameObjects.Container
  private endCard?: Phaser.GameObjects.Container
  private stage: 'title' | 'play' | 'end' = 'title'
  private hurtFlash = 0
  private shownPower = 0
  private readyAt = 0
  private enterKey!: Phaser.Input.Keyboard.Key

  constructor() {
    super('hud')
  }

  private text(x: number, y: number, s: string, size: number, color: number = PAL.ivory) {
    return this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color: hexStr(color) }).setResolution(1)
  }

  create() {
    this.run = this.registry.get('run') as RunState
    this.input2 = new Input(this)
    this.enterKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER)
    this.stage = 'title'
    this.endCard = undefined
    this.shownPower = this.run.power
    this.g = this.add.graphics()

    this.add.image(14, 30, T.coin, 0).setOrigin(0, 0.5)
    this.coinText = this.text(25, 24, '0', 10, PAL.goldLight)
    this.add.image(54, 30, T.gem).setOrigin(0, 0.5)
    this.gemText = this.text(66, 24, '0', 10, PAL.sprout)
    this.secretText = this.text(92, 24, '', 10, PAL.ivory)

    this.powerText = this.text(VIEW_W - 16, 13, '', 10, PAL.sprout).setOrigin(1, 0)
    this.scanText = this.text(VIEW_W - 16, 26, '', 8, PAL.sprout).setOrigin(1, 0)

    // Sign box along the bottom.
    const box = this.add.rectangle(0, 0, VIEW_W - 24, 22, PAL.night, 0.82).setStrokeStyle(1, PAL.gold, 0.8)
    this.signText = this.text(0, 0, '', 10, PAL.ivory).setOrigin(0.5)
    this.signBox = this.add.container(VIEW_W / 2, VIEW_H - 22, [box, this.signText]).setAlpha(0)

    // Toast in the upper middle.
    this.toastTitle = this.text(0, 0, '', 16, PAL.goldLight).setOrigin(0.5)
    this.toastSub = this.text(0, 16, '', 10, PAL.ivory).setOrigin(0.5)
    this.toast = this.add.container(VIEW_W / 2, 58, [this.toastTitle, this.toastSub]).setAlpha(0)

    this.makeTitle()

    bus.removeAllListeners(EV.toast).removeAllListeners(EV.sign).removeAllListeners(EV.hurt).removeAllListeners(EV.relit)
    bus.on(EV.toast, (t: string, sub?: string) => this.showToast(t, sub))
    bus.on(EV.sign, (t: string | null) => this.showSign(t))
    bus.on(EV.hurt, () => (this.hurtFlash = 1))
    bus.on(EV.relit, () => this.showEnd())
    this.readyAt = this.time.now + 400
  }

  private makeTitle() {
    const dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, PAL.night, 0.45).setOrigin(0)
    const name = this.text(VIEW_W / 2, VIEW_H * 0.3, GAME_TITLE, 32, PAL.goldLight).setOrigin(0.5)
    name.setShadow(0, 2, hexStr(PAL.goldDeep), 0, false, true)
    const region = this.text(VIEW_W / 2, VIEW_H * 0.3 + 30, `REGION 1  ·  ${REGION_TITLE}`, 10, PAL.ivory).setOrigin(0.5)
    const blurb = this.text(VIEW_W / 2, VIEW_H * 0.3 + 45, 'The fog has taken the Darb world. Relight it.', 10, PAL.sand).setOrigin(0.5)
    const press = this.text(VIEW_W / 2, VIEW_H - 40, 'PRESS ANY KEY', 10, PAL.goldLight).setOrigin(0.5)
    const keys = this.text(VIEW_W / 2, VIEW_H - 24, '← → run  ·  SPACE jump  ·  X ki blast  ·  C power up', 8, PAL.sand).setOrigin(0.5)
    this.tweens.add({ targets: press, alpha: 0.25, duration: 600, yoyo: true, repeat: -1 })
    this.title = this.add.container(0, 0, [dim, name, region, blurb, press, keys])
  }

  private showToast(title: string, sub?: string) {
    this.toastTitle.setText(title)
    this.toastSub.setText(sub ?? '')
    this.tweens.killTweensOf(this.toast)
    this.toast.setAlpha(0).setY(64)
    this.tweens.add({ targets: this.toast, alpha: 1, y: 58, duration: 220, ease: 'Back.easeOut' })
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 1800, duration: 400 })
  }

  private showSign(text: string | null) {
    this.tweens.killTweensOf(this.signBox)
    if (text) this.signText.setText(text)
    this.tweens.add({ targets: this.signBox, alpha: text ? 1 : 0, duration: 180 })
  }

  private showEnd() {
    this.stage = 'end'
    const secs = Math.round(((this.run.finishedAt ?? 0) - this.run.startedAt) / 1000)
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
    const rows = [
      `Coins     ${this.run.coins} / ${this.run.coinsTotal}`,
      `Gems      ${this.run.gems} / ${this.run.gemsTotal}`,
      `Secrets   ${this.run.secretsFound.length} / ${this.run.secretsTotal}`,
      `Time      ${time}`,
      `Power     ${Math.round(this.run.power).toLocaleString('en-US')}`,
    ]
    const panel = this.add.rectangle(0, 0, 200, 124, PAL.night, 0.72).setStrokeStyle(1, PAL.gold, 0.9)
    const head = this.text(0, -50, `${REGION_TITLE} · RELIT`, 16, PAL.goldLight).setOrigin(0.5)
    const body = this.text(-66, -32, rows.join('\n'), 10, PAL.ivory).setLineSpacing(2)
    const more = this.text(0, 50, 'Next: The Forge, coming soon  ·  ENTER to replay', 8, PAL.sand).setOrigin(0.5)
    this.endCard = this.add.container(VIEW_W / 2, VIEW_H / 2, [panel, head, body, more]).setAlpha(0).setScale(0.9)
    this.tweens.add({ targets: this.endCard, alpha: 1, scale: 1, duration: 500, ease: 'Back.easeOut' })
    this.readyAt = this.time.now + 1200
  }

  update(time: number, delta: number) {
    const a = this.input2.read()
    if (this.stage === 'title' && a.any && time > this.readyAt) {
      this.stage = 'play'
      this.tweens.add({ targets: this.title, alpha: 0, duration: 400, onComplete: () => this.title.destroy() })
      bus.emit(EV.begin)
    }
    if (this.stage === 'end' && time > this.readyAt && Phaser.Input.Keyboard.JustDown(this.enterKey)) {
      this.scene.stop()
      this.scene.get('game').scene.restart()
      return
    }
    this.draw(time, delta / 1000)
  }

  private draw(time: number, dt: number) {
    const r = this.run
    const g = this.g.clear()

    // Hearts
    for (let i = 0; i < r.maxHearts; i++) heart(g, 14 + i * 13, 8, i < r.hearts ? PAL.danger : PAL.stoneDark)
    if (this.hurtFlash > 0) {
      g.fillStyle(PAL.danger, this.hurtFlash * 0.25).fillRect(0, 0, VIEW_W, VIEW_H)
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3)
    }

    // Ki bar
    g.fillStyle(PAL.night, 0.7).fillRect(13, 40, 62, 6)
    g.fillStyle(r.ki >= KI.max ? PAL.goldLight : PAL.ki, 1).fillRect(14, 41, Math.round((r.ki / KI.max) * 60), 4)
    g.fillStyle(0xffffff, 0.35).fillRect(14, 41, Math.round((r.ki / KI.max) * 60), 1)

    this.coinText.setText(String(r.coins))
    this.gemText.setText(String(r.gems))
    this.secretText.setText(`✦ ${r.secretsFound.length}/${r.secretsTotal}`)

    // The scouter lens: a green glass panel in the top-right corner that reads your power level
    // and lights up when a hidden place is near.
    const lx = VIEW_W - 112
    const ly = 8
    const ping = r.scouter
    g.fillStyle(PAL.leaf, 0.18 + ping * 0.25).fillRoundedRect(lx, ly, 104, 34, 4)
    g.lineStyle(1, PAL.sprout, 0.7 + ping * 0.3).strokeRoundedRect(lx, ly, 104, 34, 4)
    const scanY = ly + 2 + ((time / 18) % 30)
    g.fillStyle(PAL.sprout, 0.25).fillRect(lx + 2, scanY, 100, 1)
    // the reticle
    const rx = lx + 14
    const ry = ly + 17
    g.lineStyle(1, PAL.sprout, 0.9).strokeCircle(rx, ry, 8)
    g.lineBetween(rx - 11, ry, rx - 5, ry).lineBetween(rx + 5, ry, rx + 11, ry)
    if (ping > 0) {
      const blink = Math.sin(time / (90 - ping * 60)) > 0
      if (blink) g.fillStyle(PAL.goldLight, 0.9).fillCircle(rx, ry, 2 + ping * 3)
    }
    this.shownPower += (r.power - this.shownPower) * Math.min(1, dt * 8)
    this.powerText.setText(`PWR ${Math.round(this.shownPower).toLocaleString('en-US')}`)
    this.scanText.setText(ping > 0.66 ? 'SIGNAL STRONG' : ping > 0.3 ? 'SIGNAL' : ping > 0 ? 'faint signal' : 'scanning')
    this.scanText.setColor(hexStr(ping > 0.3 ? PAL.goldLight : PAL.sprout))
  }
}

function heart(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number) {
  const rows = ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...']
  g.fillStyle(color, 1)
  rows.forEach((row, j) => [...row].forEach((c, i) => c === 'x' && g.fillRect(x + i, y + j, 1, 1)))
  g.fillStyle(0xffffff, color === PAL.danger ? 0.6 : 0).fillRect(x + 1, y + 1, 1, 1)
}
