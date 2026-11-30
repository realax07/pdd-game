import { footprint, footprintsOverlap } from './vehicle-collision.mjs';

export function parcelSamples({ x, z, yaw = 0, width, depth }, interval = 5) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const columns = Math.max(2, Math.ceil(width / interval));
  const rows = Math.max(2, Math.ceil(depth / interval));
  return Array.from({ length: columns + 1 }, (_, i) => {
    const side = (i / columns - 0.5) * width;
    return Array.from({ length: rows + 1 }, (_, j) => {
      const along = (j / rows - 0.5) * depth;
      return { x: x + cos * side + sin * along, z: z - sin * side + cos * along };
    });
  }).flat();
}

export function parcelIndex(cellSize = 35) {
  const cells = new Map();
  function keys(rect) {
    const reach = rect.halfLength + rect.halfWidth;
    const addresses = [];
    for (let x = Math.floor((rect.x - reach) / cellSize); x <= Math.floor((rect.x + reach) / cellSize); x++) {
      for (let z = Math.floor((rect.z - reach) / cellSize); z <= Math.floor((rect.z + reach) / cellSize); z++) {
        addresses.push(`${x}:${z}`);
      }
    }
    return addresses;
  }
  function box(plot, margin) {
    return footprint({ ...plot, length: plot.depth, yaw: plot.yaw ?? 0 }, margin);
  }
  return {
    intersects(plot, margin = 0) {
      const rect = box(plot, margin);
      return keys(rect).some((key) => cells.get(key)?.some((other) => footprintsOverlap(rect, other)));
    },
    add(plot, margin = 0) {
      const rect = box(plot, margin);
      for (const key of keys(rect)) {
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(rect);
      }
    },
  };
}
