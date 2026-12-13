import { cheats } from './cheats';
import { commandLine } from './console';
import { initCanvas, c } from './core/canvas';
import { gc, toggleMute } from './core/config';
import { character } from './character/character';
import { loadWraithParts } from './character/wraith-parts';
import { resize } from './display';
import { initInput } from './input';
import { echoRoom } from './echo/echo';
import { progress } from './save';
import { MUTE_BUTTON, scene } from './scene/scene';
import { splashScreen } from './scene/splash-screen';
import { quoteBox } from './story/quote-box';
import { journey } from './weave/journey';

/** Simulation runs at a fixed 60 updates/s regardless of display refresh rate. */
const STEP_MS = 1000 / 60;
/** Cap catch-up after a stall (e.g. a background tab) so the game doesn't fast-forward. */
const MAX_STEPS_PER_FRAME = 5;

let accumulator = 0;
let lastTime = performance.now();

function reset(): void {
  scene.reset();
  gc.paused = false;
}

/** Keys that already do something else (mute, graphics quality, the ~ console) or are only modifiers. */
const KEYS_WITH_OTHER_JOBS = /^(KeyM|Digit[1-4]|Backquote|Shift|Control|Alt|Meta|Tab|CapsLock)/;

/** Leave the title screen for the game: the first room opens with its passage. */
function leaveTitle(): void {
  if (!gc.splashScreen) return;
  gc.splashScreen = false;
  quoteBox.showForRoom(echoRoom.index());
}

/** On the title of a saved journey: the first N (or click) asks; the second forgets it and starts the first room. */
function beginAgain(): void {
  if (!splashScreen.beginAgain()) return;
  progress.forget();
  reset();
  leaveTitle();
}

/** Browsers only allow audio to start after a user gesture (a click or a key press). */
function startAudio(): void {
  gc.audio ??= new AudioContext();
  if (gc.audio.state === 'suspended') void gc.audio.resume();
}

/** On to the next room (or, after the last, the ending), opening with its passage. */
function nextRoom(): void {
  echoRoom.next();
  progress.save();
  reset();
  quoteBox.showForRoom(echoRoom.index());
}

function update(): void {
  // The room waits while a passage is being read or a command typed.
  if (gc.paused || quoteBox.isOpen() || commandLine.isOpen()) return;

  // Nothing runs behind the title screen.
  if (gc.splashScreen) return;
  gc.onStep?.();

  // The ending plays by itself.
  if (echoRoom.atEnding()) {
    scene.update();
    return;
  }

  // R starts the room over; the `onward` cheat skips to the next room.
  if (echoRoom.takeRestart()) {
    reset();
    return;
  }
  if (cheats.takeOnward()) {
    journey.skip();
    nextRoom();
    return;
  }

  journey.spend();
  scene.update();

  if (character.roomIsCompleted()) {
    nextRoom();
  } else if (character.isDead()) {
    echoRoom.restartLoop();
    reset();
  } else if (echoRoom.update() === 'loop') {
    reset();
  }
}

function render(): void {
  const scale = gc.ratio * gc.graphicsQuality;
  c.save();
  c.scale(scale, scale);
  scene.render();
  c.restore();
}

function frame(now: number): void {
  accumulator += now - lastTime;
  lastTime = now;

  let steps = 0;
  while (accumulator >= STEP_MS && steps < MAX_STEPS_PER_FRAME) {
    update();
    accumulator -= STEP_MS;
    steps++;
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;

  render();
  requestAnimationFrame(frame);
}

async function init(): Promise<void> {
  const canvas = document.getElementById('app');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('#app canvas not found');
  gc.canvas = canvas;
  initCanvas(canvas);

  resize();
  await loadWraithParts();
  window.addEventListener('resize', resize);
  initInput();
  quoteBox.init();
  commandLine.init();

  // ?room=N starts on room N (1-based) and skips the title screen; one past the last room is the ending.
  // Otherwise a saved journey goes back to the room you were in (see src/save.ts).
  const params = new URLSearchParams(location.search);
  echoRoom.start(Number(params.get('room') ?? 1) - 1);
  if (params.has('room')) gc.splashScreen = false;
  splashScreen.resumeFrom(progress.load());

  scene.init();
  if (!gc.splashScreen) {
    scene.reset();
    quoteBox.showForRoom(echoRoom.index());
  }

  // The speaker icon is a mute button; a click anywhere else leaves the title (and starts the sound).
  const gamePoint = (event: MouseEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * gc.res.x;
    const y = ((box.bottom - event.clientY) / box.height) * gc.res.y; // the canvas is shown flipped: y up
    return [x, y];
  };
  const onMuteButton = (event: MouseEvent): boolean => {
    const [x, y] = gamePoint(event);
    const b = MUTE_BUTTON;
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  };
  // On the title of a saved journey, "N to begin again" can be clicked too.
  const onBeginAgain = (event: MouseEvent): boolean => gc.splashScreen && splashScreen.onBeginAgain(...gamePoint(event));
  canvas.addEventListener('click', (event) => {
    startAudio();
    if (onMuteButton(event)) toggleMute();
    else if (onBeginAgain(event)) beginAgain();
    else leaveTitle();
  });
  canvas.addEventListener('mousemove', (event) => {
    canvas.style.cursor = onMuteButton(event) || onBeginAgain(event) ? 'pointer' : '';
  });
  // A key press counts too: it leaves the title screen, and starts the sound (also when the title is skipped).
  window.addEventListener('keydown', (event) => {
    if (event.repeat || KEYS_WITH_OTHER_JOBS.test(event.code) || commandLine.isOpen()) return;
    if (gc.splashScreen && splashScreen.resuming() && event.code === 'KeyN') {
      beginAgain();
      startAudio();
      return;
    }
    leaveTitle();
    startAudio();
  });

  requestAnimationFrame(frame);
}

void init();
