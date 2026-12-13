import { character } from '../character/character';
import { c } from '../core/canvas';
import { gc } from '../core/config';
import { ROOMS } from '../echo/rooms';
import { fillWithDemo } from '../weave/demo';
import { journey, type Thread } from '../weave/journey';
import { renderEpigraph } from './epigraph';
import { renderTapestry, weaveDuration, type Rect } from '../weave/tapestry';

/**
 * The ending: the wraith's route through every room is woven into a tapestry,
 * then the closing words appear and the wraith is released.
 */

/** One row per room. */
const ROWS = ROOMS.length;
const RECT: Rect = { x: 290, top: 668, w: 700, h: 392 };

const CLOTH_FADE_MS = 1200;
const WEAVE_START_MS = 900;
const CAPTION_DELAY_MS = 700;
const CAPTION_FADE_MS = 1800;
/** After the caption is fully shown, wait this long before releasing the wraith. */
const RELEASE_DELAY_MS = 1800;
const FAREWELL_DELAY_MS = 5500;


const EPIGRAPH = [
  '“Instants, consider’d without the things,',
  'are nothing at all; … they consist only',
  'in the successive order of things.”',
];

const CAPTION = ['Your choices are what define you.', 'They are the loom upon which the Tapestry of your life is woven.'];

let startedAt = 0;
let threads: Thread[] = [];

const elapsed = () => (startedAt ? performance.now() - startedAt : -1);
const weaveEnd = () => WEAVE_START_MS + weaveDuration(threads);
const captionStart = () => weaveEnd() + CAPTION_DELAY_MS;
const releaseAt = () => captionStart() + CAPTION_FADE_MS + RELEASE_DELAY_MS;
const fade = (t: number, start: number, duration: number) => Math.min(Math.max((t - start) / duration, 0), 1);

function text(lines: string[], y: number, font: string, alpha: number, lineHeight: number): void {
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = '#d9d2c5';
  c.font = font;
  c.textAlign = 'center';
  c.scale(1, -1); // world is y-up
  lines.forEach((line, i) => c.fillText(line, gc.res.x / 2, -y + i * lineHeight));
  c.restore();
}

export const finalScene = {
  /** Begin weaving. Called once the wraith has stopped before the loom. */
  init(): void {
    startedAt = performance.now();
    threads = journey.threads().filter((t) => t.room < ROWS);
    // Dev only: fill rooms that weren't played (e.g. when starting at the ending with ?room=19) with made-up routes.
    // Add &run=clean or &run=struggle to preview other kinds of player, &cheats for ghost thread.
    if (import.meta.env.DEV) {
      const params = new URLSearchParams(location.search);
      const run = params.get('run');
      threads = fillWithDemo(threads, ROWS, run === 'clean' || run === 'struggle' ? run : 'mixed', params.has('cheats'));
    }
  },

  /** True once the tapestry and words are complete and the wraith may go. */
  isReleased(): boolean {
    return startedAt > 0 && elapsed() >= releaseAt();
  },

  render(): void {
    // While the wraith walks in, a quote fades away; it is gone when the wraith stops before the loom.
    const walked = character.finalWalk();
    renderEpigraph(EPIGRAPH, 'Wilhelm Leibniz', 1 - walked * walked * (3 - 2 * walked));

    const t = elapsed();
    if (t < 0) return;

    renderTapestry(threads, ROWS, RECT, t - WEAVE_START_MS, fade(t, 0, CLOTH_FADE_MS));

    const captionAlpha = fade(t, captionStart(), CAPTION_FADE_MS);
    if (captionAlpha > 0) text(CAPTION, 205, 'italic 26px Georgia, "Times New Roman", serif', captionAlpha, 36);

    const farewellAlpha = fade(t, releaseAt() + FAREWELL_DELAY_MS, 2000);
    if (farewellAlpha > 0) text(['Thank you for playing.'], 120, '18px Georgia, "Times New Roman", serif', farewellAlpha * 0.7, 0);
  },

  renderBackground(): void {
    const bg = c.createLinearGradient(0, 0, 0, gc.res.y);
    // y-up: stop 0 is the floor, stop 1 the top of the screen.
    bg.addColorStop(0, 'hsl(30, 12%, 18%)');
    bg.addColorStop(1, 'hsl(30, 12%, 6%)');
    c.fillStyle = bg;
    c.fillRect(0, 0, gc.res.x, gc.res.y);
  },
};
