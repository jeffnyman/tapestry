import type { Graphic } from './anim';
import { c } from './canvas';
import { colors } from './colors';

const resolve = (name: string): string => colors[name] || name || 'transparent';

/**
 * Draw a vector graphic at the current transform.
 * @param size if given, the graphic is centered on the origin
 * @param width stroke width for open shapes
 */
export function drawGraphic(g: Graphic, size?: [number, number], width?: number): void {
  c.save();
  if (size) c.translate(-size[0] / 2, -size[1] / 2);

  for (const [points, stroke, fill, closed] of g) {
    c.beginPath();
    c.fillStyle = resolve(fill);
    c.strokeStyle = resolve(stroke);
    if (closed) c.lineWidth = 0.001;
    else if (width !== undefined) c.lineWidth = width;
    c.lineJoin = 'round';

    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);

    if (closed) c.closePath();
    if (stroke) c.stroke();
    if (closed) c.fill();
  }

  c.restore();
}
