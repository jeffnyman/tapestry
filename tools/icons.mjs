/**
 * Renders the favicon's PNG copies from public/favicon.svg: a 32 px one for browsers without SVG icons, and a
 * 180 px square one (no rounded corners; the phone rounds them) for saving the page to a home screen.
 * Run after changing the SVG:  node tools/icons.mjs   (uses Chrome, like the room checks; CHROME_PATH overrides)
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const svg = readFileSync(`${pub}/favicon.svg`, 'utf8');
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true },
);
const render = async (size, path, square = false) => {
  let s = square ? svg.replace(/<rect([^>]*?) rx="14"/, '<rect$1') : svg;
  s = s.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `);
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0">${s}</body></html>`);
  await page.screenshot({ path, omitBackground: !square, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
};
await render(32, `${pub}/favicon-32.png`);
await render(180, `${pub}/apple-touch-icon.png`, true);
await browser.close();
console.log('wrote public/favicon-32.png and public/apple-touch-icon.png');
