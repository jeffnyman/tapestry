import type { Graphic } from '../core/anim';
import { c } from '../core/canvas';
import { gc } from '../core/config';
import { drawGraphic } from '../core/draw';
import { character } from '../character/character';
import { echoRoom } from '../echo/echo';
import { map } from '../map/map';
import { particles } from '../particles/particles';
import { background } from './background';
import { renderCheatHud } from './cheat-hud';
import { finalScene } from './final-scene';
import { applyPalette } from './palette';
import { splashScreen } from './splash-screen';

const speakerMuted: Graphic = [[[0, 23, 0, 59, 30, 59, 55, 75, 55, 0, 30, 24], '', 'white', 1]];
const speakerOn: Graphic = [
  [[0, 27, 0, 64, 30, 63, 55, 80, 55, 4, 30, 28], '', 'white', 1],
  [[59, 28, 60, 57, 65, 57, 64, 28], '', 'white', 1],
  [[66, 18, 67, 64, 71, 64, 71, 19], '', 'white', 1],
  [[73, 8, 75, 72, 80, 72, 79, 8], '', 'white', 1],
  [[83, 0, 84, 81, 89, 81, 87, 0], '', 'white', 1],
];

/** Where the speaker icon is, in game units (y up), with some room around it for an easy click. */
export const MUTE_BUTTON = { x: 1238, y: 680, w: 42, h: 40 };

export const scene = {
  init(): void {
    map.init();
    character.init();
  },

  reset(): void {
    map.reset();
    character.reset();
    particles.reset();
  },

  update(): void {
    if (gc.splashScreen) return;
    map.update();
    if (echoRoom.atEnding()) {
      character.updateFinal();
    } else {
      character.update();
    }
    particles.update();
  },

  render(): void {
    const room = echoRoom.index();
    applyPalette(room);

    if (gc.splashScreen) {
      background.render(room);
      splashScreen.render();
    } else {
      if (echoRoom.atEnding()) finalScene.renderBackground();
      else background.render(room);

      c.save();
      map.render();
      echoRoom.render();
      if (echoRoom.atEnding()) {
        character.renderFinal();
        finalScene.render();
      } else {
        character.render();
      }
      particles.render();
      c.restore();
    }

    // The mute button, top-right (the canvas is flipped, so high y is the top of the screen): click it or press M.
    c.save();
    c.translate(1250, 690);
    c.scale(0.3, 0.3);
    if (gc.muted) drawGraphic(speakerMuted, [55, 75]);
    else drawGraphic(speakerOn, [89, 81]);
    c.restore();
    // On the title, a faint M beside it teaches the key.
    if (gc.splashScreen) {
      c.save();
      c.translate(1228, 685);
      c.scale(1, -1);
      c.font = '15px "Courier New", monospace';
      c.textAlign = 'right';
      c.fillStyle = 'rgba(255, 255, 255, 0.45)';
      c.fillText('M', 0, 0);
      c.restore();
    }

    if (!gc.splashScreen) echoRoom.renderHud();
    renderCheatHud();
  },
};
