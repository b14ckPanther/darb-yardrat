import { LevelBuilder, type Level } from './builder'

// Region 1: The Springs (Vigor). Dusk, fog, waterfalls.
// Reachability rules this layout respects: a full jump clears about 3.5 tiles up and 5 across,
// and the wall-jump shaft is 4 tiles wide so wall jumps carry you from wall to wall.
//
// Route: meadow → pool crossing → the first cracked wall → waterfall cave → wall-jump shaft
// → high ledge → thorn crossing on planks → descending steps → meadow → the shrine and its Path Seal.
// Secrets: a room under the meadow, a garden on top of the cave, and a hollow inside the last meadow's mound.

export function buildSprings(): Level {
  const b = new LevelBuilder(200, 34)

  // ---- A. Start meadow (x 0–24) ----
  b.fill(0, 0, 2, 34, 'S') // world's left edge
  b.ground(2, 24, 26)
  b.player(5, 25)
  b.sign(8, 25, 'Run with ← →  ·  Jump with SPACE (hold for higher)')
  b.coins(11, 23, 5)
  b.ground(18, 24, 24)
  b.coinArc(18, 21, 6)

  // ---- B. Pool crossing (x 25–34) ----
  b.ground(25, 34, 31)
  b.water(25, 34, 27, 30)
  b.ground(33, 34, 28, 'S') // stepping stones, so a fall into the pool is a detour, not a trap
  b.plank(27, 22, 2)
  b.plank(31, 21, 2)
  b.coins(27, 20, 2)
  b.coins(31, 19, 2)

  // ---- C. Meadow and the first cracked wall (x 35–66) ----
  b.ground(35, 66, 25)
  b.sign(38, 24, 'Hold C to power up  ·  X fires a ki blast')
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
  b.sign(72, 11, 'A secret! Your scouter beeps near hidden places.')
  b.secret(71, 8, 14, 4, 'The ceiling garden')

  // ---- E. High ledge and the thorn crossing (x 93–125) ----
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
  b.wisp(150, 18)
  b.wisp(158, 17)
  // Secret 3: a hollow inside a grassy mound, behind a cracked face.
  b.ground(150, 155, 19)
  b.clear(151, 20, 4, 2)
  b.fill(150, 20, 1, 2, 'C')
  b.gem(152, 21)
  b.gem(154, 21)
  b.coins(151, 20, 4)
  b.secret(151, 20, 4, 2, 'The hollow')
  b.backwall(150, 20, 5, 2)
  b.lantern(162, 21)

  // ---- F. The shrine (x 165–199) ----
  b.ground(165, 197, 22)
  b.ground(173, 176, 21, 'S')
  b.ground(177, 193, 19, 'S')
  b.fill(178, 10, 1, 9, 'S') // pillars
  b.fill(191, 10, 1, 9, 'S')
  b.fill(177, 9, 16, 1, 'S') // lintel
  b.seal(184, 15)
  b.fill(198, 0, 2, 34, 'S') // world's right edge

  return b.done()
}
