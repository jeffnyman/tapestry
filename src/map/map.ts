import { V } from '../core/vector';
import { Block, BlockType, SawBlock, type Hazard, type Solid } from './blocks';

/** Grid unit in world pixels. */
export const TILE = 40;

/**
 * One item of room data: `[type, x, y, w, h, dx?, dy?]` on the 40 px grid (world is y-up).
 * Types are BlockType values; dx/dy (optional) make a block travel back and forth by that offset.
 */
export type RoomItem = number[];

/** What the map builds: the room's items, plus solids and hazards made by the echo rooms (gates, lifts, bridges, sparks). */
export type MapSource = { items: RoomItem[]; extras?: () => { solids: Solid[]; hazards: Hazard[] } };

let source: MapSource = { items: [] };

let mapData = {
  solids: [] as Solid[],
  hazards: [] as Hazard[],
  start: new V(),
  end: new V(),
};

function buildItem(item: RoomItem): void {
  const [type, gx, gy, gw = 0, gh = 0, dx = 0, dy = 0] = item;
  const x = gx * TILE;
  const y = gy * TILE;
  const w = gw * TILE;
  const h = gh * TILE;
  const d = new V(dx * TILE, dy * TILE);

  switch (type) {
    case BlockType.start:
      mapData.start = new V(x, y);
      break;
    case BlockType.exit:
      mapData.end = new V(x, y);
      break;
    case BlockType.saw:
      mapData.hazards.push(new SawBlock(type, x, y, w, h, d));
      break;
    default:
      mapData.solids.push(new Block(type, x, y, w, h, d));
  }
}

/** Work out which parts of each still block's top edge are open to the air (not under another block). */
function lightEdges(): void {
  const still = mapData.solids.filter((s): s is Block => s instanceof Block && s.isStill);
  for (const block of still) {
    const top = block.y + block.h;
    let open: [number, number][] = [[block.x, block.x + block.w]];
    for (const other of still) {
      if (other === block || other.y > top || other.y + other.h <= top) continue;
      const a = other.x;
      const b = other.x + other.w;
      open = open.flatMap(([from, to]): [number, number][] =>
        b <= from || a >= to ? [[from, to]] : ([[from, Math.min(a, to)], [Math.max(b, from), to]] as [number, number][]).filter(([f, t]) => t > f),
      );
    }
    block.litEdges = open.map(([from, to]) => [from - block.x, to - block.x]);
  }
}

/** Build the current room afresh: everything back where it started. */
function build(): void {
  mapData = { solids: [], hazards: [], start: new V(), end: new V() };
  source.items.forEach(buildItem);
  if (source.extras) {
    const extras = source.extras();
    mapData.solids.push(...extras.solids);
    mapData.hazards.push(...extras.hazards);
  }
  lightEdges();
}

export const map = {
  init: build,
  reset: build,

  update(): void {
    for (const item of mapData.solids) item.update();
    for (const item of mapData.hazards) item.update();
  },

  render(): void {
    for (const item of mapData.solids) item.render();
    for (const item of mapData.hazards) item.render();
  },

  /** Play this room from now on. Takes effect on the next reset. */
  load(next: MapSource): void {
    source = next;
  },

  getMap: () => mapData,
  getStart: () => mapData.start,
  getEnd: () => mapData.end,
};
