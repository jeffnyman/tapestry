import { cheats } from '../cheats';
import { c } from '../core/canvas';
import { gc } from '../core/config';

const SILVER = '#c9cfdb';
const TOAST_MS = 1800;

function text(value: string, x: number, y: number, font: string, align: CanvasTextAlign, alpha: number): void {
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = SILVER;
  c.font = font;
  c.textAlign = align;
  c.translate(x, y);
  c.scale(1, -1); // world is y-up
  c.fillText(value, 0, 0);
  c.restore();
}

/** Active cheats in the top-left corner, and a brief message when one is toggled. */
export function renderCheatHud(): void {
  const names = cheats.activeNames();
  if (names.length) text(names.join(' · '), 24, gc.res.y - 34, 'italic 17px Georgia, serif', 'left', 0.75);

  const toast = cheats.toast();
  if (!toast) return;
  const age = performance.now() - toast.at;
  if (age > TOAST_MS) return;
  const alpha = age < 200 ? age / 200 : 1 - Math.max(0, age - 1000) / (TOAST_MS - 1000);
  text(toast.text, gc.res.x / 2, gc.res.y - 90, 'italic 28px Georgia, serif', 'center', alpha);
}
