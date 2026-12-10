import Phaser from 'phaser'

// The game's name lives in one place, so renaming it is a one-line change.
export const GAME_TITLE = 'DARB MICHI'
export const REGION_TITLE = 'THE SPRINGS'

/** Run state shared by the world and the HUD. */
export type RunState = {
  hearts: number
  maxHearts: number
  coins: number
  gems: number
  ki: number
  power: number // the scouter's power-level reading
  secretsFound: string[]
  secretsTotal: number
  coinsTotal: number
  gemsTotal: number
  scouter: number // 0 = nothing nearby, 1 = standing on a secret
  startedAt: number
  finishedAt: number | null
}

export const newRun = (): RunState => ({
  hearts: 3,
  maxHearts: 3,
  coins: 0,
  gems: 0,
  ki: 100,
  power: 1200,
  secretsFound: [],
  secretsTotal: 0,
  coinsTotal: 0,
  gemsTotal: 0,
  scouter: 0,
  startedAt: 0,
  finishedAt: null,
})

/** Events the world sends to the HUD. */
export const bus = new Phaser.Events.EventEmitter()
export const EV = {
  toast: 'toast', // (title: string, subtitle?: string)
  sign: 'sign', // (text: string | null)
  hurt: 'hurt',
  relit: 'relit',
  begin: 'begin',
  restart: 'restart',
} as const
