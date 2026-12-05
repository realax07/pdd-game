import polygonClipping from 'polygon-clipping';
import { junctions, residentialAccesses, roundaboutOrigin, sidewalkWidth, streets } from '../game/district.mjs';
import { roundaboutLayout } from '../game/priority-driving.mjs';

const snap = (value) => Math.round(value * 1000) / 1000;
const coordinate = (x, z) => [snap(x), snap(z)];

function disk({ x, z }, radius, segments = Math.max(28, Math.ceil(radius * 4))) {
  return [Array.from({ length: segments + 1 }, (_, index) => {
    const angle = (index % segments) * Math.PI * 2 / segments;
    return coordinate(x + radius * Math.cos(angle), z + radius * Math.sin(angle));
  })];
}

function bufferStreet({ points, spans }, width) {
  const offset = (position, previous, next, side) => {
    const turn = Math.sin(previous.yaw) * Math.sin(next.yaw) + Math.cos(previous.yaw) * Math.cos(next.yaw);
    const scale = side * width / (1 + turn);
    return coordinate(position.x - scale * (Math.cos(previous.yaw) + Math.cos(next.yaw)),
      position.z + scale * (Math.sin(previous.yaw) + Math.sin(next.yaw)));
  };
  const side = (direction) => points.map((point, index) =>
    offset(point, spans[Math.max(0, index - 1)], spans[Math.min(index, spans.length - 1)], direction));
  const cap = (position, yaw, direction) => Array.from({ length: 15 }, (_, index) => {
    const angle = yaw + (index + 1) * Math.PI / 16;
    return coordinate(position.x - direction * width * Math.cos(angle), position.z + direction * width * Math.sin(angle));
  });
  return [[...side(1), ...cap(points.at(-1), spans.at(-1).yaw, 1), ...side(-1).reverse(),
    ...cap(points[0], spans[0].yaw, -1)]];
}

function roundInnerCorners(ring) {
  const corners = ring.slice(0, -1);
  const rounded = corners.flatMap(([x, z], index) => {
    const previous = corners.at(index - 1);
    const next = corners[(index + 1) % corners.length];
    const incoming = [x - previous[0], z - previous[1]];
    const outgoing = [next[0] - x, next[1] - z];
    const inLength = Math.hypot(...incoming);
    const outLength = Math.hypot(...outgoing);
    const cross = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
    const cut = Math.min(1.5, inLength * 0.45, outLength * 0.45);
    if (cut < 0.14 || cross > -inLength * outLength * 0.24) return [[x, z]];
    return Array.from({ length: 6 }, (_, i) => {
      const fraction = i / 5;
      const before = (1 - fraction) ** 2 * cut / inLength;
      const after = fraction ** 2 * cut / outLength;
      return coordinate(x - incoming[0] * before + outgoing[0] * after, z - incoming[1] * before + outgoing[1] * after);
    });
  });
  return [...rounded, rounded[0]];
}

function districtOutline(extraWidth) {
  const corridors = streets.map((street) => bufferStreet(street, street.half + extraWidth));
  const intersections = junctions.map((junction) => disk(junction, junction.radius + extraWidth));
  for (const { access, turnaround } of residentialAccesses) {
    corridors.push(bufferStreet(access, access.half + extraWidth));
    intersections.push(disk(turnaround, turnaround.radius + extraWidth));
  }
  return polygonClipping.union(...corridors, ...intersections).map((polygon) => polygon.map(roundInnerCorners));
}

export function buildRoadPolygons() {
  const island = disk(roundaboutOrigin, roundaboutLayout.inner, 96);
  const carriageway = districtOutline(0);
  const asphalt = polygonClipping.difference(carriageway, island);
  const sidewalks = polygonClipping.difference(districtOutline(sidewalkWidth), carriageway);
  return { asphalt, sidewalks, island };
}

export function buildSidewalkPaths() {
  return districtOutline(sidewalkWidth / 2).flat();
}
