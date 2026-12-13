// Body parts of the wraith, from The Wandering Wraith (Mateusz Tomczyk), used with permission.
// The torso is reshaped from the original: a straight body-colored column instead of a flared, darker "skirt".
// The head is rounded off: a plain oval, without the original's swept-back point.
import eyesUrl from '../assets/wraith/eyes.svg';
import headUrl from '../assets/wraith/head.svg';
import limbUrl from '../assets/wraith/limb.svg';
import torsoUrl from '../assets/wraith/torso.svg';

/**
 * SVGs are pre-rendered at this multiple of their natural size, so they stay
 * sharp when the character is drawn large (e.g. on the splash screen).
 */
const OVERSAMPLE = 16;

export interface WraithParts {
  head: HTMLCanvasElement;
  torso: HTMLCanvasElement;
  eyes: HTMLCanvasElement;
  limb: HTMLCanvasElement;
}

export let parts: WraithParts | undefined;

async function rasterize(url: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth * OVERSAMPLE;
  canvas.height = img.naturalHeight * OVERSAMPLE;
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function loadWraithParts(): Promise<void> {
  const [head, torso, eyes, limb] = await Promise.all([headUrl, torsoUrl, eyesUrl, limbUrl].map(rasterize));
  parts = { head, torso, eyes, limb };
}
