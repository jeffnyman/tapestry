import { ROOMS } from '../echo/rooms';
import { BlockType } from '../map/blocks';
import { TILE } from '../map/map';
import type { Mark, Point, Thread } from './journey';

/**
 * Dev only: plausible made-up routes for rooms that weren't actually played,
 * so the ending can be previewed with `?room=19`. Add `&run=clean` or
 * `&run=struggle` to preview those kinds of player; the default is a mix.
 * Add `&cheats` to include stretches of ghost thread and a couple of skipped rooms.
 */

/** With `&cheats`: rooms partly floated through, and rooms skipped with `onward`. */
const GHOST_ROOMS = new Set([2, 6, 13]);
const SKIPPED_ROOMS = new Set([8, 15]);
const WIDTH = 32 * TILE;
const HEIGHT = 18 * TILE;

export type DemoRun = 'mixed' | 'clean' | 'struggle';

interface Profile {
  /** Chance of dying on each attempt. */
  deathChance: number;
  maxDeaths: number;
  /** Chance per step of hesitating or stepping back. */
  dither: number;
  /** Chance per step of starting a wall climb. */
  climbChance: number;
  idleChance: number;
  /** Chance of leaving a room holding its gem. */
  gemChance: number;
}

const PROFILES: Record<Exclude<DemoRun, 'mixed'>, Profile> = {
  clean: { deathChance: 0.12, maxDeaths: 1, dither: 0.02, climbChance: 0.006, idleChance: 0, gemChance: 0.9 },
  struggle: { deathChance: 0.88, maxDeaths: 9, dither: 0.2, climbChance: 0.018, idleChance: 0.4, gemChance: 0.15 },
};

/** Mixed: rough early on, a hard patch in the middle, easing toward the end. */
function mixedProfile(room: number, rows: number): Profile {
  const t = room / (rows - 1);
  const hardness = Math.max(0, 0.75 - t * 0.55) + Math.exp(-((t - 0.65) ** 2) / 0.008) * 0.6;
  const h = Math.min(hardness, 1);
  return {
    deathChance: 0.15 + h * 0.7,
    maxDeaths: Math.round(1 + h * 7),
    dither: 0.03 + h * 0.15,
    climbChance: 0.006 + h * 0.012,
    idleChance: h * 0.25,
    gemChance: 0.7 - h * 0.5,
  };
}

/** Small seeded PRNG (mulberry32) so the demo looks the same every time. */
function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const itemY = (room: number, type: number) => (ROOMS[room].items.find((i) => i[0] === type)?.[2] ?? 0) * TILE;

/** One loop from the start, ending at `toX` (where the loop ran out, or a death) or past the exit. Adds marks as it goes. */
function attempt(room: number, toX: number, profile: Profile, random: () => number, marks: Mark[], offset: number): Point[] {
  const width = WIDTH;
  const height = HEIGHT;
  const startY = itemY(room, BlockType.start);
  const endY = itemY(room, BlockType.exit);
  const powers = (ROOMS[room].sparks ?? []).map((s) => ({ x: s.x * TILE, y: s.y * TILE }));
  const points: Point[] = [];
  let x = 0;
  let ground = startY;
  let jump = 0;
  let jumpLength = 1;
  let climb = 0;

  while (x < toX && points.length < 4000) {
    const progress = x / width;
    if (random() < 0.04) ground = Math.max(0, startY + (endY - startY) * progress + (random() - 0.5) * height * 0.4);

    if (climb > 0) {
      climb--;
      ground = Math.min(height, ground + 10);
      if (climb % 9 === 0) marks.push({ kind: 'cling', x, y: ground, at: offset + points.length });
    } else if (jump === 0 && random() < 0.08) {
      jumpLength = 12 + Math.floor(random() * 10);
      jump = jumpLength;
    } else if (random() < profile.climbChance) {
      climb = 6 + Math.floor(random() * 14);
    }

    let y = ground;
    if (jump > 0) {
      y = ground + Math.sin((1 - jump / jumpLength) * Math.PI) * (120 + random() * 40);
      jump--;
    }

    const r = random();
    x = Math.max(0, x + (r < profile.dither * 0.5 ? -12 : r < profile.dither ? 0 : 12));
    points.push({ x, y });

    for (const p of powers) {
      if (Math.abs(p.x - x) < 6 && !marks.some((m) => m.kind === 'power' && m.x === p.x && m.at >= offset)) {
        marks.push({ kind: 'power', x: p.x, y: p.y, at: offset + points.length });
      }
    }
    if (random() < profile.idleChance / 400) marks.push({ kind: 'idle', x, y, at: offset + points.length });
  }
  return points;
}

function demoThread(room: number, rows: number, run: DemoRun, withCheats: boolean): Thread {
  const random = rng(room * 9973 + (run === 'clean' ? 1 : run === 'struggle' ? 2 : 17));
  const profile = run === 'mixed' ? mixedProfile(room, rows) : PROFILES[run];
  const thread: Thread = { room, segments: [], knots: [], marks: [], skipped: false };

  if (withCheats && SKIPPED_ROOMS.has(room)) {
    // Tried a little, then skipped.
    thread.segments.push(attempt(room, WIDTH * (0.2 + random() * 0.3), profile, random, thread.marks, 0));
    thread.skipped = true;
    return thread;
  }

  // Deaths: each one a knot (the loop it ended didn't happen, so it isn't woven).
  for (let d = 0; d < profile.maxDeaths && random() < profile.deathChance; d++) {
    const lost = attempt(room, WIDTH * (0.1 + random() * 0.8), profile, random, [], 0);
    const last = lost[lost.length - 1];
    thread.knots.push({ x: last.x, y: last.y, at: 0 });
  }

  // The loops that solved it: earlier ones (the past selves) end partway, the last reaches the exit.
  const loops = ROOMS[room].loop === 0 ? 1 : 1 + Math.floor(random() * 3);
  let count = 0;
  for (let k = 0; k < loops; k++) {
    const last = k === loops - 1;
    const segment = attempt(room, last ? WIDTH + 40 : WIDTH * (0.3 + random() * 0.5), profile, random, thread.marks, count);
    if (last && withCheats && GHOST_ROOMS.has(room)) {
      // Floated through the middle stretch.
      for (let i = Math.floor(segment.length * 0.3); i < Math.floor(segment.length * 0.75); i++) segment[i] = { ...segment[i], ghost: true };
    }
    thread.segments.push(segment);
    count += segment.length;
  }
  // The gem, for players who go after it: a bead where it hangs.
  const gem = ROOMS[room].gem;
  if (gem && random() < profile.gemChance) thread.marks.push({ kind: 'gem', x: gem.x * TILE + 20, y: gem.y * TILE + 20, at: count - 1 });
  return thread;
}

/** Return `threads` with made-up ones added for any of the first `rows` rooms not played. */
export function fillWithDemo(threads: Thread[], rows: number, run: DemoRun = 'mixed', withCheats = false): Thread[] {
  const played = new Set(threads.map((t) => t.room));
  const filled = [...threads];
  for (let room = 0; room < rows; room++) if (!played.has(room)) filled.push(demoThread(room, rows, run, withCheats));
  return filled.sort((a, b) => a.room - b.room);
}
