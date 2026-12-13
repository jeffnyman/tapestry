import { c } from '../core/canvas';
import { TILE } from '../map/map';
import { POINTS_PER_SECOND, type MarkKind, type Point, type Thread } from './journey';

/**
 * Draws the journey as a hanging tapestry. Each room is one row, top to bottom.
 *
 * - Every loop of time in the attempt that solved a room is its own pass of weft
 *   thread: a room solved alone is one fine thread, one solved with past selves
 *   several passes side by side.
 * - Each pass follows the route: x across the cloth, height as a ripple in the row.
 * - The row's color drifts from crimson (early) to bone (late), shifted pale for
 *   rooms that went easily and deep for rooms that were a struggle.
 * - Deaths are knots; wall-clings are vertical stitches; sparks are gold
 *   flecks; idling is a loose loop.
 * - Stretches walked with a cheat on are pale silver ghost thread. A room skipped
 *   with `onward` keeps only what was walked before the skip.
 *
 * Coordinates are world units (y-up). `rect.top` is the upper edge.
 */

export interface Rect {
  x: number;
  top: number;
  w: number;
  h: number;
}

/** Delay between successive rows starting to weave. */
const STAGGER_MS = 260;
/**
 * Time for one row to weave from start to finish follows the time spent in its room: a room passed quickly
 * weaves in a flash (FAST_ROW_MS), one you were caught in for long weaves slowly, toward SLOW_ROW_MS, so the
 * rooms that held you are still weaving after the ones below them are done.
 */
const FAST_ROW_MS = 700;
const SLOW_ROW_MS = 3800;
/** Seconds in a room at which its row is about two thirds of the way from fast to slow. */
const LINGER_SECONDS = 150;
/** Spacing of the vertical warp threads. */
const WARP_GAP = 7;
/** Most points drawn per row; long routes are thinned to this. */
const MAX_POINTS = 900;
/** How far a pass ripples up and down within its row, in row heights. */
const RIPPLE = 1.3;
/** How far apart the first and last passes in a row sit, in row heights. */
const PASS_SPREAD = 0.62;

/** Silver ghost thread for stretches walked with a cheat on: shadow, body, highlight. */
const GHOST = ['rgba(120, 132, 160, 0.35)', 'rgba(208, 216, 236, 0.62)', 'rgba(246, 248, 255, 0.85)'];
const GHOST_GLOW = 'rgba(200, 215, 255, 0.9)';

const CLOTH = '#1a1510';
const WARP = '#2b241b';
const GOLD = '#e0b84f';
/** Gem beads: icy blue-white glass. */
const ICE = { body: '#cfe6f7', rim: '#7fa6c4', glow: 'rgba(200, 230, 255, 0.9)' };
/** Every room is one screen: 32 × 18 tiles. */
const ROOM_WIDTH = 32 * TILE;
const ROOM_HEIGHT = 18 * TILE;

/**
 * Seconds spent in a room. Threads saved before time was kept (and the dev demo's) estimate it from the
 * route woven and about 20 s of retrying for each death.
 */
function secondsIn(thread: Thread): number {
  if (thread.steps !== undefined) return thread.steps / 60;
  const points = thread.segments.reduce((n, s) => n + s.length, 0);
  return points / POINTS_PER_SECOND + thread.knots.length * 20;
}

/** How long a room's row takes to weave. */
export const rowMs = (thread: Thread) => FAST_ROW_MS + (SLOW_ROW_MS - FAST_ROW_MS) * (1 - Math.exp(-secondsIn(thread) / LINGER_SECONDS));

/** Total time to weave these rows: until the last row to finish is done. */
export const weaveDuration = (threads: Thread[]) => Math.max(0, ...threads.map((t) => t.room * STAGGER_MS + rowMs(t)));

// ── Color ──────────────────────────────────────────────────────────────────

interface Hsl {
  h: number;
  s: number;
  l: number;
}

const hsl = ({ h, s, l }: Hsl, dl = 0) => `hsl(${h}, ${s}%, ${Math.min(Math.max(l + dl, 4), 94)}%)`;

/**
 * How hard a room was, 0 (effortless) to 1 (a long struggle):
 * mostly from deaths, partly from time spent.
 */
function struggle(thread: Thread, points: number): number {
  const seconds = points / POINTS_PER_SECOND;
  return 1 - Math.exp(-(thread.knots.length * 0.45 + seconds / 120));
}

/** Row color: position in the journey sets the base, struggle deepens it, ease lightens it. */
function rowColor(t: number, hardness: number): Hsl {
  const baseHue = (350 + t * 55) % 360;
  // Struggle pulls the hue back toward deep red.
  const toward = 348;
  const diff = ((toward - baseHue + 540) % 360) - 180;
  return {
    h: (baseHue + diff * hardness * 0.55 + 360) % 360,
    s: 44 - t * 24 + hardness * 26,
    l: 40 + t * 40 + 10 - hardness * 34,
  };
}

// ── Layout ─────────────────────────────────────────────────────────────────

/** A point on the cloth, stamped with its order in the route (for the reveal). */
interface Stamped extends Point {
  at: number;
}

interface Prepared {
  row: number;
  color: Hsl;
  /** One per loop, mapped to cloth coordinates and thinned. */
  passes: Stamped[][];
  passWidth: number;
  knots: Stamped[];
  marks: (Stamped & { kind: MarkKind })[];
  total: number;
  /** How long the row takes to weave. */
  ms: number;
}

function prepare(thread: Thread, rows: number, rect: Rect): Prepared {
  const row = thread.room;
  const width = ROOM_WIDTH;
  const height = ROOM_HEIGHT;
  const band = rect.h / rows;
  const centerY = rect.top - (row + 0.5) * band;

  const segments = thread.segments.filter((s) => s.length > 0);
  const count = segments.length;
  const total = segments.reduce((n, s) => n + s.length, 0);
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));

  // Each pass sits at its own height in the row; passes fan out as loops accumulate.
  const passOffset = (k: number) => (count > 1 ? (k / (count - 1) - 0.5) * band * PASS_SPREAD : 0);
  // Cumulative point index at the end of each pass, to find which pass a mark belongs to.
  const ends: number[] = [];
  segments.reduce((n, s) => (ends.push(n + s.length), n + s.length), 0);
  const passAt = (at: number) => {
    const k = ends.findIndex((end) => at <= end);
    return k === -1 ? count - 1 : k;
  };

  const toCloth = (p: Point, offset: number): Point => ({
    x: rect.x + Math.min(Math.max(p.x / width, 0), 1) * rect.w,
    y: centerY + offset + (Math.min(Math.max(p.y / height, 0), 1) - 0.5) * band * RIPPLE,
  });

  let index = 0;
  const passes = segments.map((segment, k) => {
    const out: Stamped[] = [];
    segment.forEach((p, i) => {
      if ((index + i) % step === 0 || i === segment.length - 1) {
        out.push({ ...toCloth(p, passOffset(k)), at: index + i, ghost: p.ghost });
      }
    });
    index += segment.length;
    return out;
  });

  const t = rows > 1 ? row / (rows - 1) : 0;
  return {
    row,
    color: rowColor(t, struggle(thread, total)),
    passes,
    // One loop: a fine single thread. Many: thinner passes that together fill the row.
    passWidth: band * (count <= 1 ? 0.3 : Math.max(0.15, Math.min(0.3, 0.95 / count))),
    knots: thread.knots.map((k) => ({ ...toCloth(k, passOffset(passAt(k.at))), at: k.at })),
    marks: thread.marks.map((m) => ({ ...toCloth(m, passOffset(passAt(m.at))), at: m.at, kind: m.kind })),
    total: Math.max(total, 1),
    ms: rowMs(thread),
  };
}

let cache: { key: Thread[]; rect: Rect; rows: number; prepared: Prepared[] } | undefined;

function prepareAll(threads: Thread[], rows: number, rect: Rect): Prepared[] {
  if (cache?.key === threads && cache.rect === rect && cache.rows === rows) return cache.prepared;
  const prepared = threads.map((t) => prepare(t, rows, rect));
  cache = { key: threads, rect, rows, prepared };
  return prepared;
}

// ── Drawing ────────────────────────────────────────────────────────────────

/** Stroke the revealed part of every pass, only the stretches that are (or aren't) ghost thread. */
function strokePasses(p: Prepared, revealed: number, ghost: boolean, color: string, width: number): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const pass of p.passes) {
    if (!pass[0] || pass[0].at > revealed) break;
    c.beginPath();
    let drawing = false;
    let previous: Stamped | undefined;
    for (const point of pass) {
      if (point.at > revealed) break;
      if (!!point.ghost === ghost) {
        // Start from the previous point so stretches join without a gap.
        if (!drawing) {
          const from = previous ?? point;
          c.moveTo(from.x, from.y);
          drawing = true;
        }
        c.lineTo(point.x, point.y);
      } else if (drawing) {
        c.lineTo(point.x, point.y);
        drawing = false;
      }
      previous = point;
    }
    c.stroke();
  }
}

function drawKnot(k: Point, band: number, color: Hsl): void {
  const r = Math.max(2.5, band * 0.3);
  c.fillStyle = hsl(color, -18);
  c.strokeStyle = hsl(color, 12);
  c.lineWidth = 1;
  // A few frayed strands.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + k.x;
    c.beginPath();
    c.moveTo(k.x, k.y);
    c.lineTo(k.x + Math.cos(a) * r * 2.1, k.y + Math.sin(a) * r * 2.1);
    c.stroke();
  }
  c.beginPath();
  c.arc(k.x, k.y, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** Vertical satin stitches where the wraith clung to a wall. */
function drawCling(m: Point, band: number, color: Hsl): void {
  c.strokeStyle = hsl(color, 9);
  c.lineWidth = 1.3;
  c.lineCap = 'round';
  for (const dx of [-1.4, 1.4]) {
    c.beginPath();
    c.moveTo(m.x + dx, m.y - band * 0.5);
    c.lineTo(m.x + dx, m.y + band * 0.5);
    c.stroke();
  }
}

/** A small glass bead, sewn on where you took the room's gem. */
function drawGem(m: Point, band: number): void {
  const r = Math.max(3, band * 0.34);
  c.save();
  c.shadowColor = ICE.glow;
  c.shadowBlur = 8;
  c.fillStyle = ICE.body;
  c.strokeStyle = ICE.rim;
  c.lineWidth = 1;
  c.beginPath();
  c.arc(m.x, m.y, r, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  c.stroke();
  // The thread through the bead, and a glint (y-up: the glint sits upper left).
  c.strokeStyle = ICE.rim;
  c.beginPath();
  c.moveTo(m.x - r * 0.35, m.y);
  c.lineTo(m.x + r * 0.35, m.y);
  c.stroke();
  c.fillStyle = 'rgba(255, 255, 255, 0.9)';
  c.beginPath();
  c.arc(m.x - r * 0.38, m.y + r * 0.38, r * 0.24, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** A small gold fleck where a spark was taken. */
function drawPower(m: Point, band: number): void {
  const r = Math.max(2.5, band * 0.28);
  c.save();
  c.shadowColor = GOLD;
  c.shadowBlur = 6;
  c.fillStyle = GOLD;
  c.beginPath();
  c.moveTo(m.x, m.y + r);
  c.lineTo(m.x + r * 0.7, m.y);
  c.lineTo(m.x, m.y - r);
  c.lineTo(m.x - r * 0.7, m.y);
  c.closePath();
  c.fill();
  c.restore();
}

/** A loose loop where the wraith stood idle long enough to sit or dance. */
function drawIdle(m: Point, band: number, color: Hsl): void {
  c.strokeStyle = hsl(color, 16);
  c.lineWidth = 1.2;
  c.beginPath();
  c.ellipse(m.x, m.y + band * 0.35, band * 0.32, band * 0.42, 0.3, 0, Math.PI * 2);
  c.stroke();
}

/** The rod the tapestry hangs from, and the fringe along its lower edge. */
function drawHanging(rect: Rect): void {
  const rodY = rect.top + 8;
  c.fillStyle = '#4a3b29';
  c.fillRect(rect.x - 24, rodY - 4, rect.w + 48, 8);
  c.beginPath();
  c.arc(rect.x - 24, rodY, 7, 0, Math.PI * 2);
  c.arc(rect.x + rect.w + 24, rodY, 7, 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = WARP;
  c.lineWidth = 2;
  const bottom = rect.top - rect.h;
  for (let x = rect.x + 3; x < rect.x + rect.w; x += WARP_GAP) {
    const len = 10 + ((x * 7) % 5);
    c.beginPath();
    c.moveTo(x, bottom);
    c.lineTo(x + 1, bottom - len);
    c.stroke();
  }
}

/** How much of a row's route is woven at `elapsed` ms, in route points. Rows start one after another, top down. */
function revealedAt(p: Prepared, elapsed: number): number {
  const local = elapsed - p.row * STAGGER_MS;
  if (local <= 0) return -1;
  const progress = Math.min(local / p.ms, 1);
  return (1 - (1 - progress) ** 2) * p.total;
}

/**
 * @param rows number of rows (rooms) the cloth is divided into
 * @param elapsed ms since weaving began; negative = not started
 * @param clothAlpha fade for the whole hanging
 */
export function renderTapestry(threads: Thread[], rows: number, rect: Rect, elapsed: number, clothAlpha: number): void {
  const band = rect.h / rows;
  const prepared = prepareAll(threads, rows, rect);
  const revealed = prepared.map((p) => revealedAt(p, elapsed));

  c.save();
  c.globalAlpha = clothAlpha;
  drawHanging(rect);

  c.fillStyle = CLOTH;
  c.fillRect(rect.x, rect.top - rect.h, rect.w, rect.h);

  c.save();
  c.beginPath();
  c.rect(rect.x, rect.top - rect.h, rect.w, rect.h);
  c.clip();

  // Warp: faint vertical threads under everything.
  c.fillStyle = WARP;
  for (let x = rect.x + 3; x < rect.x + rect.w; x += WARP_GAP) c.fillRect(x, rect.top - rect.h, 2, rect.h);

  // Weft: every loop of every room, woven in the order it was played.
  prepared.forEach((p, i) => {
    if (revealed[i] < 0) return;
    const w = p.passWidth;
    strokePasses(p, revealed[i], false, hsl(p.color, -20), w * 1.5);
    strokePasses(p, revealed[i], false, hsl(p.color), w);
    strokePasses(p, revealed[i], false, hsl(p.color, 14), w * 0.3);
    // Ghost thread glows faintly so it reads as silver even against pale rows.
    c.save();
    c.shadowColor = GHOST_GLOW;
    c.shadowBlur = 6;
    strokePasses(p, revealed[i], true, GHOST[0], w * 1.6);
    strokePasses(p, revealed[i], true, GHOST[1], w * 1.1);
    c.restore();
    strokePasses(p, revealed[i], true, GHOST[2], w * 0.35);
  });

  // Over-under: warp passes over the weft at alternating crossings, giving the weave texture.
  c.fillStyle = WARP;
  c.globalAlpha = clothAlpha * 0.85;
  for (let row = 0; row < rows; row++) {
    const y = rect.top - (row + 1) * band;
    let col = 0;
    for (let x = rect.x + 3; x < rect.x + rect.w; x += WARP_GAP, col++) {
      if ((col + row) % 2 === 0) c.fillRect(x, y + band * 0.15, 2, band * 0.7);
    }
  }
  c.globalAlpha = clothAlpha;

  // Embroidery, added once the weave reaches each moment.
  prepared.forEach((p, i) => {
    for (const m of p.marks) {
      if (m.at > revealed[i]) continue;
      if (m.kind === 'cling') drawCling(m, band, p.color);
      else if (m.kind === 'power') drawPower(m, band);
      else if (m.kind === 'idle') drawIdle(m, band, p.color);
    }
    for (const k of p.knots) if (k.at <= revealed[i]) drawKnot(k, band, p.color);
    // Beads last, so they sit on top of everything.
    for (const m of p.marks) if (m.kind === 'gem' && m.at <= revealed[i]) drawGem(m, band);
  });

  c.restore();

  // Border.
  c.strokeStyle = '#3a3024';
  c.lineWidth = 3;
  c.strokeRect(rect.x, rect.top - rect.h, rect.w, rect.h);
  c.restore();
}
