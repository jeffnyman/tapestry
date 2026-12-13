import { colors } from '../core/colors';
import { ROOMS } from '../echo/rooms';

/**
 * The colour of the in-between place, changing across the journey:
 * dusky rose-ash early on, a cold grey-violet low point in the middle,
 * a mauve turn and then a pale light that is half sunrise, half sunset: cool
 * periwinkle above, warm peach-rose at the horizon, before the ending.
 *
 * Everything stays in the middle values, as if seen through mist. Platforms
 * are darker but not black, hazards are the darkest shapes, and the wraith
 * stays the brightest thing on screen.
 */

interface Key {
  t: number;
  /** Hue at the horizon (and of the ground), unwrapped so it can be interpolated (380 = 20). */
  h: number;
  /** Hue at the top of the sky. */
  ht: number;
  /** Sky saturation and lightness, at the top and at the haze below. */
  s: number;
  top: number;
  bottom: number;
  /** Platform lightness. */
  ground: number;
}

const KEYS: Key[] = [
  { t: 0, h: 350, ht: 345, s: 16, top: 16, bottom: 38, ground: 11 },
  { t: 0.5, h: 252, ht: 250, s: 12, top: 13, bottom: 32, ground: 10 },
  { t: 0.75, h: 318, ht: 290, s: 14, top: 21, bottom: 43, ground: 14 },
  { t: 1, h: 378, ht: 238, s: 24, top: 38, bottom: 62, ground: 20 },
];

export interface Palette {
  hue: number;
  skyTop: string;
  skyBottom: string;
  /** Mist, warp thread and mote colours as [h, s, l], for use with any alpha. */
  mist: [number, number, number];
  thread: [number, number, number];
  mote: [number, number, number];
  platform: string;
  edge: string;
  hazard: string;
  mechanics: string;
}

export const hsla = ([h, s, l]: [number, number, number], a: number) => `hsla(${h}, ${s}%, ${l}%, ${a})`;

function interpolate(t: number): Key {
  const i = Math.max(0, KEYS.findIndex((k) => k.t >= t) - 1);
  const a = KEYS[i];
  const b = KEYS[Math.min(i + 1, KEYS.length - 1)];
  const f = b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const lerp = (x: number, y: number) => x + (y - x) * f;
  return { t, h: lerp(a.h, b.h), ht: lerp(a.ht, b.ht), s: lerp(a.s, b.s), top: lerp(a.top, b.top), bottom: lerp(a.bottom, b.bottom), ground: lerp(a.ground, b.ground) };
}

/** Palette for a room (0-based): the first room is dusky rose, the last the pale light. The ending (ROOMS.length) uses the last. */
export function paletteFor(room: number): Palette {
  const k = interpolate(Math.min(1, room / (ROOMS.length - 1)));
  const h = Math.round(k.h % 360);
  const ht = Math.round(k.ht % 360);
  const g = k.ground;
  return {
    hue: h,
    skyTop: `hsl(${ht}, ${k.s}%, ${k.top}%)`,
    skyBottom: `hsl(${h}, ${k.s + 4}%, ${k.bottom}%)`,
    mist: [h, k.s + 6, k.bottom + 14],
    // The threads come down from the upper sky, so they share its hue.
    thread: [ht, 16, Math.min(86, k.bottom + 34)],
    mote: [h, 22, 88],
    platform: `hsl(${h}, 10%, ${g}%)`,
    edge: `hsla(${h}, 22%, ${k.bottom + 18}%, 0.55)`,
    hazard: `hsl(${h}, 10%, 4%)`,
    mechanics: `hsl(${h}, 14%, ${g + 20}%)`,
  };
}

let applied = -1;

/** Recolour the shared block colours for this room (cheap; only does work on a change). */
export function applyPalette(room: number): void {
  if (room === applied) return;
  applied = room;
  const p = paletteFor(room);
  Object.assign(colors, {
    black: p.platform,
    hazard: p.hazard,
    mechanics: p.mechanics,
    edge: p.edge,
  });
}
