import type { RoomItem } from '../map/map';

/**
 * The rooms of the game: each fits one screen, 32 × 18 tiles.
 * Room items use the usual `[type, x, y, w, h]` grid format. Plates sit on a floor or ledge
 * at grid `x` (for `w` tiles) with their top at row `y`; gates are doors or spike strips that a
 * plate opens (`when: 'pressed'`) or that are open only while it is free (`when: 'released'`).
 * A gate tied to the plate `LOOPED` is tied to the thread itself: it opens once time has looped.
 *
 * The colors move from dusky rose in the first room to a pale light in the last (scene/palette.ts),
 * and some rooms open with a passage (story/quotes.ts).
 */

/** Not a real plate: "time has looped at least once in this room". */
export const LOOPED = '@looped';

/** `need`: a heavy plate holds only while this many bodies (you or past selves) stand on it at once. Default 1. */
export type Plate = { id: string; x: number; y: number; w: number; need?: number };
/** `plate` names a plate or a switch: for a switch, 'pressed' means on and 'released' off. */
export type GateSpec = { kind: 'door' | 'spikes'; x: number; y: number; w: number; h: number; plate: string; when: 'pressed' | 'released' };
/**
 * A switch on the floor, one tile at grid `x`, its top at row `y`: it flips each time anyone (you or a past
 * self) steps onto it, and stays as it is between touches. Jumping over it doesn't flip it. Off at the start of each loop.
 */
export type SwitchSpec = { id: string; x: number; y: number };
/**
 * A moving platform or saw (a room item with a track). With a plate, it runs only while the plate says so;
 * without, it always runs. Platforms rest `dwell` frames at each end of their track (saws don't).
 */
export type Mover = { item: RoomItem; plate?: string; when?: 'pressed' | 'released'; dwell?: number };

/** How long ferries and lifts rest at each end, so stepping on and off is easy. */
const DWELL = 60;
export type Room = {
  name: string;
  hint: string;
  /** How long one loop lasts, in frames (60 per second); 0 = no thread, time doesn't loop. */
  loop: number;
  items: RoomItem[];
  plates: Plate[];
  gates: GateSpec[];
  movers?: Mover[];
  /** Crumbling bridges, `w` tiles long with their top at row `y + 1`: each tile falls shortly after anyone steps on it, and stays down until time loops. */
  bridges?: { x: number; y: number; w: number }[];
  /** Sparks (one more jump in the air) at grid cells: the first to touch one, you or a past self, takes it for the rest of the loop. */
  sparks?: { x: number; y: number }[];
  switches?: SwitchSpec[];
  /**
   * How many past selves this room's loom holds, shown as that many pegs by the thread; when a loop ends
   * with them full, the oldest unravels. Without it, the room quietly keeps three and shows no pegs.
   */
  loom?: number;
  /**
   * The last room: as you walk toward the exit, your past selves from every earlier room appear where they
   * stood and drift into you, the earliest first.
   */
  gather?: boolean;
  /**
   * The room's optional gem, in the tile cell (x, y). It's back each loop, and whoever touches it first takes
   * it, past selves included; it counts if you're holding it when you leave, and is woven in as a bead.
   */
  gem?: { x: number; y: number };
};

/** Floor, ceiling, left wall, and a right wall with a two-tile opening at the exit. */
const FRAME: RoomItem[] = [
  [0, 0, 0, 32, 1],
  [0, 0, 1, 1, 16],
  [0, 0, 17, 32, 1],
  [0, 31, 3, 1, 14],
  [6, 2, 1, 1, 1],
  [7, 31, 1, 1, 1],
];

/** The same frame with the exit opening at row `row` (2 tiles tall) instead of on the floor, and the start at (`startX`, `startRow`). */
function frameWithExitAt(row: number, startRow = 1, startX = 2): RoomItem[] {
  return [
    [0, 0, 0, 32, 1],
    [0, 0, 1, 1, 16],
    [0, 0, 17, 32, 1],
    ...(row > 1 ? [[0, 31, 1, 1, row - 1]] : []),
    [0, 31, row + 2, 1, 15 - row],
    [6, startX, startRow, 1, 1],
    [7, 31, row, 1, 1],
  ];
}

export const ROOMS: Room[] = [
  // ── Chapter 1: Alone. Movement first, then the loop arrives safely, with nothing to solve. ──
  {
    name: 'Waking',
    hint: '← → to move. ↑ to jump, and again in the air to jump higher.',
    loop: 0,
    // Steps up to a high ledge; the last rise needs the double jump. Falling only lands on the floor.
    items: [...frameWithExitAt(8), [0, 8, 1, 3, 1], [0, 14, 1, 4, 3], [0, 21, 1, 10, 7]],
    plates: [],
    gates: [],
    // Gem: high over the middle block. A plain jump falls short; the double jump the room teaches passes through it.
    gem: { x: 15, y: 10 },
  },
  {
    name: 'Thread',
    hint: 'The thread above is burning down.',
    loop: 20 * 60,
    // A short climb up pillars to an exit high on the right. The thread is long: most leave before it ends.
    items: [...frameWithExitAt(14), [0, 6, 1, 4, 4], [0, 12, 1, 4, 7], [0, 18, 1, 4, 10], [0, 24, 1, 7, 13]],
    plates: [],
    gates: [],
    // Gem: high over the gap between the second and third pillars. The climb passes under it; a full double jump aimed at it takes it.
    gem: { x: 16, y: 15 },
  },
  {
    name: 'Again',
    hint: 'When the thread burns out, time goes back to the start.',
    loop: 8 * 60,
    // The way out is tied to the thread itself: it falls once time has looped, and someone has come back.
    items: [...FRAME, [0, 7, 1, 4, 2], [0, 14, 1, 3, 4], [0, 18, 1, 3, 2]],
    plates: [],
    gates: [{ kind: 'door', x: 25, y: 1, w: 1, h: 16, plate: LOOPED, when: 'pressed' }],
    // Gem: on top of the middle step, the first lesson in stealing: grab it in your first loop and your past self takes it again in the next, so beat your earlier self there.
    gem: { x: 15, y: 5 },
  },

  // ── Chapter 2: Echo. Plates and doors; your past selves hold them for you. ──
  {
    name: 'One',
    hint: 'Your past self does exactly what you did.',
    // The first room with a past self: long enough to stop and watch it before walking out.
    loop: 9 * 60,
    items: [...FRAME],
    plates: [{ id: 'a', x: 6, y: 1, w: 2 }],
    gates: [{ kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' }],
    // Gem: on the plate, so your past self takes it the moment it arrives. To keep it, make your past self late.
    gem: { x: 6, y: 1 },
  },
  {
    name: 'Two',
    hint: 'Every past self returns. (R starts the room over.)',
    loop: 8 * 60,
    // A shelf on the left wall, up out of the way: plate b sits on it.
    items: [...FRAME, [0, 1, 5, 3, 1]],
    plates: [
      { id: 'a', x: 6, y: 1, w: 2 },
      { id: 'b', x: 1, y: 6, w: 2 },
    ],
    gates: [
      { kind: 'spikes', x: 12, y: 1, w: 11, h: 1, plate: 'b', when: 'pressed' },
      { kind: 'door', x: 25, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
    ],
    // Gem: high off the right edge of the shelf with plate b, out of reach from the floor: up onto the shelf, then hop off
    // it to the right through the gem, and on across the spikes.
    gem: { x: 5, y: 10 },
  },
  {
    name: 'Timing',
    hint: 'One plate can open one door and close another.',
    loop: 9 * 60,
    items: [...FRAME],
    plates: [{ id: 'a', x: 4, y: 1, w: 2 }],
    gates: [
      { kind: 'door', x: 12, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 20, y: 1, w: 1, h: 16, plate: 'a', when: 'released' },
    ],
    // Gem: on the plate. Beat your past self to it; it must still arrive before you reach door 1, and step off before door 2.
    gem: { x: 4, y: 1 },
  },
  {
    name: 'Relay',
    hint: 'Every loop you live comes back.',
    loop: 8 * 60,
    // Plate b is behind door 1: a past self has to hold a for another past self to reach b. Three loops.
    items: [...FRAME],
    plates: [
      { id: 'a', x: 4, y: 1, w: 2 },
      { id: 'b', x: 16, y: 1, w: 2 },
    ],
    gates: [
      { kind: 'door', x: 10, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 'b', when: 'pressed' },
    ],
    // Gem: behind door 1, on the way to plate b: the second past self takes it on its walk unless it sets off late.
    gem: { x: 12, y: 1 },
  },
  {
    name: 'Errands',
    hint: '',
    // Long enough that a cautious past self can wait on a for most of the loop and still leave time to get out.
    loop: 13 * 60,
    // In: a held and b free. Out: b held. One past self can do both: hold a until you're through, then cross to b.
    items: [...FRAME],
    plates: [
      { id: 'a', x: 4, y: 1, w: 2 },
      { id: 'b', x: 7, y: 1, w: 2 },
    ],
    gates: [
      { kind: 'door', x: 12, y: 1, w: 1, h: 16, plate: 'b', when: 'released' },
      { kind: 'door', x: 14, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 22, y: 1, w: 1, h: 16, plate: 'b', when: 'pressed' },
    ],
    // Gem: high in the chamber where you wait for the last door: a double jump while you wait.
    gem: { x: 18, y: 7 },
  },

  // ── Chapter 3: Timing. Moving things start over with every loop, so you and your past selves share their rhythm. ──
  {
    name: 'Ferry',
    hint: 'Everything in the room starts over with each loop.',
    loop: 16 * 60,
    // A ferry crosses a spike pit, starting from the far bank. The plate is on a perch over the pit,
    // reachable only from the ferry (it's 10 tiles from the near bank; a held jump carries about 6):
    // one loop rides out to the perch and stays, the next rides across.
    items: [...frameWithExitAt(3, 3), [0, 1, 1, 3, 2], [0, 22, 1, 9, 2], [1, 4, 1, 18, 1], [0, 14, 7, 3, 1]],
    plates: [{ id: 'a', x: 14, y: 8, w: 3 }],
    gates: [{ kind: 'door', x: 28, y: 3, w: 1, h: 14, plate: 'a', when: 'pressed' }],
    movers: [{ item: [0, 19, 2, 3, 1, -15, 0], dwell: DWELL }],
    // Gem: high above the perch, reachable only from it: in your final loop, follow your past self up off the ferry, then leap from the perch to the far bank.
    gem: { x: 15, y: 11 },
  },
  {
    name: 'Lift',
    hint: 'Some things move only while someone holds them.',
    loop: 16 * 60,
    // Thread lengths in this chapter allow a cautious past self: one that waits on a plate longer than needed,
    // or lets a saw cycle go by, still leaves a few seconds to get out.
    // The lift rises only while the plate is held; the way out is along the high shelf. The shelf starts
    // 11 tiles from the left wall: wall jumps carry about 8 tiles out, so they can't reach it.
    items: [...frameWithExitAt(12, 1, 15), [0, 12, 11, 19, 1]],
    plates: [{ id: 'a', x: 12, y: 1, w: 2 }],
    gates: [],
    movers: [{ item: [0, 8, 1, 4, 1, 0, 10], plate: 'a', when: 'pressed', dwell: DWELL }],
    // Gem: high beside the top of the lift, out of reach without it. Leap off the top for it, and drift back onto the lift.
    gem: { x: 6, y: 15 },
  },
  {
    name: 'Stillness',
    hint: 'Even a saw can be made to wait.',
    loop: 14 * 60,
    // A low tunnel with three saws dropping from slots in its roof, in step: too long to run between them.
    // They stop while the plate is held; stopped up in their slots, they let you by.
    items: [
      ...FRAME,
      [0, 8, 3, 3, 14], [0, 13, 3, 2, 14], [0, 17, 3, 2, 14], [0, 21, 3, 4, 14],
      [0, 11, 7, 2, 10], [0, 15, 7, 2, 10], [0, 19, 7, 2, 10],
    ],
    plates: [{ id: 'a', x: 4, y: 1, w: 2 }],
    gates: [],
    movers: [
      { item: [5, 11.6, 5, 0, 0, 0, -4], plate: 'a', when: 'released' },
      { item: [5, 15.6, 5, 0, 0, 0, -4], plate: 'a', when: 'released' },
      { item: [5, 19.6, 5, 0, 0, 0, -4], plate: 'a', when: 'released' },
    ],
  },
  {
    name: 'Both Hands',
    hint: '',
    loop: 18 * 60,
    // The lift (plate a) up to a shelf with a saw tunnel (plate b stops the saws). Two past selves,
    // or one that holds a while you ride up and then stops the saws. As in Lift, the shelf starts 11 tiles
    // from the wall; it's 8 tiles above the resting lift, out of a double jump's reach (about 7¼).
    items: [
      ...frameWithExitAt(10, 1, 15),
      [0, 12, 9, 19, 1],
      // The saw tunnel starts 3 tiles along the shelf: room to wait there, clear of the first saw.
      [0, 13, 12, 3, 5], [0, 18, 12, 2, 5], [0, 22, 12, 2, 5], [0, 26, 12, 4, 5],
      [0, 16, 15, 2, 2], [0, 20, 15, 2, 2], [0, 24, 15, 2, 2],
    ],
    plates: [
      { id: 'a', x: 12, y: 1, w: 2 },
      { id: 'b', x: 17, y: 1, w: 2 },
    ],
    gates: [],
    movers: [
      { item: [0, 8, 1, 4, 1, 0, 8], plate: 'a', when: 'pressed', dwell: DWELL },
      { item: [5, 16.6, 14, 0, 0, 0, -4], plate: 'b', when: 'released' },
      { item: [5, 20.6, 14, 0, 0, 0, -4], plate: 'b', when: 'released' },
      { item: [5, 24.6, 14, 0, 0, 0, -4], plate: 'b', when: 'released' },
    ],
    // Gem: high above the top of the lift: a short detour once you're up (the room is hard enough).
    gem: { x: 10, y: 15 },
  },
  {
    name: 'Crossing',
    hint: '',
    loop: 14 * 60,
    // The ferry again, now through a low tunnel with two saws in step: the ferry is too slow to slip past them.
    // The plate on the near bank stops them.
    items: [
      ...frameWithExitAt(3, 3), [0, 1, 1, 6, 2], [0, 22, 1, 9, 2], [1, 7, 1, 15, 1],
      [0, 11, 5, 1, 12], [0, 14, 5, 1, 12], [0, 17, 5, 1, 12], [0, 12, 9, 2, 8], [0, 15, 9, 2, 8],
    ],
    plates: [{ id: 'a', x: 4, y: 3, w: 2 }],
    gates: [],
    movers: [
      { item: [0, 19, 2, 3, 1, -12, 0], dwell: DWELL },
      { item: [5, 12.6, 7, 0, 0, 0, -4], plate: 'a', when: 'released' },
      { item: [5, 15.6, 7, 0, 0, 0, -4], plate: 'a', when: 'released' },
    ],
  },

  // ── Chapter 4: Consequence. Past selves break bridges and take sparks too: what must your past self *not* do? ──
  // (Anything high stays 7+ tiles from climbable walls: wall jumps climb a wall to the ceiling, and a held wall jump
  // plus a double jump carries about 4 tiles out from it.)
  {
    name: 'Crumble',
    hint: 'A floor that breaks stays broken, until time goes back.',
    loop: 12 * 60,
    // A crumbling bridge over spikes to the exit; the plate for the exit door is on this side.
    // Cross the bridge in your first loop, and your past self breaks it ahead of you.
    items: [...frameWithExitAt(5, 5), [0, 1, 1, 9, 4], [0, 22, 1, 9, 4], [1, 10, 1, 12, 1]],
    plates: [{ id: 'a', x: 4, y: 5, w: 2 }],
    gates: [{ kind: 'door', x: 27, y: 5, w: 1, h: 12, plate: 'a', when: 'pressed' }],
    bridges: [{ x: 10, y: 4, w: 12 }],
    // Gem: under the bridge, near its start, where nothing can reach but a falling floor: stand on a tile until it
    // drops with you, take the gem on the way down, and jump back up onto the tiles still standing.
    gem: { x: 11, y: 3 },
  },
  {
    name: 'Spark',
    hint: 'A spark gives one more jump, to whoever touches it first.',
    loop: 14 * 60,
    // The exit is on a high ledge, reachable only with the spark; the plate for its door is on the floor.
    items: [...frameWithExitAt(10), [0, 21, 9, 10, 1]],
    plates: [{ id: 'a', x: 6, y: 1, w: 2 }],
    gates: [{ kind: 'door', x: 26, y: 10, w: 1, h: 7, plate: 'a', when: 'pressed' }],
    sparks: [{ x: 18, y: 8 }],
    // Gem: on the plate. Beat your past self to it, then climb with the spark.
    gem: { x: 6, y: 1 },
  },
  {
    name: 'After You',
    hint: '',
    loop: 16 * 60,
    // The plate is across the bridge: your past self has to cross it, but late enough that you cross first.
    items: [...frameWithExitAt(5, 5), [0, 1, 1, 9, 4], [0, 22, 1, 9, 4], [1, 10, 1, 12, 1]],
    plates: [{ id: 'a', x: 23, y: 5, w: 2 }],
    gates: [{ kind: 'door', x: 27, y: 5, w: 1, h: 12, plate: 'a', when: 'pressed' }],
    bridges: [{ x: 10, y: 4, w: 12 }],
    // Gem: high over the middle of the bridge. Jump for it as you cross, but forward: land where you took off and the
    // tile has already gone.
    gem: { x: 16, y: 9 },
  },
  {
    name: 'Patience',
    hint: '',
    loop: 16 * 60,
    // One spark between a high perch (the plate) and a high ledge (the exit): both need it. Your past self
    // has to take it later than you will.
    items: [...frameWithExitAt(10), [0, 11, 9, 3, 1], [0, 21, 9, 10, 1]],
    plates: [{ id: 'a', x: 11, y: 10, w: 3 }],
    gates: [{ kind: 'door', x: 26, y: 10, w: 1, h: 7, plate: 'a', when: 'pressed' }],
    sparks: [{ x: 17, y: 8 }],
    // Gem: high above the exit ledge: a short detour once you're up (the spark is puzzle enough).
    gem: { x: 23, y: 15 },
  },
  {
    name: 'Last Step',
    hint: '',
    loop: 18 * 60,
    // Across the bridge is the plate; above, the exit ledge, reached only with the spark. Your past self
    // must cross late and leave the spark alone.
    items: [...frameWithExitAt(14, 5), [0, 1, 1, 7, 4], [0, 16, 1, 15, 4], [1, 8, 1, 8, 1], [0, 25, 13, 6, 1]],
    plates: [{ id: 'a', x: 17, y: 5, w: 2 }],
    gates: [{ kind: 'door', x: 28, y: 14, w: 1, h: 3, plate: 'a', when: 'pressed' }],
    bridges: [{ x: 8, y: 4, w: 8 }],
    sparks: [{ x: 22, y: 12 }], // where a double jump from the plateau peaks, like room 15's
    // Gem: high over the plateau: a double jump on the way to the spark.
    gem: { x: 18, y: 12 },
  },
  {
    name: 'Footing',
    hint: '',
    loop: 12 * 60,
    // A crumbling bridge over spikes, with a gap to jump. Door 1, where the bridge begins, is open only while
    // the plate behind you is free; door 2, partway along, only while it's held. A past self must step back
    // onto the plate after you're through door 1 and before you reach door 2, and you can't wait on the
    // bridge: arrive early and the floor falls from under you, so keep moving.
    items: [...frameWithExitAt(3, 3, 5), [0, 1, 1, 7, 2], [0, 26, 1, 5, 2], [1, 8, 1, 18, 1]],
    plates: [{ id: 'a', x: 2, y: 3, w: 2 }],
    gates: [
      { kind: 'door', x: 8, y: 3, w: 1, h: 14, plate: 'a', when: 'released' },
      { kind: 'door', x: 21, y: 3, w: 1, h: 14, plate: 'a', when: 'pressed' },
    ],
    bridges: [
      { x: 8, y: 2, w: 5 },
      { x: 15, y: 2, w: 11 },
    ],
    // Gem: high over the gap. The hop over it passes under; a double jump takes it, and you must still keep moving.
    gem: { x: 14, y: 9 },
  },

  // ── Chapter 5: Many. More past selves at once, and longer chains of help. ──
  {
    name: 'Weight',
    hint: 'Some plates need two.',
    loop: 10 * 60,
    // A heavy plate opens the exit door. Stand on it with your past self and it holds, but step off and
    // it lets go: two past selves hold it while you leave. Three loops.
    items: [...FRAME],
    plates: [{ id: 'a', x: 6, y: 1, w: 3, need: 2 }],
    gates: [{ kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' }],
    // Gem: high in the middle of the room: a double jump on the way out, while your past selves hold the door.
    gem: { x: 15, y: 9 },
  },
  {
    name: 'Three',
    hint: '',
    loop: 14 * 60,
    // The heavy plate is up on a wall shelf and opens door 1; behind it, plate b opens the exit. Two past
    // selves hold the shelf, a third holds b, and you walk out: four loops, three past selves at once.
    items: [...FRAME, [0, 1, 5, 4, 1]],
    plates: [
      { id: 'a', x: 1, y: 6, w: 3, need: 2 },
      { id: 'b', x: 16, y: 1, w: 2 },
    ],
    gates: [
      { kind: 'door', x: 12, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 'b', when: 'pressed' },
    ],
    // Gem: high above the wall shelf, out of reach from the floor: in your final loop, follow your first two past selves
    // up, double jump, then down and out through both doors.
    gem: { x: 2, y: 11 },
  },
  {
    name: 'Switch',
    hint: 'A switch flips each time anyone touches it.',
    loop: 10 * 60,
    // The switch is on the way to the plate, and the exit is open while it's on. The past self who holds
    // the plate flips it on going by; walk over it yourself and you flip it back off. Jump it.
    items: [...FRAME],
    plates: [{ id: 'a', x: 10, y: 1, w: 2 }],
    switches: [{ id: 's', x: 7, y: 1 }],
    gates: [
      { kind: 'door', x: 14, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 's', when: 'pressed' },
    ],
    // Gem: high over the switch: a plain jump over it passes under; double jump over it, and land past it, not on it.
    gem: { x: 7, y: 6 },
  },
  {
    name: 'Even',
    hint: '',
    loop: 14 * 60,
    // The switch sits in a low tunnel everyone must walk through, with no room to jump. Whoever ends up on
    // the far side has crossed it an odd number of times, so it's on only if an odd number of you go
    // through: you and the past self on the plate make two. A third has to come along. Three loops.
    items: [...FRAME, [0, 6, 3, 6, 14]],
    plates: [{ id: 'a', x: 14, y: 1, w: 2 }],
    switches: [{ id: 's', x: 8, y: 1 }],
    gates: [
      { kind: 'door', x: 18, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 24, y: 1, w: 1, h: 16, plate: 's', when: 'pressed' },
    ],
    // Gem: in the tunnel past the switch, so the first one through takes it. You must go through before both past selves.
    gem: { x: 10, y: 1 },
  },
  {
    name: 'One Thread',
    hint: 'This loom holds only one thread.',
    loop: 12 * 60,
    loom: 1,
    // Plate b, by the left wall, opens the exit door; plate a sinks a spike strip too long to jump. One past
    // self on each would make it easy, but the loom keeps only one: it must hold a while you cross the
    // spikes, then walk back to b and hold that while you reach the door.
    items: [...frameWithExitAt(1, 1, 4)],
    plates: [
      { id: 'a', x: 9, y: 1, w: 2 },
      { id: 'b', x: 1, y: 1, w: 2 },
    ],
    gates: [
      { kind: 'spikes', x: 12, y: 1, w: 10, h: 1, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 25, y: 1, w: 1, h: 16, plate: 'b', when: 'pressed' },
    ],
    // Gem: high over the middle of the spike strip: a double jump as you cross, while the spikes are down.
    gem: { x: 17, y: 7 },
  },
  {
    name: 'Many',
    hint: '',
    loop: 18 * 60,
    // Room 10's lift and shelf (the shelf starts 11 tiles from the wall: wall jumps can't reach it). The lift
    // runs only while two hold the heavy plate, which is under the shelf, past a low tunnel with a switch in
    // it (no room to jump); the door on the shelf is open while the switch is on. Both past selves on the
    // heavy plate crossed the switch, and you ride the lift without crossing it: a third past self has to
    // walk through and stay. Four loops, three past selves.
    items: [...frameWithExitAt(12, 1, 3), [0, 12, 11, 19, 1], [0, 14, 3, 5, 8]],
    plates: [{ id: 'h', x: 23, y: 1, w: 3, need: 2 }],
    switches: [{ id: 's', x: 16, y: 1 }],
    gates: [{ kind: 'door', x: 26, y: 12, w: 1, h: 5, plate: 's', when: 'pressed' }],
    movers: [{ item: [0, 8, 1, 4, 1, 0, 10], plate: 'h', when: 'pressed', dwell: DWELL }],
    // Gem: high over the shelf, near the ceiling: a jump on the way to the door (the room is hard enough).
    gem: { x: 20, y: 16 },
  },

  // ── Chapter 6: Release. Gentle rooms with long threads, while the loom holds fewer and fewer. ──
  {
    name: 'Loosening',
    hint: '',
    loop: 20 * 60,
    loom: 3,
    // Relay with a ferry, and plenty of time. Plate a opens door 1; behind it, plate c on the near bank runs
    // the ferry; across the spike pit (ten tiles, too far to jump), plate b on the far bank opens the exit.
    // One past self for each, then you ride across.
    items: [...frameWithExitAt(3), [0, 9, 1, 4, 2], [1, 13, 1, 10, 1], [0, 23, 1, 8, 2]],
    plates: [
      { id: 'a', x: 4, y: 1, w: 2 },
      { id: 'c', x: 9, y: 3, w: 2 },
      { id: 'b', x: 25, y: 3, w: 2 },
    ],
    gates: [
      { kind: 'door', x: 7, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' },
      { kind: 'door', x: 28, y: 3, w: 1, h: 14, plate: 'b', when: 'pressed' },
    ],
    movers: [{ item: [0, 13, 2, 3, 1, 7, 0], plate: 'c', when: 'pressed', dwell: DWELL }],
    // Gem: high over the middle of the spike pit: a double jump from the ferry, landing back on it.
    gem: { x: 17, y: 8 },
  },
  {
    name: 'Two Left',
    hint: '',
    loop: 20 * 60,
    loom: 2,
    // Room 10's lift and shelf (wall jumps can't reach the shelf), but the lift runs by itself: it starts at
    // the top, comes down, rests, and carries you up. On the shelf, a heavy plate by the exit door: two past
    // selves, exactly as many as the loom holds, then you.
    items: [...frameWithExitAt(12, 1, 15), [0, 12, 11, 19, 1]],
    plates: [{ id: 'h', x: 22, y: 12, w: 3, need: 2 }],
    gates: [{ kind: 'door', x: 26, y: 12, w: 1, h: 5, plate: 'h', when: 'pressed' }],
    movers: [{ item: [0, 8, 11, 4, 1, 0, -10], dwell: DWELL }],
    // Gem: under the shelf, the other way from the lift: there's time to fetch it while the lift comes down (don't jump
    // into the lift before it rests).
    gem: { x: 20, y: 1 },
  },
  {
    name: 'Last Echo',
    hint: '',
    loop: 20 * 60,
    loom: 1,
    // A wide, quiet room: one plate by the start opens the door at the far end. One past self holds it for
    // you, the last time you need your past.
    items: [...frameWithExitAt(1, 1, 6), [0, 14, 1, 4, 1]],
    plates: [{ id: 'a', x: 3, y: 1, w: 2 }],
    gates: [{ kind: 'door', x: 28, y: 1, w: 1, h: 16, plate: 'a', when: 'pressed' }],
    // Gem: on the plate again, as in room 4: one last time, take it back from your past self.
    gem: { x: 3, y: 1 },
  },
  {
    name: 'Release',
    hint: '',
    loop: 0,
    gather: true,
    // No thread, no pegs, no past selves of its own: an easy walk to the exit. On the way, the past selves
    // of every earlier room appear where they stood and gather into you.
    items: [...frameWithExitAt(1, 1, 2), [0, 14, 1, 5, 1]],
    plates: [],
    gates: [],
  },
];
