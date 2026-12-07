import { alongPath, junctions, streetArmYaw, streets } from './district.mjs';
import { roadSites, siteTypes } from './road-sites.mjs';
import { busLaneBoundary, busLanes, busLaneStation } from './bus-lanes.mjs';

const nodes = new Map(junctions.map((node) => [node.id, node]));

function margin(street, id) {
  const node = nodes.get(id);
  const yaw = streetArmYaw(node.arms.find((arm) => arm.street === street));
  let length = node.radius + 1.5;
  for (const arm of node.arms) {
    if (arm.street === street) continue;
    const delta = streetArmYaw(arm) - yaw;
    if (Math.cos(delta) > 0) length = Math.max(length, Math.min(26, (arm.street.half + 1.2) / Math.max(0.1, Math.abs(Math.sin(delta)))));
  }
  return length;
}

export const roadMarkings = streets.flatMap((street) => {
  const begin = margin(street, street.from);
  const end = street.length - margin(street, street.to);
  const marks = [];
  if (end <= begin) return marks;
  const gaps = roadSites.filter((site) => site.street === street && siteTypes[site.kind].gap)
    .map(({ along, kind }) => [along - siteTypes[kind].gap, along + siteTypes[kind].gap]);
  for (const { node, at } of street.connections.slice(1, -1)) {
    const gap = nodes.get(node).radius + 1.5;
    gaps.push([at - gap, at + gap]);
  }
  gaps.sort(([a], [b]) => a - b);
  const line = (from, to, offset, width, type) => {
    for (const [left, right] of gaps) {
      if (left >= to) break;
      if (right <= from) continue;
      if (left > from) marks.push({ street, from, to: left, offset, width, type });
      from = right;
    }
    if (to > from) marks.push({ street, from, to, offset, width, type });
  };
  if (street.center === 'double') {
    for (const side of [-1, 1]) line(begin, end, side * 0.16, 0.13, 'center');
  } else if (street.center === 'solid') {
    line(begin, end, 0, 0.15, 'center');
  } else if (street.center === 'mixed') {
    const limits = [begin, ...street.connections.slice(1, -1).map(({ at }) => at), end];
    for (const [index, from] of limits.slice(0, -1).entries()) {
      const to = limits[index + 1];
      if (to - from <= 44) {
        line(from, to, 0, 0.15, 'center');
        continue;
      }
      const first = from + 19;
      const last = to - 19;
      line(from, first, 0, 0.15, 'center');
      for (let at = first + 1.8; at + 2.9 < last; at += 6.3) {
        line(at, at + 2.9, 0, 0.13, 'center-dashed');
      }
      line(last, to, 0, 0.15, 'center');
    }
  }
  if (street.half >= 7) {
    const busLane = busLanes.find((candidate) => candidate.street === street);
    const busInterval = busLane && [busLaneStation(busLane, busLane.start), busLaneStation(busLane, busLane.line)].sort((a, b) => a - b);
    for (const side of [-1, 1]) {
      for (let start = begin; start + 2.9 <= end; start += 6.3) {
        const stop = start + 2.9;
        if (side === busLane?.direction && stop > busInterval[0] && start < busInterval[1]) {
          if (start < busInterval[0]) line(start, busInterval[0], side * busLaneBoundary, 0.13, 'lane');
          if (stop > busInterval[1]) line(busInterval[1], stop, side * busLaneBoundary, 0.13, 'lane');
        } else line(start, stop, side * busLaneBoundary, 0.13, 'lane');
      }
    }
    if (busLane) {
      const addBusLine = (a, b, type) => {
        const [from, to] = [busLaneStation(busLane, a), busLaneStation(busLane, b)].sort((left, right) => left - right);
        line(from, to, busLane.direction * busLaneBoundary, 0.15, type);
      };
      addBusLine(busLane.start, busLane.dashed, 'bus-lane-solid');
      for (let at = busLane.dashed + 1.1; at + 1 < busLane.line; at += 4.2) {
        addBusLine(at, Math.min(at + 2.4, busLane.line), 'bus-lane-dashed');
      }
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
