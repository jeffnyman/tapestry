import { gc } from './core/config';

/** Fit the canvas to the window, keeping the logical aspect ratio. */
export function resize(): void {
  gc.originalRatio = Math.min(window.innerWidth / gc.res.x, window.innerHeight / gc.res.y);
  gc.canvas.style.width = `${Math.round(gc.res.x * gc.originalRatio)}px`;
  gc.canvas.style.height = `${Math.round(gc.res.y * gc.originalRatio)}px`;
  gc.ratio = gc.originalRatio * (window.devicePixelRatio || 1);
  // Lets HTML overlays (e.g. the quote box) scale with the game.
  document.documentElement.style.setProperty('--ui-scale', String(gc.originalRatio));
  applyCanvasSize();
}

/** Render at a fraction of full resolution (1 = full). */
export function changeQuality(value: number): void {
  gc.graphicsQuality = value;
  applyCanvasSize();
}

function applyCanvasSize(): void {
  gc.canvas.width = Math.round(gc.res.x * gc.ratio * gc.graphicsQuality);
  gc.canvas.height = Math.round(gc.res.y * gc.ratio * gc.graphicsQuality);
}
