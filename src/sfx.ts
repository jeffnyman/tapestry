import { gc } from './core/config';

let lastFX = Date.now();

/** A short decaying triangle-wave blip. */
function playShort(frequency: number, time = 0.5, volume = 1): void {
  const ac = gc.audio;
  if (gc.muted || !ac) return;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.frequency.value = frequency;
  gain.gain.value = volume;
  gain.gain.exponentialRampToValueAtTime(0.00001, ac.currentTime + time);
  osc.start(0);
  osc.stop(ac.currentTime + time);
}

/** Play at most once per `gap` ms (shared across throttled effects). */
function throttled(gap: number, play: () => void): void {
  if (Date.now() - lastFX < gap) return;
  play();
  lastFX = Date.now();
}

export const sfx = {
  fall: () => playShort(43.65),
  jump: () => playShort(82.41, 0.2),
  run: () => throttled(200, () => playShort(146.83, 0.05, 0.4)),
  wall: () => throttled(100, () => playShort(41.2, 0.2)),
  die: () => playShort(61.74, 3),
  fallingBlock: () => playShort(51.91, 5),
  takePower: () => playShort(220.0, 0.5),
  /** A soft falling sigh: the oldest past self unravels. */
  unravel: () => {
    playShort(330, 0.9, 0.18);
    setTimeout(() => playShort(247, 1.4, 0.14), 160);
  },
  /** A small wooden click: a switch flips (higher going on, lower going off). */
  flip: (on: boolean) => playShort(on ? 392 : 294, 0.12, 0.35),
  /** A low, settled pair of notes: the thread is tied off. */
  rest: () => {
    playShort(392, 0.8, 0.22);
    setTimeout(() => playShort(587.33, 1.2, 0.18), 140);
  },
  /** A quiet note, a step higher for each room: that room's past selves come home. */
  homecoming: (room: number) => {
    const scale = [0, 2, 4, 7, 9]; // pentatonic
    const step = scale[room % 5] + 12 * Math.floor(room / 5);
    playShort(220 * 2 ** (Math.min(step, 36) / 12), 1.6, 0.1);
  },
  /** A gem, yours: a bright, rising glassy pair. */
  gem: () => {
    playShort(1567.98, 0.5, 0.22);
    setTimeout(() => playShort(2349.32, 0.9, 0.18), 80);
  },
  /** A gem taken by a past self: one dull, low glassy note. */
  gemLost: () => playShort(523.25, 0.5, 0.12),
  /** A clear, high little chime: through the exit. */
  exit: () => {
    playShort(1318.5, 0.6, 0.25);
    setTimeout(() => playShort(1975.53, 0.9, 0.2), 90);
  },
  /** Two soft notes: rising when a cheat turns on, falling when it turns off. */
  cheat: (on: boolean) => {
    const [first, second] = on ? [523.25, 783.99] : [783.99, 523.25];
    playShort(first, 0.35, 0.35);
    setTimeout(() => playShort(second, 0.6, 0.35), 110);
  },
};
