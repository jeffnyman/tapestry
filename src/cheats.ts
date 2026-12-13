import { gc } from './core/config';
import { sfx } from './sfx';

/**
 * Cheats, entered through the console (press ~):
 *   float  — hold jump to rise; fall slowly            (toggle)
 *   phase  — spikes and saws can't hurt you             (toggle)
 *   still  — the world moves at half speed, you don't   (toggle)
 *   onward — skip to the next room                      (once)
 *   help   — list these
 * Anything done with a cheat on is woven in silver ghost thread.
 */

export type Toggle = 'float' | 'phase' | 'still';
const TOGGLES: Toggle[] = ['float', 'phase', 'still'];

const HELP = 'float · phase · still · onward';

const active: Record<Toggle, boolean> = { float: false, phase: false, still: false };
let onwardRequested = false;
let toast: { text: string; at: number } | undefined;

function announce(text: string, on: boolean): void {
  toast = { text, at: performance.now() };
  sfx.cheat(on);
}

/** What the console should show after a command, and whether it should close. */
export interface CommandResult {
  reply: string;
  close: boolean;
}

export const cheats = {
  /** Run a console command. */
  run(command: string): CommandResult {
    const word = command.trim().toLowerCase();
    if (!word) return { reply: '', close: true };
    if (word === 'help') return { reply: HELP, close: false };

    if (word === 'onward') {
      onwardRequested = true;
      announce('onward', true);
      return { reply: '', close: true };
    }

    if ((TOGGLES as string[]).includes(word)) {
      const toggle = word as Toggle;
      active[toggle] = !active[toggle];
      gc.worldSpeed = active.still ? 0.5 : 1;
      announce(`${toggle} — ${active[toggle] ? 'on' : 'off'}`, active[toggle]);
      return { reply: '', close: true };
    }

    return { reply: `Nothing answers to “${word}”. Try help.`, close: false };
  },

  is: (toggle: Toggle) => active[toggle],

  /** True while any toggle is on (what gets woven in ghost thread). */
  any: () => TOGGLES.some((t) => active[t]),

  /** Active toggles, for the on-screen indicator. */
  activeNames: () => TOGGLES.filter((t) => active[t]),

  /** Returns true once per typed `onward`. */
  takeOnward(): boolean {
    const requested = onwardRequested;
    onwardRequested = false;
    return requested;
  },

  /** The most recent toggle message and when it appeared. */
  toast: () => toast,
};
