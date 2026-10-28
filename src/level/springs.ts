import { LevelBuilder, type Level } from './builder'

// Region 1: The Springs (Vigor). Dusk, fog, waterfalls.
// One cell is one metre. Nour is 1.89 m tall; a full jump clears about 3.6 m up and 6 m across,
// and the wall-jump shaft is 4 m wide so wall jumps carry you from wall to wall.
//
// Route: meadow → the gorge (too wide to jump: the first Instant Transmission) → the cracked pillar
// → waterfall cave → wall-jump shaft → high ledge → plank crossing over the thorn valley
// → descending steps → last meadow → the shrine and its Path Seal.
// Secrets: a room under the meadow, a garden on top of the cave, a hollow inside a mound,
// and a sealed vault you can only reach by Instant Transmission.

export function buildSprings(): Level {
  const b = new LevelBuilder(200, 34)

  // ---- A. Start meadow (x 0–24) ----
  b.fill(0, 0, 2, 34, 'S') // the world's left edge
  b.ground(2, 24, 26)
  b.player(5, 25)
  b.sign(8, 25, 'Run with ← →  ·  Jump with SPACE (hold it for a higher jump)')
  b.coins(11, 23, 5)
  b.ground(18, 24, 24)
  b.coinArc(18, 21, 6)
  b.sign(22, 23, 'Too far to jump. Hold Q to sense ki, then release to teleport to the crystal.')

  // ---- B. The gorge (x 25–36): 12 m across, thorns at the bottom ----
  b.ground(25, 36, 32)
  b.thorns(25, 36, 31)
  b.crystal(39, 22)

  // ---- C. Meadow and the cracked pillar (x 37–66) ----
  b.ground(37, 66, 25)
  b.sign(41, 24, 'Hold SHIFT to power up  ·  R fires a ki blast  ·  hold E for the kamehameha')
  b.lantern(44, 24)
  b.sign(48, 24, 'Cracked stone hides things. Blast it.')
  b.fill(52, 18, 2, 7, 'C') // a cracked pillar, too tall to jump: blast it down to go on
  b.coins(56, 23, 4)
  b.wisp(60, 21)
  // Secret 1: a room carved out under the meadow, sealed by cracked stone at its right side.
  b.clear(60, 28, 6, 3)
  b.fill(66, 28, 1, 3, 'C')
  b.gem(61, 30)
  b.coins(62, 30, 3)
  b.secret(60, 28, 6, 3, 'Under the meadow')
  b.backwall(60, 28, 7, 3)

  // ---- D. Waterfall cave (x 67–86) ----
  b.ground(67, 90, 31) // cave floor
  b.fill(71, 12, 14, 7, 'S') // cave ceiling, a thick shelf of rock
  b.backwall(67, 19, 26, 12)
  b.backwall(85, 8, 8, 11)
  b.waterfall(77, 19, 31)
  b.coins(70, 30, 3)
  b.coins(79, 30, 4)
  b.wisp(74, 27)
  b.wisp(82, 26)
  b.sign(84, 30, 'Slide down walls, then jump off them')

  // ---- Wall-jump shaft (interior x 87–90, from the cave floor up to the exit ledge at row 10) ----
  b.fill(85, 8, 2, 11, 'S') // left wall; low enough to hop over from the exit ledge
  b.fill(91, 10, 2, 24, 'S') // right wall; its top is the exit ledge
  b.plank(87, 26, 2)
  b.plank(89, 21, 2)
  b.plank(87, 16, 2)
  b.waterfall(89, 8, 31)
  b.coins(88, 24, 2)
  b.coins(88, 19, 2)
  b.coins(88, 14, 2)
  b.coins(88, 9, 2)

  // Secret 2: a garden on top of the cave ceiling. From the exit ledge, jump back left over the shaft wall.
  b.gem(74, 11)
  b.gem(80, 11)
  b.coins(76, 11, 4)
  b.secret(71, 8, 14, 4, 'The ceiling garden')

  // ---- E. High ledge and the thorn valley (x 93–125) ----
  b.ground(93, 110, 10, 'S')
  b.lantern(96, 9)
  b.coins(100, 8, 6)
  b.thorns(111, 125, 24)
  b.fill(111, 25, 15, 9, 'S')
  b.plank(113, 11, 2)
  b.plank(117, 12, 2)
  b.plank(121, 10, 2)
  b.coins(113, 9, 2)
  b.coins(117, 10, 2)
  b.coins(121, 8, 2)
  b.wisp(119, 6)

  // ---- Descending steps (x 126–141) ----
  b.ground(126, 129, 12)
  b.ground(130, 133, 15)
  b.ground(134, 137, 18)
  b.ground(138, 141, 21)
  b.coinArc(130, 11, 4)
  b.coinArc(134, 14, 4)

  // ---- Last meadow (x 142–164) ----
  b.ground(142, 164, 22)
  // Secret 4: a sealed vault under the meadow. No door: you see it through the cut-away, and only
  // Instant Transmission gets you in. The crystal on the surface is your way back out.
  b.clear(143, 25, 5, 3)
  b.crystal(145, 26)
  b.crystal(145, 20)
  b.gem(143, 27)
  b.gem(147, 27)
  b.coins(144, 27, 3)
  b.secret(143, 25, 5, 3, 'The sealed vault')
  b.backwall(143, 25, 5, 3)
  // Secret 3: a hollow inside a grassy mound, behind a cracked face.
  b.ground(150, 155, 18)
  b.clear(151, 19, 4, 3)
  b.fill(150, 19, 1, 3, 'C')
  b.gem(152, 21)
  b.gem(154, 21)
  b.coins(151, 20, 4)
  b.secret(151, 19, 4, 3, 'The hollow')
  b.backwall(150, 19, 5, 3)
  b.wisp(150, 16)
  b.wisp(158, 18)
  b.lantern(162, 21)

  // ---- F. The shrine (x 165–199) ----
  b.ground(165, 197, 22)
  b.ground(173, 176, 21, 'S')
  b.ground(177, 193, 19, 'S')
  // The shrine's columns and lintel are scenery behind the path (built in the game), not walls in it.
  b.seal(184, 15)
  b.fill(198, 0, 2, 34, 'S') // the world's right edge

  return b.done()
}
