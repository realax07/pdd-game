import { alongPath, circleTrafficRoute, junctions, nearestOnPath, trafficRoutes, tramRoute, tramStops, urbanTrafficRouteCount } from './district.mjs';
import { tram } from './crossing-driving.mjs';
import { trafficControl } from './junction-control.mjs';
import { episodeVehicle, measure, project } from './simulation.mjs';
import { footprint, footprintsOverlap, movingFootprintsOverlap } from './vehicle-collision.mjs';
import { busLanes, busRouteOffset } from './bus-lanes.mjs';

const fleet = [
  ['wagon', 0xd1c1aa], ['hatch', 0xa7463e], ['crossover', 0x58728a], ['sedan', 0xc5cacc],
  ['wagon', 0x738377], ['hatch', 0x705480], ['crossover', 0x9f835b], ['sedan', 0x364653],
  ['hatch', 0xaab596], ['sedan', 0x895347], ['wagon', 0x456d80], ['crossover', 0xbcc1b7],
];
const wrap = (distance, length) => (distance % length + length) % length;
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const routeJunctions = new Map(trafficRoutes.map((route) => [route, junctions.filter(({ id }) => route.stations.has(id))
  .map((node) => ({ ...node, along: nearestOnPath(route, node).along, clearance: node.radius + (node.radius >= 8.5 ? 8 : 3.5) }))]));

function junctionDistance(actor, junction) {
  const { route, distance, direction } = actor;
  const ahead = wrap((junction.along - distance) * direction, route.length);
  return ahead > route.length - junction.clearance - 2.5 ? ahead - route.length : ahead;
}

export function trafficPose(route, distance, direction, lane) {
  const sample = (offset) => alongPath(route, wrap(distance + offset, route.length));
  const at = sample(0);
  const ahead = sample(1.2 * direction);
  const behind = sample(-1.2 * direction);
  const yaw = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
  return { ...project({ ...at, yaw }, lane, 0), yaw };
}

const tramDwell = 8;

export function tramAvailable(actors, site) {
  return actors.some(({ atStop, stopTime }) => atStop === site.id && stopTime < tramDwell - 2.5);
}

export function createTraffic(practiceStop, practiceLane, busLead = true) {
  const trams = [practiceStop ?? tramStops[0], tramStops.at(-1)].map((stop, index) => {
    const distance = stop.trackAt;
    return { ...tram, ...trafficPose(tramRoute, distance, 1, tram.lane), id: `traffic-tram-${index}`,
      route: tramRoute, direction: 1, distance, speed: 0, cruise: 8.6, brake: true,
      nextStop: tramStops.indexOf(stop), atStop: stop.id, stopTime: 0 };
  });
  const buses = busLanes.map((busLane, index) => {
    const { route, routeApproach, routeDirection: direction } = busLane;
    const practice = busLane === practiceLane;
    const offset = practice ? busLead ? 7 : -61 : -10 - index * 36;
    const actor = { id: `traffic-bus-${index}`, model: 'bus', color: 0xb67955, route, direction, busLane,
      distance: wrap(routeApproach + direction * offset, route.length), lane: 1.83,
      speed: 7.3, cruise: 8.6, brake: false, length: 11.8, width: 2.51 };
    return { ...actor, ...routePose(actor, actor.distance) };
  });
  const serviceVehicles = [...trams, ...buses];
  const actors = [];
  const cityRoutes = Array.from({ length: 24 }, (_, index) => trafficRoutes[index % urbanTrafficRouteCount]);
  const expansionRoutes = trafficRoutes.slice(urbanTrafficRouteCount)
    .flatMap((route) => Array(Math.max(2, Math.round(route.length / 560))).fill(route));
  for (const [index, route] of [...cityRoutes, circleTrafficRoute, ...expansionRoutes].entries()) {
    const [model, color] = fleet[index % fleet.length];
    const onCircle = route === circleTrafficRoute;
    const direction = !onCircle && index % 3 === 1 ? -1 : 1;
    let distance = route.length * ((0.19 + index * 0.231) % 1);
    const lane = index % 3 === 0 ? 2.6 : 1.83;
    const cruise = onCircle ? 6.2 : 7.1 + index % 5;
    let pose = trafficPose(route, distance, direction, lane);
    const entries = routeJunctions.get(route) ?? [];
    while (entries.some((entry) => Math.abs(junctionDistance({ route, direction, distance }, entry)) <= entry.clearance)
      || [...actors, ...serviceVehicles].some((actor) => footprintsOverlap(footprint(pose, 0.45), footprint(actor)))) {
      distance = wrap(distance + 7.3, route.length);
      pose = trafficPose(route, distance, direction, lane);
    }
    actors.push({
      id: `traffic-${index}`, model, color, route, direction, distance, lane, cruise, speed: cruise * 0.7,
      brake: false, ...pose,
    });
  }
  return [...actors, ...serviceVehicles];
}

function follow(actor, others) {
  let target = actor.cruise;
  for (const other of others) {
    if (other.id === actor.id) continue;
    if (Math.abs(actor.x - other.x) > 26 || Math.abs(actor.z - other.z) > 26) continue;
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

function routePose(actor, distance, weight = actor.merge?.weight ?? 0) {
  const laneOffset = actor.busLane ? busRouteOffset(actor.busLane, distance) : 0;
  const pose = trafficPose(actor.route, distance, actor.direction, actor.lane + laneOffset);
  if (weight) {
    pose.x += actor.merge.x * weight;
    pose.z += actor.merge.z * weight;
    pose.yaw += actor.merge.yaw * weight;
  }
  return pose;
}

function crossesStraight(actor, junction) {
  const approach = routePose(actor, junction.along - junction.clearance * actor.direction, 0);
  const exit = routePose(actor, junction.along + junction.clearance * actor.direction, 0);
  return Math.cos(exit.yaw - approach.yaw) > 0.985 && Math.abs(measure(approach, exit).side) < 0.7;
}

function reserveIntersections(actors, targets, controls) {
  const approaches = new Map();
  actors.forEach((actor, index) => {
    if (controls[index]?.waiting) return;
    for (const junction of routeJunctions.get(actor.route) ?? []) {
      const distance = junctionDistance(actor, junction);
      const remaining = distance - junction.clearance;
      if (remaining >= 18) continue;
      if (!approaches.has(junction.id)) approaches.set(junction.id, []);
      approaches.get(junction.id).push({ index, distance, remaining, junction });
    }
  });
  for (const drivers of approaches.values()) {
    drivers.sort((a, b) => a.distance - b.distance);
    const [leader, ...waiting] = drivers;
    const first = actors[leader.index];
    let oppositeReserved = false;
    for (const { index, remaining, junction } of waiting) {
      const actor = actors[index];
      const opposing = Math.cos(first.yaw - actor.yaw) < -0.985;
      const sidewaysClearance = ((first.width ?? 1.94) + (actor.width ?? 1.94)) / 2 + 0.5;
      if (!oppositeReserved && opposing && Math.abs(measure(first, actor).side) > sidewaysClearance
        && crossesStraight(first, leader.junction) && crossesStraight(actor, junction)) {
        oppositeReserved = true;
        continue;
      }
      // Keep vehicles outside the junction while the leading one clears it.
      targets[index] = Math.min(targets[index], Math.sqrt(7 * Math.max(0, remaining)));
    }
  }
}

function stopTram(actor, dt, heldStop) {
  if (actor.nextStop === undefined) return null;
  const stop = tramStops[actor.nextStop];
  const delta = stop.trackAt - actor.distance;
  const distance = Math.abs(delta) <= 0.01 ? 0 : wrap(delta, actor.route.length);
  if (distance > 24) return null;
  if (distance > 0.01) return { target: Math.sqrt(5.2 * distance), distance };
  actor.atStop = stop.id;
  actor.stopTime += dt;
  if (actor.stopTime < tramDwell || heldStop === stop.id) return { target: 0, distance: 0 };
  delete actor.atStop;
  actor.stopTime = 0;
  actor.nextStop = (actor.nextStop + 1) % tramStops.length;
  return null;
}

export function advanceTraffic(actors, obstacles, dt, seconds, signalAt, heldStop) {
  if (dt <= 0) return;
  const others = [...actors, ...obstacles];
  const controls = seconds === undefined ? [] : actors.map((actor) => trafficControl(actor, others, dt, seconds, signalAt));
  const tramTargets = actors.map((actor) => stopTram(actor, dt, heldStop));
  const targets = actors.map((actor, index) => Math.max(0, Math.min(follow(actor, others), controls[index]?.target ?? Infinity,
    tramTargets[index]?.target ?? Infinity)));
  reserveIntersections(actors, targets, controls);
  const occupied = others.map((actor) => footprint(actor));
  for (let index = 0; index < actors.length; index++) {
    const actor = actors[index];
    const target = targets[index];
    const rate = target < actor.speed ? 8.2 : 2.1;
    const nextSpeed = actor.speed + Math.sign(target - actor.speed) * Math.min(Math.abs(target - actor.speed), rate * dt);
    const toStop = tramTargets[index]?.distance ?? Infinity;
    const travel = Math.min(nextSpeed * dt, toStop);
    const distance = wrap(actor.distance + travel * actor.direction, actor.route.length);
    const speed = travel === toStop ? 0 : nextSpeed;
    const weight = Math.max(0, (actor.merge?.weight ?? 0) - dt * 0.34);
    const next = routePose(actor, distance, weight);
    if (movingFootprintsOverlap(actor, next, occupied.filter((_, other) => other !== index))) {
      actor.brake = true;
      actor.speed = 0;
      continue;
    }
    actor.brake = actor.speed - target > 0.5;
    Object.assign(actor, next, { speed, distance });
    if (weight) actor.merge.weight = weight;
    else delete actor.merge;
    occupied[index] = footprint(actor);
  }
}

export function scriptedTraffic(episode) {
  const actor = episodeVehicle(episode);
  if (!actor || !['car', 'bus'].includes(actor.kind)) return null;
  const speed = episode.actorBraking ? 0 : actor.speed
    ?? ((episode.actorSeconds ?? episode.seconds) > 0.45 ? episode.variant.otherSpeed * (episode.scenario.id === 'lane' ? 1.25 : 1) : 0);
  const id = episode.scenario.id;
  const readyToMerge = episode.site?.access ? actor.side > 29 : id !== 'following-gap' && (actor.side < -28 || (id === 'arrow-right' && actor.side > 28)
    || (actor.along < -29 && id === 'left') || actor.along > 30);
  return {
    id: actor.id, x: actor.x, z: actor.z, yaw: actor.yaw,
    speed, brake: episode.actorBraking || ['crosswalk-queue', 'rail-queue', 'blocked-junction'].includes(id) && speed === 0,
    readyToMerge, model: actor.kind === 'bus' ? 'bus' : 'crossover', color: 0xb67955,
    indicator: actor.indicator, ...(actor.length ? { length: actor.length, width: actor.width } : {}),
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
