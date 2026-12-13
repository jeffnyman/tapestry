import { c } from '../core/canvas';
import { character } from '../character/character';
import { ROOMS } from '../echo/rooms';
import { renderEpigraph } from './epigraph';

const QUOTE = ['“The road is long, the view obscured,', 'with thousands of threads entangled.”'];

/** The room a saved journey goes back to (0-based; ROOMS.length is the ending), or null for a new journey. */
let resumeAt: number | null = null;
/** N was pressed once: the next N forgets the journey. */
let confirming = false;
/** Where the "begin again" line was drawn, in game units (y up), for clicks. */
let againBox = { x: 0, y: 0, w: 0, h: 0 };

export const splashScreen = {
  /** A saved journey to continue (see `src/save.ts`), or null. */
  resumeFrom(room: number | null): void {
    resumeAt = room;
    confirming = false;
  },
  /** Whether there's a saved journey on offer. */
  resuming: () => resumeAt !== null,
  /** N, or a click on the line: the first asks, the second confirms. Returns true when the journey should be forgotten. */
  beginAgain(): boolean {
    if (!confirming) {
      confirming = true;
      return false;
    }
    resumeAt = null;
    confirming = false;
    return true;
  },
  /** Whether a point (game units, y up) is on the "begin again" line. */
  onBeginAgain(x: number, y: number): boolean {
    const b = againBox;
    return resumeAt !== null && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  },

  render(): void {
    c.save();
    c.translate(500, 340);
    c.scale(1, -1);
    c.textAlign = 'left';
    c.fillStyle = 'white';
    c.font = '120px "Courier New", monospace';
    c.fillText('Tapestry', 0, 0);
    const middle = c.measureText('Tapestry').width / 2;
    c.translate(0, 260);
    c.font = '30px "Courier New", monospace';
    c.textAlign = 'center';
    c.fillText(resumeAt === null ? '(Click or Press a Key)' : '(Click or Press a Key to Continue)', middle, 0);

    if (resumeAt !== null) {
      const where = resumeAt >= ROOMS.length ? 'the tapestry' : `room ${resumeAt + 1} of ${ROOMS.length}, ${ROOMS[resumeAt].name}`;
      const line = confirming ? 'N again to unpick it all and begin again' : `${where}  ·  N to begin again`;
      c.font = '18px "Courier New", monospace';
      c.fillStyle = confirming ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.45)';
      c.fillText(line, middle, 38);
      // The "N to begin again" part (or the whole line, when asking) can be clicked: 500 + x, and y flipped back to up.
      const full = c.measureText(line).width;
      const part = confirming ? full : c.measureText('N to begin again').width;
      const right = 500 + middle + full / 2;
      againBox = { x: right - part - 8, y: 720 - 340 - 260 - 38 - 8, w: part + 16, h: 30 };
    }
    c.restore();

    renderEpigraph(QUOTE, 'Shing-Tung Yau');
    character.renderSplash();
  },
};
