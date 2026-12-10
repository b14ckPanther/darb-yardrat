import '@fontsource/pixelify-sans/400.css'
import Phaser from 'phaser'
import { PAL, VIEW_H, VIEW_W } from './config'
import { BootScene } from './scenes/BootScene'
import { GameScene } from './scenes/GameScene'
import { HudScene } from './scenes/HudScene'

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: PAL.night,
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { gamepad: true },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, tileBias: 20, debug: false },
  },
  scene: [BootScene, GameScene, HudScene],
})

// Dev-only handle for automated playtests (teleporting, reading state). Stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game
