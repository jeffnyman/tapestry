import { input } from '../input';
import { QUOTES } from './quotes';
import './quote-box.css';

/**
 * A framed passage shown when the wraith first enters certain rooms.
 * The room waits behind it until the player dismisses it.
 */

/** Ignore dismissal for this long, so a key already held (or the click that started the game) doesn't skip it. */
const MIN_SHOW_MS = 900;

let overlay: HTMLElement;
let box: HTMLElement;
let heading: HTMLElement;
let text: HTMLElement;
let attribution: HTMLElement;
let open = false;
let shownAt = 0;
let readyTimer: number | undefined;
/** Rooms whose passage has already been shown this playthrough. */
const seen = new Set<number>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}

function close(): void {
  if (!open || performance.now() - shownAt < MIN_SHOW_MS) return;
  open = false;
  window.clearTimeout(readyTimer);
  overlay.classList.remove('visible', 'ready');
  overlay.setAttribute('aria-hidden', 'true');
  // Start play from a clean slate rather than with whatever keys were pressed while reading.
  input.left = input.jump = input.right = false;
}

export const quoteBox = {
  init(): void {
    overlay = el('div', 'quote-overlay', document.body);
    overlay.setAttribute('aria-hidden', 'true');
    box = el('div', 'quote-box', overlay);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.tabIndex = -1;
    heading = el('h2', 'quote-heading', box);
    text = el('p', 'quote-text', box);
    attribution = el('p', 'quote-attribution', box);
    el('p', 'quote-continue', box).textContent = 'Press any key to continue';

    window.addEventListener('keydown', (event) => {
      if (!open || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
      event.preventDefault();
      close();
    });
    overlay.addEventListener('pointerdown', close);
  },

  /** Show the passage for a room (0-based), if it has one and it hasn't been shown yet. */
  showForRoom(index: number): void {
    const quote = QUOTES.find((q) => q.room === index + 1);
    if (!quote || seen.has(quote.room)) return;
    seen.add(quote.room);

    heading.textContent = quote.heading ?? '';
    heading.hidden = !quote.heading;
    text.textContent = quote.text;
    attribution.textContent = quote.attribution ?? '';
    attribution.hidden = !quote.attribution;

    open = true;
    shownAt = performance.now();
    overlay.removeAttribute('aria-hidden');
    overlay.classList.add('visible');
    readyTimer = window.setTimeout(() => overlay.classList.add('ready'), MIN_SHOW_MS);
    box.scrollTop = 0;
    box.focus({ preventScroll: true });
  },

  isOpen: () => open,
};
