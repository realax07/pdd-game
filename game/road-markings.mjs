import { alongPath, junctions, streets } from './district.mjs';

const nodes = new Map(junctions.map((node) => [node.id, node]));

function approachYaw(street, node) {
  return street.from === node ? street.spans[0].yaw : street.spans.at(-1).yaw + Math.PI;
}

function margin(street, id) {
  const yaw = approachYaw(street, id);
  let length = nodes.get(id).radius + 1.5;
  for (const other of streets) {
    if (other === street || (other.from !== id && other.to !== id)) continue;
    const delta = approachYaw(other, id) - yaw;
    if (Math.cos(delta) > 0) length = Math.max(length, Math.min(26, (other.half + 1.2) / Math.max(0.1, Math.abs(Math.sin(delta)))));
  }
  return length;
}

export const roadMarkings = streets.flatMap((street) => {
  const begin = margin(street, street.from);
  const end = street.length - margin(street, street.to);
  const marks = [];
  if (end <= begin) return marks;
  const line = (from, to, offset, width, type) => marks.push({ street, from, to, offset, width, type });
  if (street.center === 'double') {
    for (const side of [-1, 1]) line(begin, end, side * 0.16, 0.13, 'center');
  } else if (street.center === 'solid') line(begin, end, 0, 0.15, 'center');
  if (street.half >= 7) {
    for (const side of [-1, 1]) {
      for (let start = begin; start + 2.9 <= end; start += 6.3) line(start, start + 2.9, side * 3.54, 0.13, 'lane');
    }
  }
  return marks;
});

export function markingStrip({ street, from, to, offset, width }) {
  const samples = [from, ...street.spans.map(({ start }) => start).filter((start) => start > from && start < to), to];
  return samples.map((at) => {
    const point = alongPath(street, at);
    const before = alongPath(street, at - 0.2);
    const after = alongPath(street, at + 0.2);
    const yaw = Math.atan2(after.x - before.x, after.z - before.z);
    return [offset - width / 2, offset + width / 2].map((side) => ({
      x: point.x - side * Math.cos(yaw), z: point.z + side * Math.sin(yaw),
    }));
  });
}
