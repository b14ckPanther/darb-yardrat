import '@fontsource/zen-old-mincho/400.css'
import '@fontsource/zen-old-mincho/900.css'
import '@fontsource/geist-sans/400.css'
import '@fontsource/geist-sans/600.css'
import '@fontsource/geist-mono/500.css'
import '@fontsource/geist-mono/600.css'
import * as THREE from 'three'
import { loadAssets } from './engine/assets'
import { loadClips } from './audio/sfx'
import { Game } from './game/Game'
import { Hud } from './ui/hud'

async function boot() {
  const hud = new Hud()
  // Texture decoding needs a renderer to check GPU support; a small throwaway one does.
  const probe = new THREE.WebGLRenderer()
  const [assets] = await Promise.all([loadAssets(probe, (p) => hud.progress(p)), loadClips(import.meta.env.BASE_URL).catch(() => undefined)])
  probe.dispose()
  const game = new Game(document.getElementById('game')!, assets, hud)
  game.start()
  // Dev-only handle for automated playtests. Stripped from production builds.
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game
}

void boot()
