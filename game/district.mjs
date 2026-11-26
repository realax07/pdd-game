import { roundaboutLayout } from './priority-driving.mjs';

const point = ([x, z]) => ({ x, z });
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const lengthBetween = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const nodes = Object.fromEntries(Object.entries({
  south: [0, -164], square: [0, -90], market: [0, 0], north: [0, 105], quay: [14, 157],
  depot: [-91, -116], alley: [-104, -35], school: [-86, 52], lane: [-57, 112],
  bridge: [88, -119], garden: [111, -46], embankment: [122, 43], court: [85, 112], end: [-128, 13],
}).map(([id, position]) => [id, point(position)]));

export const HALF_ROAD = 7.3;
export const start = { ...nodes.square, yaw: 0 };
export const trainingStreet = { x: 0, z: -41, yaw: 0 };

const entries = [
  ['station', 'south', 'square', 7.3, []],
  ['boulevard', 'square', 'market', 7.3, []],
  ['market-street', 'market', 'north', 7.3, []],
  ['quay-approach', 'north', 'quay', 5.1, [[0, 124], [4, 143]]],
  ['workshops', 'depot', 'square', 7.3, [[-65, -106], [-41, -91], [-29, -90]]],
  ['depot-road', 'south', 'depot', 4.0, [[-28, -164], [-67, -146]]],
  ['old-town', 'depot', 'alley', 4.0, [[-111, -100], [-119, -75], [-113, -54]]],
  ['school-street', 'alley', 'school', 4.3, [[-94, -16], [-100, 9], [-95, 34]]],
  ['upper-lane', 'school', 'lane', 4.0, [[-81, 78], [-71, 98]]],
  ['library', 'lane', 'north', 5.2, [[-41, 108], [-24, 105]]],
  ['market-west', 'alley', 'market', 7.3, [[-76, -24], [-48, -3], [-33, 0]]],
  ['cul-de-sac', 'school', 'end', 3.5, [[-98, 48], [-117, 30]]],
  ['garden-square', 'square', 'bridge', 7.3, [[34, -90], [57, -96], [76, -111]]],
  ['station-loop', 'bridge', 'south', 4.2, [[71, -143], [45, -160], [23, -164]]],
  ['lower-quay', 'bridge', 'garden', 5.0, [[101, -103], [109, -77]]],
  ['embankment', 'garden', 'embankment', 4.8, [[120, -19], [126, 9]]],
  ['park-drive', 'embankment', 'court', 4.3, [[116, 68], [105, 92]]],
  ['north-promenade', 'court', 'quay', 4.1, [[74, 137], [49, 156]]],
  ['park-link', 'north', 'court', 5.0, [[24, 105], [52, 106]]],
  ['market-east', 'market', 'embankment', 7.3, [[34, 0], [54, 3], [83, 23], [105, 36]]],
];

function rounded(points, cut, closed = false) {
  const middle = (vertex, previous, next) => {
    const before = mix(vertex, previous, Math.min(0.39, cut / lengthBetween(vertex, previous)));
    const after = mix(vertex, next, Math.min(0.39, cut / lengthBetween(vertex, next)));
    return Array.from({ length: 7 }, (_, index) => {
      const t = index / 6;
      return mix(mix(before, vertex, t), mix(vertex, after, t), t);
    });
  };
  if (!closed) return [points[0], ...points.slice(1, -1).flatMap((p, i) => middle(p, points[i], points[i + 2])), points.at(-1)];
  const curve = points.flatMap((p, i) => middle(p, points[(i + points.length - 1) % points.length], points[(i + 1) % points.length]));
  return [...curve, curve[0]];
}

export function makePath(points) {
  let length = 0;
  const spans = points.slice(1).flatMap((to, index) => {
    const from = points[index];
    const span = lengthBetween(from, to);
    if (span < 0.001) return [];
    const start = length;
    length += span;
    return [{ from, to, start, span, yaw: Math.atan2(to.x - from.x, to.z - from.z) }];
  });
  return { points, spans, length };
}

export const streets = entries.map(([id, from, to, half, via]) => {
  const waypoints = [nodes[from], ...via.map(point), nodes[to]];
  return { id, from, to, half, waypoints, ...makePath(rounded(waypoints, 9)) };
});
const streetById = new Map(streets.map((street) => [street.id, street]));

export function alongPath(path, distance) {
  const clamped = clamp(distance, 0, path.length);
  let low = 0;
  let high = path.spans.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const span = path.spans[mid];
    if (span.start + span.span < clamped) low = mid + 1;
    else high = mid;
  }
  const { from, to, start, span, yaw } = path.spans[low];
  return { ...mix(from, to, (clamped - start) / span), yaw };
}

function distanceToSpan(p, { from, to, span }) {
  const t = clamp(((p.x - from.x) * (to.x - from.x) + (p.z - from.z) * (to.z - from.z)) / (span * span), 0, 1);
  const x = p.x - from.x - (to.x - from.x) * t;
  const z = p.z - from.z - (to.z - from.z) * t;
  return { t, distance2: x * x + z * z };
}

export function nearestOnPath(path, p) {
  let best = { distance2: Infinity };
  for (const span of path.spans) {
    const candidate = distanceToSpan(p, span);
    if (candidate.distance2 < best.distance2) best = { distance2: candidate.distance2, along: span.start + candidate.t * span.span, yaw: span.yaw };
  }
  return best;
}

export const junctions = Object.entries(nodes).map(([id, pos]) => ({
  id, ...pos, radius: Math.max(...streets.filter(({ from, to }) => from === id || to === id).map(({ half }) => half)) + (id === 'end' ? 3.2 : 0.48),
}));

export const perimeter = [
  [-173, -142], [-121, -176], [-46, -187], [17, -188], [86, -161], [132, -133],
  [149, -77], [162, -17], [157, 56], [142, 123], [108, 164], [61, 181],
  [-11, 180], [-75, 156], [-127, 123], [-152, 76], [-162, 6], [-167, -73],
].map(point);
export const waterfront = perimeter.slice(5, 12);

const bounds = makePath([...perimeter, perimeter[0]]);
export const blocks = [
  [-25, -138, 20, 15, 6, 'station', 0.04], [24, -140, 18, 17, 5, 'depot', -0.18],
  [-19, -113, 16, 13, 16, 'brick', 0.07], [20, -115, 17, 12, 11, 'brick', -0.11],
  [-47, -131, 22, 12, 5, 'depot', -0.4], [-68, -131, 14, 12, 5, 'depot', -0.42],
  [-47, -72, 31, 17, 18, 'brick', 0.06], [-75, -77, 17, 22, 11, 'house', -0.23],
  [-59, -42, 19, 14, 10, 'house', -0.34], [-83, -51, 13, 15, 9, 'house', 0.13],
  [-20, -54, 15, 25, 15, 'brick', -0.03], [-19, -22, 15, 18, 13, 'market', 0.04],
  [19, -65, 17, 19, 19, 'brick', -0.04], [42, -61, 15, 16, 23, 'tower', 0.13],
  [19, -37, 16, 18, 9, 'market', 0.05], [18, -14, 13, 10, 6, 'market', 0.02],
  [91, -66, 15, 16, 9, 'house', -0.23], [130, -56, 13, 18, 8, 'house', -0.2],
  [-20, 19, 17, 17, 11, 'market', 0.01], [-38, 33, 19, 14, 8, 'market', 0.08],
  [-64, 48, 21, 15, 8, 'school', 0.17], [-66, 73, 17, 15, 5, 'house', -0.18],
  [-118, 67, 14, 18, 5, 'house', -0.31], [-116, 89, 18, 13, 6, 'house', 0.18],
  [-22, 61, 19, 23, 20, 'tower', -0.1], [-41, 78, 15, 15, 13, 'brick', 0.08],
  [20, 31, 17, 16, 7, 'market', 0.12], [36, 50, 16, 13, 8, 'house', -0.21],
  [18, 84, 13, 18, 15, 'tower', -0.04], [64, 88, 21, 13, 8, 'house', 0.08],
  [104, 118, 11, 16, 6, 'house', 0.32], [102, 139, 10, 12, 5, 'house', 0.34],
  [-34, 131, 21, 12, 7, 'library', -0.13], [-49, 144, 14, 15, 8, 'house', 0.24],
  [33, 130, 18, 14, 6, 'house', 0.27], [54, 137, 18, 11, 7, 'house', 0.22],
].map(([x, z, width, depth, height, type, yaw]) => ({ x, z, width, depth, height, type, yaw }));

export const parks = [
  { x: 72, z: -42, width: 42, depth: 26, yaw: -0.25, type: 'garden' },
  { x: 77, z: 64, width: 49, depth: 41, yaw: 0.28, type: 'park' },
  { x: -69, z: 9, width: 38, depth: 28, yaw: -0.21, type: 'square' },
];

export function roadDistance(p) {
  let edge = Infinity;
  for (const street of streets) {
    const distance = nearestOnPath(street, p).distance2;
    edge = Math.min(edge, Math.sqrt(distance) - street.half);
  }
  for (const junction of junctions) edge = Math.min(edge, lengthBetween(junction, p) - junction.radius);
  return edge;
}

export function surfaceAt(p, layout) {
  if (layout?.type === 'roundabout') {
    const distance = lengthBetween(p, layout.origin);
    if (distance < roundaboutLayout.inner) return { type: 'sidewalk', y: 0.29 };
    if (distance <= roundaboutLayout.outer) return { type: 'road', y: 0.053 };
  }
  const edge = roadDistance(p);
  if (edge <= 0) return { type: 'road', y: 0.013 };
  if (edge < 2.65) return { type: 'sidewalk', y: 0.013 + 0.13 * clamp(edge / 0.29, 0, 1) };
  return { type: 'verge', y: 0.032 };
}

export function obstructionAt(p, radius = 0, layout) {
  if (layout?.type === 'roundabout' && lengthBetween(p, layout.origin) < roundaboutLayout.inner + radius) return 'roundabout-island';
  const wall = bounds.spans.some((span) => distanceToSpan(p, span).distance2 < (0.27 + radius) ** 2);
  if (wall) return 'perimeter';
  for (const block of blocks) {
    const dx = p.x - block.x;
    const dz = p.z - block.z;
    const sin = Math.sin(block.yaw);
    const cos = Math.cos(block.yaw);
    if (Math.abs(dx * cos - dz * sin) < block.width / 2 + radius && Math.abs(dx * sin + dz * cos) < block.depth / 2 + radius) return 'building';
  }
  return null;
}

export const scenariosAt = {
  junction: [nodes.square, nodes.market].flatMap((node) => [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((yaw) => ({ ...node, yaw }))),
  street: [-128, -41, 56].flatMap((z) => [0, Math.PI].map((yaw) => ({ x: 0, z, yaw }))),
};

function districtLoop(ids) {
  let position;
  const vertices = ids.flatMap((id, index) => {
    const street = streetById.get(id);
    if (!index) {
      const next = streetById.get(ids[1]);
      position = [next.from, next.to].includes(street.to) ? street.from : street.to;
    }
    const reversed = street.to === position;
    position = reversed ? street.from : street.to;
    return (reversed ? [...street.waypoints].reverse() : street.waypoints).slice(0, -1);
  });
  return makePath(rounded(vertices, 8.8, true));
}

export const trafficRoutes = [
  ['station', 'boulevard', 'market-street', 'quay-approach', 'north-promenade', 'park-drive', 'embankment', 'lower-quay', 'station-loop'],
  ['workshops', 'boulevard', 'market-west', 'old-town'],
  ['school-street', 'upper-lane', 'library', 'market-street', 'market-west'],
  ['market-east', 'park-drive', 'park-link', 'market-street'],
].map(districtLoop);
