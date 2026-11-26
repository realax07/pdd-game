import { alongPath, nearestOnPath, trafficRoutes } from './district.mjs';
import { episodeActor, measure, project } from './simulation.mjs';

const fleet = [
  ['wagon', 0xd1c1aa], ['hatch', 0xa7463e], ['crossover', 0x58728a], ['sedan', 0xc5cacc],
  ['wagon', 0x738377], ['hatch', 0x705480], ['crossover', 0x9f835b], ['sedan', 0x364653],
  ['hatch', 0xaab596], ['sedan', 0x895347], ['wagon', 0x456d80], ['crossover', 0xbcc1b7],
];
const wrap = (distance, length) => (distance % length + length) % length;
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function trafficPose(route, distance, direction, lane) {
  const sample = (offset) => alongPath(route, wrap(distance + offset, route.length));
  const at = sample(0);
  const ahead = sample(1.2 * direction);
  const behind = sample(-1.2 * direction);
  const yaw = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
  return { ...project({ ...at, yaw }, lane, 0), yaw };
}

export function createTraffic() {
  return fleet.map(([model, color], index) => {
    const route = trafficRoutes[index % trafficRoutes.length];
    const direction = index % 3 === 1 ? -1 : 1;
    const distance = route.length * ((0.19 + index * 0.231) % 1);
    const lane = index % 3 === 0 ? 2.6 : 1.83;
    const cruise = 7.1 + index % 5;
    return {
      id: `traffic-${index}`, model, color, route, direction, distance, lane, cruise, speed: cruise * 0.7,
      brake: false, ...trafficPose(route, distance, direction, lane),
    };
  });
}

function follow(actor, others) {
  let target = actor.cruise;
  for (const other of others) {
    if (other.id === actor.id) continue;
    const { side, along } = measure(actor, other);
    const width = ((actor.width ?? 1.94) + (other.width ?? 1.94)) / 2 + 0.16;
    if (along <= 0 || along > 22 || Math.abs(side) > width) continue;
    const sameDirection = Math.cos(other.yaw - actor.yaw) > 0.73;
    const speed = sameDirection ? Math.max(0, other.speed ?? 0) : 0;
    const length = ((actor.length ?? 4.7) + (other.length ?? 4.7)) / 2 + 1.6;
    target = Math.min(target, Math.max(0, speed + (along - length) * 0.88));
  }
  const planned = trafficPose(actor.route, actor.distance + 10 * actor.direction, actor.direction, actor.lane);
  return Math.min(target, actor.cruise - Math.min(4.4, Math.abs(angle(actor.yaw, planned.yaw)) * 4.2));
}

export function advanceTraffic(actors, obstacles, dt) {
  if (dt <= 0) return;
  const occupants = [...actors.map(({ id, x, z, yaw, speed, length, width }) => ({ id, x, z, yaw, speed, length, width })), ...obstacles];
  for (const actor of actors) {
    const target = Math.max(0, follow(actor, occupants));
    const rate = target < actor.speed ? 7.3 : 2.1;
    actor.brake = actor.speed - target > 0.5;
    actor.speed += Math.sign(target - actor.speed) * Math.min(Math.abs(target - actor.speed), rate * dt);
    actor.distance = wrap(actor.distance + actor.speed * dt * actor.direction, actor.route.length);
    const next = trafficPose(actor.route, actor.distance, actor.direction, actor.lane);
    if (actor.merge) {
      actor.merge.weight = Math.max(0, actor.merge.weight - dt * 0.34);
      const { weight, x, z, yaw } = actor.merge;
      next.x += x * weight;
      next.z += z * weight;
      next.yaw += yaw * weight;
      if (weight === 0) delete actor.merge;
    }
    Object.assign(actor, next);
  }
}

export function scriptedTraffic(episode) {
  const actor = episodeActor(episode);
  if (!actor || !['car', 'bus'].includes(actor.kind)) return null;
  const speed = actor.speed ?? (episode.seconds > 0.45 ? episode.variant.otherSpeed * (episode.scenario.id === 'lane' ? 1.25 : 1) : 0);
  const readyToMerge = actor.side < -28 || (episode.scenario.id === 'arrow-right' && actor.side > 28)
    || (actor.along < -29 && episode.scenario.id === 'left') || actor.along > 30;
  return {
    id: episode.id, ...project(episode.origin, actor.side, actor.along), yaw: actor.yaw,
    speed, readyToMerge, model: actor.kind === 'bus' ? 'bus' : 'crossover', color: 0xb67955,
    indicator: actor.indicator, ...(actor.kind === 'bus' ? { length: 11.8, width: 2.51 } : {}),
  };
}

export function mergeIntoTraffic(actor) {
  let best;
  for (const route of trafficRoutes) {
    const { along } = nearestOnPath(route, actor);
    for (const direction of [-1, 1]) {
      for (const lane of [1.83, 3.25]) {
        const pose = trafficPose(route, along, direction, lane);
        const delta = angle(pose.yaw, actor.yaw);
        const cost = Math.hypot(actor.x - pose.x, actor.z - pose.z) + Math.abs(delta) * 18;
        if (!best || cost < best.cost) best = { cost, pose, route, direction, lane, distance: along, delta };
      }
    }
  }
  const { route, direction, lane, distance, pose, delta } = best;
  return {
    ...actor, route, direction, lane, distance, brake: false, indicator: null,
    speed: Math.max(1.5, actor.speed), cruise: 8.9,
    merge: { x: actor.x - pose.x, z: actor.z - pose.z, yaw: delta, weight: 1 },
  };
}
