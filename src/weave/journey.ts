import type { V } from '../core/vector';

/**
 * Records the wraith's route through each room, so the ending can weave it into the tapestry: one row
 * per room. Each loop of time is its own pass of thread, so a room solved with past selves weaves as
 * several passes side by side. Only the attempt that solved the room is kept: starting the room over (R)
 * unpicks its passes, and a loop cut short by dying didn't happen. Every death stays, as a knot.
 *
 * Positions are world coordinates (y-up) of the character's bottom-left corner.
 */

export interface Point {
  x: number;
  y: number;
  /** Recorded while a cheat was on; woven in silver ghost thread. */
  ghost?: boolean;
}

export interface Knot extends Point {
  /** How many route points had been recorded in this room when it was tied (when to show it while weaving). */
  at: number;
}

/** Notable moments, embroidered onto the thread. */
export type MarkKind = 'cling' | 'power' | 'idle' | 'gem';

export interface Mark extends Knot {
  kind: MarkKind;
}

export interface Thread {
  /** 0-based room index. */
  room: number;
  /** One per loop of time. */
  segments: Point[][];
  /** Where the wraith died. */
  knots: Knot[];
  /** Wall-clings, sparks taken, idle moments, and the gem if you left with it. */
  marks: Mark[];
  /** Skipped with the `onward` cheat. */
  skipped: boolean;
  /**
   * Game steps (60 a second) spent playing the room, every attempt counted: loops, deaths and starting over
   * (not time reading a passage). Sets how slowly its row weaves. Missing in threads saved before it existed.
   */
  steps?: number;
}

/** Record one point per this many updates (60 / 3 = 20 points per second). */
const SAMPLE_EVERY = 3;
export const POINTS_PER_SECOND = 60 / SAMPLE_EVERY;
/** Marks of the same kind closer than this (px) are merged, so a long climb is a stitch or two, not dozens. */
const MARK_SPACING: Record<MarkKind, number> = { cling: 90, power: 30, idle: 30, gem: 0 };

const threads = new Map<number, Thread>();
let room = 0;
/** The stretch being recorded now (null between stretches). */
let segment: Point[] | null = null;
/** The stretch recorded in this loop, kept after a death so the loop can be unpicked. */
let loopSegment: Point[] | null = null;
let tick = 0;

function thread(): Thread {
  let t = threads.get(room);
  if (!t) {
    t = { room, segments: [], knots: [], marks: [], skipped: false };
    threads.set(room, t);
  }
  return t;
}

const pointCount = (t: Thread) => t.segments.reduce((n, s) => n + s.length, 0);

export const journey = {
  /** A room begins (or begins again from scratch): what was woven for it before is unpicked, but its knots and time spent stay. */
  enter(index: number): void {
    room = index;
    const t = thread();
    t.segments = [];
    t.marks = [];
    for (const k of t.knots) k.at = 0;
    segment = loopSegment = null;
  },

  /** Call every update while the wraith is alive and playing. */
  record(position: V, ghost = false): void {
    if (tick++ % SAMPLE_EVERY !== 0) return;
    if (!segment) {
      segment = loopSegment = [];
      thread().segments.push(segment);
    }
    segment.push(ghost ? { x: position.x, y: position.y, ghost } : { x: position.x, y: position.y });
  },

  /** Call every update spent playing the room (dying and coming back included): time spent, for the weave. */
  spend(): void {
    const t = thread();
    t.steps = (t.steps ?? 0) + 1;
  },

  /** The room was skipped with `onward`: its row keeps only what was walked before. */
  skip(): void {
    thread().skipped = true;
    segment = null;
  },

  death(position: V): void {
    const t = thread();
    t.knots.push({ x: position.x, y: position.y, at: pointCount(t) });
    segment = null;
  },

  /** The loop restarts after a death: it didn't happen, so its pass (and what was stitched on it) is unpicked. */
  undoLoop(): void {
    const t = thread();
    if (loopSegment) t.segments = t.segments.filter((s) => s !== loopSegment);
    const count = pointCount(t);
    t.marks = t.marks.filter((m) => m.at <= count);
    for (const k of t.knots) k.at = Math.min(k.at, count);
    segment = loopSegment = null;
  },

  mark(kind: MarkKind, position: V): void {
    const t = thread();
    const last = t.marks.findLast((m) => m.kind === kind);
    if (last && Math.hypot(last.x - position.x, last.y - position.y) < MARK_SPACING[kind]) return;
    t.marks.push({ kind, x: position.x, y: position.y, at: pointCount(t) });
  },

  /** End the current stretch (time looped, or the wraith came back after dying). */
  breakSegment(): void {
    segment = loopSegment = null;
    tick = 0;
  },

  /** How many route points this room's thread has so far. */
  points: (): number => pointCount(thread()),
  /** You left the room holding its gem (taken at `position`, when the thread had `at` points): sew on a bead. */
  gem(position: V, at: number): void {
    thread().marks.push({ kind: 'gem', x: position.x, y: position.y, at: Math.min(at, pointCount(thread())) });
  },
  /** All recorded threads, in room order. */
  threads(): Thread[] {
    return [...threads.values()].sort((a, b) => a.room - b.room);
  },
  /** Put back threads saved on an earlier visit (or none, for a new journey). */
  restore(saved: Thread[]): void {
    threads.clear();
    for (const t of saved) threads.set(t.room, t);
    segment = loopSegment = null;
  },
};
