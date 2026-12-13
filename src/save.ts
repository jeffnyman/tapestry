import type { Look } from './character/animations';
import { V } from './core/vector';
import { echoRoom } from './echo/echo';
import { journey, type Mark, type Thread } from './weave/journey';

/**
 * The journey so far, kept in the browser between visits: which room you're on, the thread woven for each room
 * behind you (for the ending's tapestry), and where each room's past selves stood when you left (for the last
 * room's homecoming). It's saved each time you go through an exit, so a refresh or a closed tab puts you back at
 * the start of the room you were in. Progress inside a room isn't kept: its loops start again.
 *
 * Not loaded or saved when the address names a room (?room=N, for development and the room checks).
 */

const KEY = 'tapestry.journey';
const VERSION = 1;

/** A pass of thread, stored compactly: x, y pairs rounded to whole pixels, and which points were ghost thread. */
interface SavedSegment {
  p: number[];
  g?: number[];
}

interface SavedThread {
  room: number;
  segments: SavedSegment[];
  knots: Thread['knots'];
  marks: Mark[];
  skipped: boolean;
  steps?: number;
}

interface Saved {
  v: number;
  /** The room to go back to (0-based; the number of rooms means the ending). */
  room: number;
  threads: SavedThread[];
  leftBehind: [number, { x: number; y: number; look: Look }[]][];
}

/** Saving and loading are off when the address picks a room. */
const enabled = !new URLSearchParams(location.search).has('room');

const round = (n: number) => Math.round(n);

/** Keep every `every`th point of a pass (and its last), to fit a very long journey into storage. */
function packSegment(points: Thread['segments'][number], every: number): SavedSegment {
  const p: number[] = [];
  const g: number[] = [];
  points.forEach((pt, i) => {
    if (i % every !== 0 && i !== points.length - 1) return;
    if (pt.ghost) g.push(p.length / 2);
    p.push(round(pt.x), round(pt.y));
  });
  return g.length ? { p, g } : { p };
}

function pack(room: number, every: number): Saved {
  return {
    v: VERSION,
    room,
    threads: journey.threads().map((t) => ({
      room: t.room,
      segments: t.segments.map((s) => packSegment(s, every)),
      knots: t.knots.map((k) => ({ x: round(k.x), y: round(k.y), at: Math.round(k.at / every) })),
      marks: t.marks.map((m) => ({ kind: m.kind, x: round(m.x), y: round(m.y), at: Math.round(m.at / every) })),
      skipped: t.skipped,
      steps: t.steps,
    })),
    leftBehind: echoRoom.leftBehind().map(([r, selves]) => [r, selves.map((s) => ({ x: round(s.at.x), y: round(s.at.y), look: s.look }))]),
  };
}

function unpack(saved: Saved): void {
  journey.restore(
    saved.threads.map((t) => ({
      room: t.room,
      segments: t.segments.map((s) => {
        const ghost = new Set(s.g ?? []);
        const points: Thread['segments'][number] = [];
        for (let i = 0; i < s.p.length; i += 2) points.push(ghost.has(i / 2) ? { x: s.p[i], y: s.p[i + 1], ghost: true } : { x: s.p[i], y: s.p[i + 1] });
        return points;
      }),
      knots: t.knots,
      marks: t.marks,
      skipped: t.skipped,
      steps: t.steps,
    })),
  );
  echoRoom.resume(
    saved.leftBehind.map(([r, selves]) => [r, selves.map((s) => ({ at: new V(s.x, s.y), look: s.look }))]),
    saved.room,
  );
}

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (saved?.v !== VERSION || !Number.isInteger(saved.room) || saved.room < 1 || !Array.isArray(saved.threads)) return null;
    return saved;
  } catch {
    return null; // unreadable (storage blocked, or a damaged save): start a new journey
  }
}

export const progress = {
  /** On loading the page: go back to the room you were in, with everything woven so far. Returns that room (0-based), or null for a new journey. */
  load(): number | null {
    if (!enabled) return null;
    const saved = read();
    if (!saved) return null;
    unpack(saved);
    return saved.room;
  },

  /** After going through an exit: remember the room you're now in. */
  save(): void {
    if (!enabled) return;
    const room = echoRoom.index();
    // A long, wandering journey can outgrow the browser's storage: thin the threads until it fits.
    for (const every of [1, 2, 4, 8]) {
      try {
        localStorage.setItem(KEY, JSON.stringify(pack(room, every)));
        return;
      } catch {
        // too big (or storage unavailable): try thinner
      }
    }
  },

  /** Begin again: forget the saved journey, and everything woven, and go back to the first room. */
  forget(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // storage unavailable: nothing was saved
    }
    journey.restore([]);
    echoRoom.resume([], 0);
  },
};
