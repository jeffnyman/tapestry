import { cheats } from './cheats';
import { input } from './input';
import { quoteBox } from './story/quote-box';
import './console.css';

/**
 * The ~ console: a small text field for typing commands (cheats).
 * The game waits while it's open, and keys typed into it don't move the wraith.
 */

let root: HTMLElement;
let field: HTMLInputElement;
let reply: HTMLElement;
let open = false;

const releaseKeys = () => {
  input.left = input.jump = input.right = false;
};

function show(): void {
  open = true;
  releaseKeys();
  field.value = '';
  reply.textContent = '';
  root.classList.add('visible');
  root.removeAttribute('aria-hidden');
  field.focus();
}

function hide(): void {
  open = false;
  releaseKeys();
  root.classList.remove('visible');
  root.setAttribute('aria-hidden', 'true');
  field.blur();
}

export const commandLine = {
  init(): void {
    root = document.createElement('div');
    root.className = 'console';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="console-row">
        <span class="console-prompt" aria-hidden="true">~</span>
        <input class="console-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
          aria-label="Command" placeholder="type a command, or help" />
      </div>
      <p class="console-reply" aria-live="polite"></p>`;
    document.body.append(root);
    field = root.querySelector('.console-input')!;
    reply = root.querySelector('.console-reply')!;

    // Capture phase, so ~ is handled before anything else sees it and never lands in the field.
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.code !== 'Backquote' || quoteBox.isOpen()) return;
        event.preventDefault();
        event.stopPropagation();
        if (open) hide();
        else show();
      },
      true,
    );

    field.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        hide();
      } else if (event.key === 'Enter') {
        const result = cheats.run(field.value);
        field.value = '';
        reply.textContent = result.reply;
        if (result.close) hide();
      }
    });
    // Clicking back into the game closes it.
    field.addEventListener('blur', () => open && hide());
  },

  isOpen: () => open,
};
