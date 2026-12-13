/** The shared 2D drawing context. Assigned once by `initCanvas` before the game loop starts. */
export let c: CanvasRenderingContext2D;

export function initCanvas(element: HTMLCanvasElement): void {
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available');
  c = ctx;
}
