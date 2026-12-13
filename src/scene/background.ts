import { c } from '../core/canvas';
import { gc } from '../core/config';
import { hsla, paletteFor, type Palette } from './palette';

/**
 * The in-between place, back to front:
 * 1. a sky wash with no visible source of light,
 * 2. warp threads hanging from somewhere far above, fading into the haze,
 * 3. drifting bands of mist at two depths,
 * 4. pale motes rising slowly through still air.
 * Each layer moves with its own parallax. Screen space is y-up (the canvas is flipped).
 */

// ── Small helpers ──────────────────────────────────────────────────────────

/** Stable pseudo-random value in [0, 1) for an integer (so threads don't change as they scroll). */
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

// ── Per-room state ─────────────────────────────────────────────────────────

let builtFor = -1;
let palette: Palette;
let sky: CanvasGradient;
let mist: HTMLCanvasElement;

const MIST_W = 1600;
const MIST_H = 360;

/** A seamless horizontal band of soft blobs, drawn once per room in that room's mist colour. */
function buildMist(p: Palette): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MIST_W;
  canvas.height = MIST_H;
  const m = canvas.getContext('2d')!;
  for (let i = 0; i < 70; i++) {
    const x = hash(i * 3 + 1) * MIST_W;
    // Denser through the middle of the band.
    const y = MIST_H / 2 + (hash(i * 3 + 2) - 0.5) * (hash(i * 3 + 3) * MIST_H * 0.6);
    // Kept inside the band so no blob is cut off by its edges.
    const r = Math.min(60 + hash(i * 7 + 5) * 140, y - 2, MIST_H - y - 2);
    for (const dx of [-MIST_W, 0, MIST_W]) {
      const g = m.createRadialGradient(x + dx, y, 0, x + dx, y, r);
      g.addColorStop(0, hsla(p.mist, 0.085));
      g.addColorStop(1, hsla(p.mist, 0));
      m.fillStyle = g;
      m.fillRect(x + dx - r, y - r, r * 2, r * 2);
    }
  }
  return canvas;
}

function build(room: number): void {
  builtFor = room;
  palette = paletteFor(room);
  // y-up: stop 0 is the bottom of the screen (the haze), stop 1 the top.
  sky = c.createLinearGradient(0, 0, 0, gc.res.y);
  sky.addColorStop(0, palette.skyBottom);
  sky.addColorStop(1, palette.skyTop);
  mist = buildMist(palette);
}

// ── Layers ─────────────────────────────────────────────────────────────────

interface ThreadLayer {
  parallax: number;
  spacing: number;
  alpha: number;
  width: number;
  seed: number;
}

const THREAD_LAYERS: ThreadLayer[] = [
  { parallax: 0.15, spacing: 42, alpha: 0.16, width: 0.8, seed: 101 },
  { parallax: 0.35, spacing: 84, alpha: 0.26, width: 1.2, seed: 707 },
  // Nearest: few, heavier, swinging lower, in front of all the mist.
  { parallax: 0.6, spacing: 170, alpha: 0.32, width: 1.8, seed: 313 },
];

function renderThreads(layer: ThreadLayer, time: number, cam: { x: number; y: number }): void {
  const { res } = gc;
  const shift = cam.x * layer.parallax;
  const lift = cam.y * layer.parallax * 0.5;
  const first = Math.floor((shift - 40) / layer.spacing);
  const last = Math.ceil((shift + res.x + 40) / layer.spacing);
  c.lineCap = 'round';

  for (let i = first; i <= last; i++) {
    const r1 = hash(i + layer.seed);
    const r2 = hash(i * 31 + layer.seed);
    // Some places have no thread; the gaps keep it from reading as a grid.
    if (r1 < 0.22) continue;
    const x = i * layer.spacing + (r2 - 0.5) * layer.spacing * 0.6 - shift;
    const end = res.y * (0.1 + r2 * 0.45) - lift;
    const sway = Math.sin(time * (0.25 + r1 * 0.2) + i) * (6 + r1 * 8);

    const g = c.createLinearGradient(0, res.y, 0, end);
    g.addColorStop(0, hsla(palette.thread, layer.alpha * (0.6 + r1 * 0.4)));
    g.addColorStop(1, hsla(palette.thread, 0));
    c.strokeStyle = g;
    c.lineWidth = layer.width;
    c.beginPath();
    c.moveTo(x, res.y + 10);
    // The free end swings the most.
    c.quadraticCurveTo(x + sway * 0.3, (res.y + end) / 2, x + sway, end);
    c.stroke();
  }
}

interface MistLayer {
  /** Screen height of the band's middle, before parallax. */
  y: number;
  scale: number;
  parallax: number;
  /** Drift in px/s. */
  drift: number;
  alpha: number;
}

const MIST_LAYERS: MistLayer[] = [
  { y: 470, scale: 1.5, parallax: 0.2, drift: 5, alpha: 0.8 },
  { y: 150, scale: 1, parallax: 0.55, drift: 11, alpha: 1 },
];

function renderMist(layer: MistLayer, time: number, cam: { x: number; y: number }): void {
  const w = MIST_W * layer.scale;
  const h = MIST_H * layer.scale;
  const offset = mod(cam.x * layer.parallax + time * layer.drift, w);
  const y = layer.y - h / 2 - cam.y * layer.parallax * 0.4;
  c.globalAlpha = layer.alpha;
  for (let x = -offset; x < gc.res.x; x += w) c.drawImage(mist, x, y, w, h);
  c.globalAlpha = 1;
}

const MOTES = Array.from({ length: 38 }, (_, i) => ({
  u: hash(i * 5 + 11),
  v: hash(i * 5 + 12),
  rise: 5 + hash(i * 5 + 13) * 10,
  size: 0.7 + hash(i * 5 + 14) * 1.5,
  phase: hash(i * 5 + 15) * Math.PI * 2,
  depth: 0.4 + hash(i * 5 + 16) * 0.5,
}));

function renderMotes(time: number, cam: { x: number; y: number }): void {
  const W = gc.res.x + 60;
  const H = gc.res.y + 60;
  for (const m of MOTES) {
    const x = mod(m.u * W - cam.x * m.depth + Math.sin(time * 0.4 + m.phase) * 14, W) - 30;
    const y = mod(m.v * H + time * m.rise - cam.y * m.depth, H) - 30;
    const flicker = 0.5 + 0.5 * Math.sin(time * 0.9 + m.phase * 3);
    c.fillStyle = hsla(palette.mote, (0.12 + 0.22 * flicker) * m.depth);
    c.beginPath();
    c.arc(x, y, m.size, 0, Math.PI * 2);
    c.fill();
  }
}

// ── Public ─────────────────────────────────────────────────────────────────

export const background = {
  /** Draw the whole backdrop for a room (0-based), in screen space. */
  render(room: number): void {
    if (room !== builtFor) build(room);

    const time = performance.now() / 1000;
    // Every room fits one screen, so the view never moves; the layers still take a view offset for parallax.
    const cam = { x: 0, y: 0 };

    c.save();
    c.fillStyle = sky;
    c.fillRect(0, 0, gc.res.x, gc.res.y);
    renderThreads(THREAD_LAYERS[0], time, cam);
    renderMist(MIST_LAYERS[0], time, cam);
    renderThreads(THREAD_LAYERS[1], time, cam);
    renderMist(MIST_LAYERS[1], time, cam);
    renderThreads(THREAD_LAYERS[2], time, cam);
    renderMotes(time, cam);
    c.restore();
  },
};
