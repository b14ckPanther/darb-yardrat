import Phaser from 'phaser'
import { makeTextures } from '../art/textures'

/** Draws every texture, waits for the pixel font, then starts the world. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot')
  }

  create() {
    makeTextures(this)
    const font = document.fonts.load('16px "Pixelify Sans"').catch(() => undefined)
    void font.then(() => this.scene.start('game'))
  }
}
