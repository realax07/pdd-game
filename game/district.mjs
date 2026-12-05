import { roundaboutLayout } from './priority-driving.mjs';
import { cityBoundary, expansionParks, newStreets, newTrafficLoops, outerNodes, riverSections } from './moscow-layout.mjs';
import { landmarkParcels, suburbanLoops, suburbanNodes, suburbanStreets } from './greater-moscow.mjs';
import { parcelIndex, parcelSamples } from './parcels.mjs';

const point = ([x, z]) => ({ x, z });
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const lengthBetween = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const nodes = Object.fromEntries(Object.entries({
  south: [0, -164], square: [0, -90], market: [0, 0], north: [0, 105], quay: [14, 157],
  depot: [-91, -116], alley: [-104, -35], school: [-86, 52], lane: [-57, 112],
  bridge: [88, -119], garden: [111, -46], embankment: [122, 43], court: [85, 112], end: [-128, 13],
  freight: [-83, -250], warehouse: [-174, -241], terminal: [-248, -176], orchard: [-293, -82], exchange: [-228, -12],
  circle: [-228, 76], circleWest: [-305, 76], circleNorth: [-228, 159], circleEast: [-154, 76],
  hills: [-292, 188], observatory: [-174, 258], campus: [-94, 228], terrace: [7, 253], marina: [102, 206],
  ...outerNodes,
  ...suburbanNodes,
}).map(([id, position]) => [id, point(position)]));

export const HALF_ROAD = 7.3;
export const start = { ...nodes.square, yaw: 0 };
export const roundaboutOrigin = { ...nodes.circle, yaw: 0 };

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
  ['freight-link', 'south', 'freight', 5.9, [[-18, -199], [-43, -228], [-59, -244]]],
  ['freight-avenue', 'freight', 'warehouse', 7.3, []],
  ['west-bypass', 'warehouse', 'terminal', 6.1, [[-209, -228], [-229, -207]]],
  ['industrial-road', 'terminal', 'depot', 5.5, [[-217, -164], [-182, -146], [-135, -132]]],
  ['orchard-road', 'terminal', 'orchard', 4.8, [[-273, -148], [-288, -113]]],
  ['reservoir-drive', 'orchard', 'exchange', 5.3, [[-286, -54], [-263, -29], [-244, -17]]],
  ['west-market', 'exchange', 'alley', 6.0, [[-196, -12], [-169, -23], [-136, -34]]],
  ['circle-south', 'exchange', 'circle', 7.3, []],
  ['circle-east', 'circle', 'circleEast', 7.3, []],
  ['circle-west', 'circleWest', 'circle', 6.3, []],
  ['circle-north', 'circle', 'circleNorth', 6.3, []],
  ['school-rise', 'circleEast', 'school', 5.7, [[-139, 76], [-115, 69], [-101, 58]]],
  ['orchard-lane', 'orchard', 'circleWest', 4.4, [[-312, -58], [-323, -22], [-320, 37]]],
  ['hillside', 'circleWest', 'hills', 5.1, [[-312, 113], [-308, 151]]],
  ['hills-crossing', 'hills', 'circleNorth', 4.7, [[-267, 175], [-249, 165]]],
  ['observatory-road', 'hills', 'observatory', 4.9, [[-280, 215], [-245, 240], [-204, 254]]],
  ['summit-road', 'circleNorth', 'observatory', 5.2, [[-223, 195], [-193, 221], [-177, 242]]],
  ['campus-drive', 'observatory', 'campus', 5.6, [[-149, 255], [-125, 241], [-112, 232]]],
  ['campus-lane', 'campus', 'lane', 4.6, [[-93, 186], [-85, 151], [-74, 131]]],
  ['upper-terrace', 'campus', 'terrace', 6.4, [[-67, 231], [-40, 245], [-13, 252]]],
  ['quay-rise', 'quay', 'terrace', 5.5, [[13, 193], [8, 220]]],
  ['marina-drive', 'terrace', 'marina', 5.5, [[44, 246], [74, 228], [92, 216]]],
  ['marina-link', 'marina', 'court', 4.8, [[97, 174], [97, 149], [90, 126]]],
  ...newStreets,
  ...suburbanStreets,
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
  const center = half > 6.5 ? 'double' : half >= 4.6 ? 'solid' : null;
  return { id, from, to, half, center, waypoints, ...makePath(rounded(waypoints, 9)) };
});
const streetById = new Map(streets.map((street) => [street.id, street]));
const coreStreetCount = streets.length - newStreets.length - suburbanStreets.length;

export const trainingStreet = alongPath(streetById.get('dmitrovskoe'), 77);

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
  id, ...pos, radius: id === 'circle' ? roundaboutLayout.outer
    : Math.max(...streets.filter(({ from, to }) => from === id || to === id).map(({ half }) => half)) + (id === 'end' ? 3.2 : 0.48),
}));

export const perimeter = cityBoundary.map(point);
export const riverBanks = [1, 2].map((side) => riverSections.map((section) => ({ x: section[side], z: section[0] })));
export const riverOutline = [...riverBanks[0], ...riverBanks[1].toReversed()];

export function riverDistance({ x, z }) {
  const index = riverSections.findIndex(([at]) => at > z);
  if (index <= 0) return Infinity;
  const [from, west, east] = riverSections[index - 1];
  const [to, nextWest, nextEast] = riverSections[index];
  const fraction = (z - from) / (to - from);
  return Math.max(west + (nextWest - west) * fraction - x, x - (east + (nextEast - east) * fraction));
}
export const districtBounds = {
  minX: Math.min(...perimeter.map(({ x }) => x)), maxX: Math.max(...perimeter.map(({ x }) => x)),
  minZ: Math.min(...perimeter.map(({ z }) => z)), maxZ: Math.max(...perimeter.map(({ z }) => z)),
};

const bounds = makePath([...perimeter, perimeter[0]]);
const centralBlocks = [
  [-25, -138, 20, 15, 6, 'station', 0.04], [24, -140, 18, 17, 5, 'depot', -0.18],
  [-19, -113, 16, 13, 16, 'brick', 0.07], [20, -115, 17, 12, 11, 'brick', -0.11],
  [-47, -131, 22, 12, 5, 'depot', -0.4], [-74, -165, 14, 12, 5, 'depot', -0.42],
  [-47, -72, 31, 17, 18, 'brick', 0.06], [-75, -77, 17, 22, 11, 'house', -0.23],
  [-59, -42, 19, 14, 10, 'house', -0.34], [-83, -51, 13, 15, 9, 'house', 0.13],
  [-20, -54, 15, 25, 15, 'brick', -0.03], [-19, -22, 15, 18, 13, 'market', 0.04],
  [19, -65, 17, 19, 19, 'brick', -0.04], [42, -61, 15, 16, 23, 'tower', 0.13],
  [19, -37, 16, 18, 9, 'market', 0.05], [18, -14, 13, 10, 6, 'market', 0.02],
  [91, -66, 15, 16, 9, 'house', -0.23], [130, -56, 13, 18, 8, 'house', -0.2],
  [-20, 19, 17, 17, 11, 'market', 0.01], [-38, 33, 19, 14, 8, 'market', 0.08],
  [-64, 48, 21, 15, 8, 'school', 0.17], [-60, 73, 17, 15, 5, 'house', -0.18],
  [-131, 97, 14, 18, 5, 'house', -0.31], [-114, 94, 16, 11, 6, 'house', 0.18],
  [-22, 61, 19, 23, 20, 'tower', -0.1], [-41, 78, 15, 15, 13, 'brick', 0.08],
  [20, 31, 17, 16, 7, 'market', 0.12], [36, 50, 16, 13, 8, 'house', -0.21],
  [18, 84, 13, 18, 15, 'tower', -0.04], [64, 88, 21, 13, 8, 'house', 0.08],
  [104, 118, 11, 16, 6, 'house', 0.32], [115, 140, 10, 12, 5, 'house', 0.34],
  [-34, 131, 21, 12, 7, 'library', -0.13], [-49, 144, 14, 15, 8, 'house', 0.24],
  [33, 130, 18, 14, 6, 'house', 0.27], [54, 130, 17, 11, 7, 'house', 0.22],
  [-48, -259, 20, 14, 6, 'depot', -0.32], [-105, -276, 21, 9, 6, 'depot', 0.09],
  [-138, -231, 21, 13, 7, 'depot', -0.1], [-167, -215, 24, 14, 7, 'depot', -0.27],
  [-203, -196, 25, 16, 8, 'depot', -0.28], [-255, -212, 18, 14, 5, 'depot', -0.7],
  [-305, -157, 16, 15, 6, 'house', 0.31], [-261, -109, 18, 14, 6, 'house', -0.3],
  [-275, -14, 15, 13, 5, 'house', 0.26], [-248, 22, 15, 17, 6, 'house', 0.04],
  [-211, 25, 12, 13, 7, 'house', -0.02], [-201, 51, 17, 14, 10, 'brick', 0.08],
  [-252, 51, 16, 14, 8, 'brick', -0.12], [-253, 105, 17, 14, 8, 'brick', 0.04],
  [-201, 101, 15, 17, 9, 'brick', 0.07], [-270, 99, 15, 12, 7, 'house', -0.22],
  [-184, 58, 15, 12, 8, 'market', 0], [-143, 96, 17, 14, 7, 'house', 0.14],
  [-257, 195, 15, 12, 6, 'house', -0.34], [-233, 217, 17, 11, 6, 'house', -0.24],
  [-196, 269, 15, 11, 7, 'library', 0.18], [-146, 272, 16, 11, 6, 'house', 0.17],
  [-102, 255, 23, 13, 8, 'school', 0.11], [-76, 205, 16, 13, 6, 'house', 0.05],
  [-56, 262, 16, 11, 6, 'house', -0.24], [-17, 228, 18, 14, 7, 'house', 0.14],
  [27, 225, 15, 16, 9, 'brick', 0.13], [53, 216, 18, 14, 7, 'house', 0.35],
  [73, 192, 15, 13, 6, 'market', 0.12], [114, 174, 12, 17, 6, 'house', 0.23],
].map(([x, z, width, depth, height, type, yaw]) => ({ x, z, width, depth, height, type, yaw }));

const parkCandidates = [
  { x: 72, z: -42, width: 42, depth: 26, yaw: -0.25, type: 'garden' },
  { x: 77, z: 64, width: 49, depth: 41, yaw: 0.28, type: 'park' },
  { x: -69, z: 9, width: 38, depth: 28, yaw: -0.21, type: 'square' },
  { x: -278, z: 4, width: 35, depth: 43, yaw: 0.12, type: 'garden' },
  { x: -184, z: 137, width: 44, depth: 30, yaw: -0.22, type: 'park' },
  { x: -124, z: 185, width: 38, depth: 38, yaw: -0.14, type: 'square' },
  ...expansionParks,
];

const cellSize = 24;
const vergeSearch = 16;
const roadCells = new Map();
function indexRoadEdge(edge, lowX, highX, lowZ, highZ) {
  for (let x = Math.floor(lowX / cellSize); x <= Math.floor(highX / cellSize); x++) {
    for (let z = Math.floor(lowZ / cellSize); z <= Math.floor(highZ / cellSize); z++) {
      const key = `${x},${z}`;
      if (!roadCells.has(key)) roadCells.set(key, []);
      roadCells.get(key).push(edge);
    }
  }
}
function indexStreet(street) {
  const { spans, half } = street;
  for (const span of spans) {
    const { from, to } = span;
    const reach = half + vergeSearch;
    indexRoadEdge({ span, half, street }, Math.min(from.x, to.x) - reach, Math.max(from.x, to.x) + reach,
      Math.min(from.z, to.z) - reach, Math.max(from.z, to.z) + reach);
  }
}
streets.forEach(indexStreet);
for (const junction of junctions) {
  const reach = junction.radius + vergeSearch;
  indexRoadEdge({ junction }, junction.x - reach, junction.x + reach, junction.z - reach, junction.z + reach);
}

export const roadHeight = 0.014;
export const sidewalkHeight = 0.144;
export const sidewalkWidth = 2.65;

const roadEdgesAt = ({ x, z }) => roadCells.get(`${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`) ?? [];

export function roadDistance(p) {
  let edge = Infinity;
  for (const { span, half, junction } of roadEdgesAt(p)) {
    const distance = span ? Math.sqrt(distanceToSpan(p, span).distance2) - half : lengthBetween(junction, p) - junction.radius;
    edge = Math.min(edge, distance);
  }
  return Math.max(edge, roundaboutLayout.inner - lengthBetween(p, roundaboutOrigin));
}

export function withinDistrict({ x, z }) {
  let inside = false;
  for (const [i, a] of perimeter.entries()) {
    const b = perimeter[(i + 1) % perimeter.length];
    if ((a.z > z) !== (b.z > z) && x < a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)) inside = !inside;
  }
  return inside;
}

export function plotIsClear(plot, roadMargin = 3.1) {
  return parcelSamples(plot).every((p) => withinDistrict(p) && roadDistance(p) > roadMargin && riverDistance(p) > 2.4);
}

function residentialGate([id, along, side], signed, routeId) {
  const street = streetById.get(id);
  const mouth = alongPath(street, along);
  const yaw = mouth.yaw + side * Math.PI / 2;
  const kind = signed ? 'residentialExit' : 'courtyardExit';
  return { id: `${kind}:${id}${routeId ? `:${routeId}` : ''}`, kind, street, along, origin: { ...mouth, yaw },
    streetDirection: side,
    boundary: -street.half - (signed ? 4.65 : sidewalkWidth),
    roadLine: -street.half, walkLine: -street.half - 1.22 };
}

function offsetFrom({ x, z, yaw }, side, along) {
  return { x: x - side * Math.cos(yaw) + along * Math.sin(yaw), z: z + side * Math.sin(yaw) + along * Math.cos(yaw) };
}

function residentialRoad(id, points, half) {
  return { id, residential: true, half, ...makePath(points) };
}

function residentialAccess(placement, signed) {
  const gate = residentialGate(placement, signed);
  const turnaround = { ...offsetFrom(gate.origin, 0, -58), radius: signed ? 7.6 : 6.4 };
  const access = residentialRoad(`courtyard-access:${gate.street.id}`, [turnaround, gate.origin], signed ? 3.7 : 2.9);
  return { ...gate, access, turnaround };
}

export const residentialZones = [['garden-west-south', 57, 1], ['altufevskoe', 262, 1], ['leninsky', 229, -1]]
  .map((placement) => residentialAccess(placement, true));
export const courtyardExits = [['garden-west-north', 180, -1], ['dmitrovskoe', 100, 1], ['varshavskoe', 250, 1]]
  .map((placement) => residentialAccess(placement, false));

function residentialRoute(id, signed, placements) {
  const gates = placements.map((placement) => residentialGate(placement, signed, id));
  const [a, b] = gates;
  const [innerA, innerB] = gates.map(({ origin }) => offsetFrom(origin, 0, -32));
  const road = residentialRoad(id, rounded([a.origin, innerA, innerB, b.origin], 8), 3.7);
  const middle = road.spans.reduce((longest, span) => span.span > longest.span ? span : longest);
  const parking = { ...offsetFrom(alongPath(road, middle.start + middle.span / 2), 4.85, 0),
    yaw: middle.yaw, half: 1.75, depth: 13 };
  const bay = residentialRoad(`${id}:bay`, [-1, 1].map((side) => offsetFrom(parking, 0, side * parking.depth / 2)), parking.half);
  const approach = alongPath(a.street, a.along);
  const destinationAlong = b.along + b.streetDirection * 24;
  const departure = alongPath(b.street, destinationAlong);
  const origin = { ...approach, yaw: approach.yaw + (a.streetDirection < 0 ? Math.PI : 0) };
  const destination = { ...departure, yaw: departure.yaw + (b.streetDirection < 0 ? Math.PI : 0) };
  const firstJunction = a.streetDirection > 0 ? a.street.length : 0;
  const secondJunction = b.streetDirection < 0 ? b.street.length : 0;
  const junction = nodes[a.streetDirection > 0 ? a.street.to : a.street.from];
  const path = [
    ...Array.from({ length: 16 }, (_, i) => alongPath(a.street, a.along + (firstJunction - a.along) * i / 15)),
    ...Array.from({ length: 21 }, (_, i) => alongPath(b.street, secondJunction + (destinationAlong - secondJunction) * i / 20)),
  ];
  const route = { signed, road, bay, parking, gates, origin, destination, junction, path };
  for (const gate of gates) {
    gate.access = { half: road.half, length: 32 };
    gate.route = route;
  }
  return route;
}

export const residentialRoutes = [
  residentialRoute('east-center-court', true, [['east-center-radial', 88, -1], ['east-quay-south', 71.5, -1]]),
  residentialRoute('northwest-court', false, [['garden-west-north', 88, -1], ['northwest-square-east', 75, 1]]),
];

const deadEndAccesses = [...residentialZones, ...courtyardExits];
export const residentialAccesses = [...deadEndAccesses, ...residentialRoutes.flatMap(({ gates }) => gates)];
export const residentialRoads = [...deadEndAccesses.map(({ access }) => access), ...residentialRoutes.flatMap(({ road, bay }) => [road, bay])];
residentialRoads.forEach(indexStreet);
for (const { turnaround } of deadEndAccesses) {
  const { x, z, radius } = turnaround;
  const reach = radius + vergeSearch;
  indexRoadEdge({ junction: turnaround }, x - reach, x + reach, z - reach, z + reach);
}

export function bankSegments() {
  return riverBanks.flatMap((bank) => bank.slice(0, -1).flatMap((a, i) => {
    const b = bank[i + 1];
    const count = Math.ceil(lengthBetween(a, b) / 4);
    return Array.from({ length: count }, (_, j) => [mix(a, b, j / count), mix(a, b, (j + 1) / count)])
      .filter(([start, end]) => [start, mix(start, end, 0.5), end]
        .every((p) => withinDistrict(p) && roadDistance(p) > sidewalkWidth + 1.15));
  }));
}

export function bridgeDecks() {
  return streets.flatMap((street) => {
    const count = Math.ceil(street.length / 3);
    const sections = [];
    let deck;
    for (let i = 0; i <= count; i++) {
      const point = alongPath(street, street.length * i / count);
      if (riverDistance(point) > 3.3) {
        deck = null;
      } else if (deck) {
        deck.points.push(point);
      } else {
        deck = { street, points: [point] };
        sections.push(deck);
      }
    }
    return sections.filter(({ points }) => points.length > 2);
  });
}

const parcels = parcelIndex();
function reservePlots(candidates) {
  return candidates.flatMap((candidate) => {
    for (const scale of [1, 0.88, 0.74, 0.60]) {
      const plot = { ...candidate, width: candidate.width * scale, depth: candidate.depth * scale };
      if (plotIsClear(plot) && !parcels.intersects(plot, 2.4)) {
        parcels.add(plot, 1);
        return [plot];
      }
    }
    return [];
  });
}
export const landmarks = reservePlots(landmarkParcels);
export const parks = reservePlots(parkCandidates);

export function streetAt(p, previous) {
  let match = null;
  for (const { span, street, half } of roadEdgesAt(p)) {
    if (!street) continue;
    const alignment = Math.cos(p.yaw - span.yaw);
    if (Math.abs(alignment) < 0.85 && previous?.street !== street) continue;
    const { t, distance2 } = distanceToSpan(p, span);
    if (distance2 > half ** 2 || distance2 >= (match?.distance2 ?? Infinity)) continue;
    const direction = Math.abs(alignment) < 0.85 ? previous.direction : Math.sign(alignment);
    const onCenter = mix(span.from, span.to, t);
    const side = direction * (Math.sin(span.yaw) * (p.z - onCenter.z) - Math.cos(span.yaw) * (p.x - onCenter.x));
    match = { street, direction, side, yaw: span.yaw + (direction < 0 ? Math.PI : 0), along: span.start + t * span.span, distance2 };
  }
  return match;
}

export function surfaceAt(p) {
  if (lengthBetween(p, roundaboutOrigin) < roundaboutLayout.inner) return { type: 'sidewalk', y: 0.29 };
  const edge = roadDistance(p);
  if (edge <= 0) return { type: 'road', y: roadHeight };
  if (edge < sidewalkWidth) return { type: 'sidewalk', y: roadHeight + (sidewalkHeight - roadHeight) * clamp(edge / 0.24, 0, 1) };
  if (riverDistance(p) < 0) return { type: 'water', y: -0.022 };
  return { type: 'verge', y: 0.032 };
}

const buildingCells = new Map();
const buildingCell = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

function recordBuilding(block) {
  block.sin = Math.sin(block.yaw);
  block.cos = Math.cos(block.yaw);
  const reach = Math.hypot(block.width, block.depth) / 2 + 3;
  for (let x = Math.floor((block.x - reach) / cellSize); x <= Math.floor((block.x + reach) / cellSize); x++) {
    for (let z = Math.floor((block.z - reach) / cellSize); z <= Math.floor((block.z + reach) / cellSize); z++) {
      const key = `${x},${z}`;
      if (!buildingCells.has(key)) buildingCells.set(key, []);
      buildingCells.get(key).push(block);
    }
  }
}

function intersectsBuilding(p, radius) {
  return (buildingCells.get(buildingCell(p.x, p.z)) ?? []).some((block) => {
    const dx = p.x - block.x;
    const dz = p.z - block.z;
    return Math.abs(dx * block.cos - dz * block.sin) < block.width / 2 + radius
      && Math.abs(dx * block.sin + dz * block.cos) < block.depth / 2 + radius;
  });
}

function buildDistrictBlocks() {
  let seed = 64189;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const result = [];
  const homes = residentialAccesses.flatMap(({ origin }) => [[-13, -25], [13, -31], [-14, -47], [15, -52]].map(([side, along], index) => ({
    x: origin.x - side * Math.cos(origin.yaw) + along * Math.sin(origin.yaw),
    z: origin.z + side * Math.sin(origin.yaw) + along * Math.cos(origin.yaw),
    width: 10.5, depth: 9.5, height: index % 2 ? 6.2 : 5.3, type: 'house', yaw: origin.yaw + Math.PI / 2,
  })));
  for (const block of [...centralBlocks, ...homes]) {
    if (!plotIsClear(block, 2.7) || parcels.intersects(block, 0.5)) continue;
    parcels.add(block, 0.65);
    recordBuilding(block);
    result.push(block);
  }
  for (const street of streets.slice(coreStreetCount)) {
    const outsideCenter = street.id.startsWith('mkad-') || Math.abs(street.waypoints[0].x) > 650 || Math.abs(street.waypoints[0].z) > 590;
    for (let distance = 22; distance < street.length - 24; distance += (outsideCenter ? 45 : 25) + random() * 19) {
      const { x, z, yaw } = alongPath(street, distance);
      for (const side of [-1, 1]) {
        const business = x > 249 && x < 378 && z > -97 && z < 38;
        const outer = outsideCenter || street.id.startsWith('belt-');
        if (random() < (outer ? 0.62 : 0.23)) continue;
        const type = business ? 'tower' : outer ? 'house' : ['brick', 'house', 'market', 'depot'][Math.floor(random() * 4)];
        const width = 13 + random() * 10;
        const depth = 10 + random() * 9;
        const height = business ? [32, 43, 56][Math.floor(random() * 3)] : [6, 9, 12, 15][Math.floor(random() * 4)];
        const offset = street.half + width / 2 + 7 + random() * 4;
        const block = { x: x + Math.cos(yaw) * side * offset, z: z - Math.sin(yaw) * side * offset, width, depth, height, type, yaw };
        if (!plotIsClear(block, 3.4) || parcels.intersects(block, 1.1)) continue;
        parcels.add(block, 0.65);
        recordBuilding(block);
        result.push(block);
      }
    }
  }
  return result;
}

export const blocks = buildDistrictBlocks();

export function obstructionAt(p, radius = 0) {
  if (lengthBetween(p, roundaboutOrigin) < roundaboutLayout.inner + radius) return 'roundabout-island';
  const wall = bounds.spans.some((span) => distanceToSpan(p, span).distance2 < (0.27 + radius) ** 2);
  if (wall) return 'perimeter';
  if (riverDistance(p) < 0.3 + radius && roadDistance(p) > sidewalkWidth - radius * 0.35) return 'riverbank';
  if (intersectsBuilding(p, radius)) return 'building';
  return null;
}

function districtLoop(ids) {
  let position;
  let origin;
  const stations = new Set();
  const vertices = ids.flatMap((id, index) => {
    const street = streetById.get(id);
    if (!index) {
      const next = streetById.get(ids[1]);
      position = [next.from, next.to].includes(street.to) ? street.from : street.to;
      origin = position;
    }
    if (position !== street.from && position !== street.to) throw new Error(`Разрыв маршрута у улицы ${id}`);
    stations.add(position);
    const reversed = street.to === position;
    position = reversed ? street.from : street.to;
    return (reversed ? [...street.waypoints].reverse() : street.waypoints).slice(0, -1);
  });
  if (position !== origin) throw new Error(`Маршрут от улицы ${ids[0]} не замкнут`);
  return { ...makePath(rounded(vertices, 8.8, true)), stations };
}

const originalTrafficLoops = [
  ['station', 'boulevard', 'market-street', 'quay-approach', 'north-promenade', 'park-drive', 'embankment', 'lower-quay', 'station-loop'],
  ['workshops', 'boulevard', 'market-west', 'old-town'],
  ['school-street', 'upper-lane', 'library', 'market-street', 'market-west'],
  ['market-east', 'park-drive', 'park-link', 'market-street'],
  ['freight-link', 'freight-avenue', 'west-bypass', 'industrial-road', 'depot-road'],
  ['orchard-road', 'reservoir-drive', 'west-market', 'old-town', 'industrial-road'],
  ['orchard-lane', 'hillside', 'observatory-road', 'campus-drive', 'campus-lane', 'upper-lane', 'school-street', 'west-market', 'reservoir-drive'],
  ['summit-road', 'hills-crossing', 'observatory-road'],
  ['upper-terrace', 'marina-drive', 'marina-link', 'north-promenade', 'quay-approach', 'library', 'campus-lane'],
];
export const urbanTrafficRouteCount = originalTrafficLoops.length;
export const trafficRoutes = [...originalTrafficLoops, ...newTrafficLoops, ...suburbanLoops].map(districtLoop);
export const tramRoute = trafficRoutes.find(({ stations }) => stations.size === 4
  && ['innerNorthBank', 'innerNorth', 'outerNorth', 'outerNorthBank'].every((node) => stations.has(node)));
export const tramStops = [['garden-north', 48, 1], ['garden-north', 191, 1], ['belt-north', 148, -1]]
  .map(([id, along, direction]) => {
    const street = streetById.get(id);
    const origin = alongPath(street, along);
    return { id: `tramStop:${id}:${along}`, kind: 'tramStop', street, along, direction, origin,
      trackAt: nearestOnPath(tramRoute, origin).along };
  }).sort((a, b) => a.trackAt - b.trackAt);

export const circleTrafficRoute = makePath(Array.from({ length: 121 }, (_, i) => {
  const angle = i * Math.PI / 60;
  const radius = roundaboutLayout.lane - 1.83;
  return { x: roundaboutOrigin.x - Math.sin(angle) * radius, z: roundaboutOrigin.z - Math.cos(angle) * radius };
}));
