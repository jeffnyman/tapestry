import { c } from '../core/canvas';
import { gc } from '../core/config';

const FONT = '"Baskerville", "Palatino Linotype", "Palatino", "Book Antiqua", Georgia, serif';
const TOP = 78;
const LEFT = 64;
/** Lines after the first step in a little. */
const INDENT = 14;
const LINE_HEIGHT = 38;

/** A quote in the upper left of the screen, set in an old-style italic, with its author beneath. */
export function renderEpigraph(lines: string[], author: string, alpha = 1): void {
  if (alpha <= 0) return;
  c.save();
  c.globalAlpha *= alpha;
  c.scale(1, -1); // world is y-up
  c.textAlign = 'left';
  c.fillStyle = 'rgba(226, 222, 214, 0.8)';
  c.font = `italic 28px ${FONT}`;
  let end = 0; // the author ends where the longest line does
  lines.forEach((line, i) => {
    const x = LEFT + (i ? INDENT : 0);
    c.fillText(line, x, -(gc.res.y - TOP - i * LINE_HEIGHT));
    end = Math.max(end, x + c.measureText(line).width);
  });
  c.fillStyle = 'rgba(226, 222, 214, 0.55)';
  c.font = `20px ${FONT}`;
  c.textAlign = 'right';
  c.fillText(`— ${author}`, end, -(gc.res.y - TOP - lines.length * LINE_HEIGHT - 8));
  c.restore();
}
