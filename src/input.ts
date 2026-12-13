import { toggleMute } from './core/config';
import { changeQuality } from './display';

/** Currently held directions. */
export const input = { left: false, jump: false, right: false };

const LEFT = ['KeyA', 'ArrowLeft'];
const JUMP = ['KeyW', 'Space', 'ArrowUp'];
const RIGHT = ['KeyD', 'ArrowRight'];
const QUALITY: Record<string, number> = { Digit1: 1, Digit2: 0.75, Digit3: 0.5, Digit4: 0.3 };

function setKey(code: string, down: boolean): void {
  if (LEFT.includes(code)) input.left = down;
  if (JUMP.includes(code)) input.jump = down;
  if (RIGHT.includes(code)) input.right = down;
}

/** Keys typed into a text field (the ~ console) aren't game input. */
const typing = (event: KeyboardEvent) => event.target instanceof HTMLInputElement;

export function initInput(): void {
  window.addEventListener('keydown', (event) => {
    if (typing(event)) return;
    setKey(event.code, true);
    if (event.code in QUALITY) changeQuality(QUALITY[event.code]);
    if (event.code === 'KeyM') toggleMute();
  });
  window.addEventListener('keyup', (event) => !typing(event) && setKey(event.code, false));
  // Avoid keys getting stuck down when the window loses focus.
  window.addEventListener('blur', () => {
    input.left = input.jump = input.right = false;
  });
}
