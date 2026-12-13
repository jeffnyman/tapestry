import { V } from './vector';

const MUTED_KEY = 'tapestry.muted';

/** Whether the player muted the game on an earlier visit (saved by `toggleMute`). */
function savedMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Global game state shared across modules. */
export const gc = {
  /** Logical resolution; everything is drawn in these units and scaled to the window. */
  res: { x: 1280, y: 720 },
  gravity: new V(0, -0.8),
  paused: false,
  splashScreen: true,
  graphicsQuality: 1,
  /** Speed of moving platforms, saws and the like (the `still` cheat halves it). */
  worldSpeed: 1,
  /** Sound off: M or the speaker icon toggles it, and the choice is remembered between visits. */
  muted: savedMuted(),
  /** Window size / logical size. */
  originalRatio: 1,
  /** originalRatio × devicePixelRatio. */
  ratio: 1,
  canvas: undefined as unknown as HTMLCanvasElement,
  audio: undefined as AudioContext | undefined,
  /** Called before each game step that runs. The room checks (tools/rooms) use it to press keys on exact steps. */
  onStep: undefined as (() => void) | undefined,
};

/** Sound on or off (M, or a click on the speaker icon), remembered for next time. */
export function toggleMute(): void {
  gc.muted = !gc.muted;
  try {
    localStorage.setItem(MUTED_KEY, gc.muted ? '1' : '0');
  } catch {
    // Storage can be unavailable (private browsing, blocked cookies): the choice then lasts this visit only.
  }
}
