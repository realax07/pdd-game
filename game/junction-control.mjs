import { alongPath, junctions, obstructionAt, riverDistance, roadDistance, streets, surfaceAt } from './district.mjs';
import { normalStoppingDistance, roadGrip } from './braking.mjs';
import { measure, project } from './simulation.mjs';

const settings = {
  square: { main: 'station', boxed: true, offset: 5 },
  outerWest: { main: 'belt-west-lower', offset: 13 },
  easternParks: { main: 'volgogradsky', boxed: true, offset: 25 },
  north: { main: 'market-street', secondary: 'stop' },
  observatory: { main: 'university-radial', secondary: 'yield' },
  northBridgeEast: { main: 'northern-bridge', secondary: 'yield' },
};

const incidentStreets = new Map(junctions.map(({ id }) =>
  [id, streets.filter(({ from, to }) => from === id || to === id)]));
const flashingSeconds = 3;
const yellowSeconds = 3;
const clearanceSeconds = 5;
const readySeconds = 2;
const slotLength = (site) => site.greenSeconds + yellowSeconds + clearanceSeconds;
const wrap = (time, duration) => ((time % duration) + duration) % duration;

function incomingArm(node, street) {
  const out = street.from === node.id;
  const edge = out ? street.spans[0] : street.spans.at(-1);
  const inward = (yaw) => Math.atan2(Math.sin(yaw + (out ? Math.PI : 0)), Math.cos(yaw + (out ? Math.PI : 0)));
  const yaw = inward(edge.yaw);
  const half = street.half;
  const first = node.id === 'circle' ? node.radius + 2.3 : Math.max(5.5, Math.min(9, node.radius + 0.6));
  const last = Math.min(street.length * 0.47, first + 45);
  for (let distance = first; distance <= last; distance += 0.5) {
    const point = alongPath(street, out ? distance : street.length - distance);
    const lineOrigin = { ...point, yaw: inward(point.yaw) };
    const pole = project(lineOrigin, half + 0.7, 0);
    if (surfaceAt(pole).type !== 'sidewalk' || obstructionAt(pole, 0.5) || riverDistance(pole) < 1.8) continue;
    if ([0.26, half * 0.5, half - 0.27].some((side) => roadDistance(project(lineOrigin, side, 0)) > -0.02)) continue;
    if ([half + 0.36, half + 0.7].some((side) => surfaceAt(project(lineOrigin, side, -1)).type === 'road')) continue;
    const origin = { ...project(lineOrigin, 0, distance), yaw: lineOrigin.yaw };
    return { street, origin, lineOrigin, approach: yaw, line: -distance, straight: edge.span, half };
  }
  throw new Error(`У перекрёстка ${node.id} нет места для светофора на улице ${street.id}.`);
}

function groupApproaches(arms, primary, roundabout) {
  const available = new Set([primary, ...arms]);
  const groups = [];
  while (available.size) {
    const first = available.values().next().value;
    available.delete(first);
    const opposite = roundabout ? undefined : [...available]
      .filter((other) => Math.cos(first.approach - other.approach) < -0.94)
      .sort((a, b) => Math.cos(first.approach - a.approach) - Math.cos(first.approach - b.approach))[0];
    if (opposite) available.delete(opposite);
    groups.push(opposite ? [first, opposite] : [first]);
  }
  return groups;
}

export const controlledJunctions = junctions.filter(({ id }) => incidentStreets.get(id).length >= 3).map((node, index) => {
  const { main, boxed, offset, secondary } = settings[node.id] ?? {};
  const arms = incidentStreets.get(node.id).map((street) => incomingArm(node, street));
  const primary = arms.find(({ street }) => street.id === main) ?? arms.reduce((a, b) => a.half >= b.half ? a : b);
  const roundabout = node.id === 'circle';
  const groups = groupApproaches(arms, primary, roundabout);
  const opposingFor = (arm) => arms.find((other) => Math.cos(other.approach - arm.approach) < -0.97);
  const approaches = arms.map((arm, direction) => {
    const axis = groups.findIndex((group) => group.includes(arm));
    const conflict = arms.filter((other) => Math.abs(Math.cos(other.approach - arm.approach)) < 0.86);
    const entryWidth = Math.max(node.radius, ...conflict.map((other) => other.half / Math.abs(Math.sin(other.approach - arm.approach))));
    const entry = Math.min(-entryWidth * (roundabout ? 1 : 0.94), arm.line + 1);
    const sign = secondary ? axis === 0 ? 'main' : secondary : null;
    return { ...arm, id: `${node.id}:${direction}`, direction, axis, entry, sign,
      flashingExercise: sign === 'stop' ? 'flashing-stop' : sign === 'yield' ? 'flashing-junction' : null,
      queue: Boolean(boxed && arm.straight >= 30 && opposingFor(arm)?.straight >= 24) };
  });
  return { id: `junction:${node.id}`, node: node.id, kind: 'signalJunction',
    origin: { x: node.x, z: node.z, yaw: primary.approach }, approaches, boxed: Boolean(boxed), roundabout,
    phases: groups.length, greenSeconds: groups.length < 3 ? 16 : 9.5, offset: offset ?? (index * 17) % 47 };
});

export function junctionTemplate(approach) {
  return `Site_signal_${approach.half.toFixed(2).replace('.', '_')}${approach.sign ? '_' + approach.sign : ''}`;
}

const junctionColor = { red: 0, yellow: 1, green: 2, 'red-yellow': 3 };
export const junctionIsClosed = (signal) => signal === 'red' || signal === 'red-yellow';

export function junctionLamp(signal, seconds) {
  if (signal === 'flashing-green' || signal === 'flashing-yellow') {
    return Math.floor(seconds * 2) % 2 ? -1 : junctionColor[signal.slice('flashing-'.length)];
  }
  return junctionColor[signal] ?? -1;
}

export function junctionSignal(site, axis, seconds) {
  const yellowEnd = site.greenSeconds + yellowSeconds;
  const slot = slotLength(site);
  const cycle = slot * site.phases;
  const time = wrap(seconds + site.offset - axis * slot, cycle);
  if (time < site.greenSeconds - flashingSeconds) return 'green';
  if (time < site.greenSeconds) return 'flashing-green';
  if (time < yellowEnd) return 'yellow';
  if (time >= cycle - readySeconds) return 'red-yellow';
  return 'red';
}

export function createJunctionSignals() {
  const flashingStarts = new Map();
  const regularStarts = new Map();
  return {
    signalAt(site, axis, seconds) {
      const flashAt = flashingStarts.get(site.id);
      if (flashAt !== undefined && seconds >= flashAt) return 'flashing-yellow';
      const regularAt = regularStarts.get(site.id);
      if (regularAt === undefined) return junctionSignal(site, axis, seconds);
      if (seconds < regularAt) return axis === 0 && seconds >= regularAt - readySeconds ? 'red-yellow' : 'red';
      return junctionSignal(site, axis, seconds - regularAt - site.offset);
    },
    startFlashing(site, seconds, immediate = false) {
      const readyAt = Math.max(seconds, regularStarts.get(site.id) ?? seconds);
      const local = readyAt - (regularStarts.get(site.id) ?? -site.offset);
      // Switch at the end of the current all-red interval instead of interrupting an active direction.
      const wait = wrap(slotLength(site) - readySeconds - local, slotLength(site));
      flashingStarts.set(site.id, immediate ? seconds : readyAt + wait);
    },
    restore(site, seconds) {
      const flashAt = flashingStarts.get(site.id);
      if (flashAt !== undefined && seconds >= flashAt) regularStarts.set(site.id, seconds + clearanceSeconds);
      flashingStarts.delete(site.id);
    },
    reset() {
      flashingStarts.clear();
      regularStarts.clear();
    },
  };
}

const cellSize = 90;
const maxLineDistance = Math.max(...controlledJunctions.flatMap(({ approaches }) => approaches.map(({ line }) => -line)));
const controlCells = Map.groupBy(controlledJunctions, ({ origin }) =>
  `${Math.floor(origin.x / cellSize)}:${Math.floor(origin.z / cellSize)}`);

function nearbySites(pose, range) {
  const sites = [];
  for (let x = Math.floor((pose.x - range) / cellSize); x <= Math.floor((pose.x + range) / cellSize); x++) {
    for (let z = Math.floor((pose.z - range) / cellSize); z <= Math.floor((pose.z + range) / cellSize); z++) {
      const cell = controlCells.get(`${x}:${z}`);
      if (cell) sites.push(...cell);
    }
  }
  return sites;
}

export function approachOf(pose, range, includePast = 8) {
  let best;
  const search = range + maxLineDistance + 4;
  for (const site of nearbySites(pose, search)) {
    if ((pose.x - site.origin.x) ** 2 + (pose.z - site.origin.z) ** 2 > search ** 2) continue;
    for (const approach of site.approaches) {
      if (Math.cos(pose.yaw - approach.origin.yaw) < 0.81) continue;
      const { side, along } = measure(approach.origin, pose);
      if (side <= 0.15 || side >= approach.half || along < approach.line - range || along > includePast) continue;
      const reach = (pose.length ?? 4.7) / 2;
      const score = Math.abs(along - approach.line) + 2 * Math.abs(side - Math.min(3.2, approach.half / 2));
      if (!best || score < best.score) best = { site, approach, along, side, front: along + reach, score };
    }
  }
  return best;
}

function majorTraffic(site, pose, vehicles) {
  return vehicles.some((vehicle) => {
    if (vehicle === pose || pose.id && vehicle.id === pose.id || vehicle.speed < 0.6
      || (vehicle.x - site.origin.x) ** 2 + (vehicle.z - site.origin.z) ** 2 > 47 ** 2) return false;
    return site.approaches.some(({ sign, origin, half }) => {
      if (sign !== 'main' || Math.cos(origin.yaw - vehicle.yaw) < 0.84) return false;
      const { side, along } = measure(origin, vehicle);
      return side > 0.15 && side < half && along <= 7 && along + vehicle.speed * 2.45 > -9;
    });
  });
}

const signsApply = (signal) => !signal || signal === 'flashing-yellow';

export function updateJunctionApproach(state, match, car, vehicles, dt, signal) {
  const { site, approach, front } = match;
  const { line, entry, sign } = approach;
  const remaining = line - front;
  if (remaining > 6) {
    state.stopped = 0;
    state.crossedLine = false;
    state.entered = false;
  }
  const bySigns = signsApply(signal);
  if (sign === 'stop' && remaining >= -0.15 && remaining <= 3.8 && Math.abs(car.speed) <= 0.12) state.stopped += dt;
  if (signal === 'yellow' && state.signal !== 'yellow') {
    state.yellowException = normalStoppingDistance(state.speed ?? car.speed, car.vehicle?.brake, roadGrip(car.surface ?? 'road', false))
      > Math.max(0, line - (state.front ?? front)) + 0.15;
  }
  const crossedLine = state.front !== undefined && state.front <= line && front > line && car.speed > 0.08 && !state.crossedLine;
  const entered = state.front !== undefined && state.front <= entry && front > entry && car.speed > 0.08 && !state.entered;
  state.front = front;
  state.speed = car.speed;
  state.signal = signal;
  state.crossedLine ||= crossedLine;
  state.entered ||= entered;
  state.missedStop = bySigns && crossedLine && sign === 'stop' && state.stopped < 0.22;
  state.missedYield = bySigns && entered && (sign === 'stop' || sign === 'yield') && majorTraffic(site, car, vehicles);
  if (crossedLine && junctionIsClosed(signal)) return 'drive-red-signal';
  if (crossedLine && signal === 'yellow' && !state.yellowException) return 'drive-yellow-signal';
  if (state.missedStop) return 'drive-stop-sign';
  if (state.missedYield) return 'drive-junction-yield';
  return null;
}

export function createJunctionObserver(signalAt = junctionSignal) {
  let id;
  let state;
  return (car, vehicles, dt, seconds, gradedApproach) => {
    const match = approachOf(car, 39);
    if (id !== match?.approach.id) {
      id = match?.approach.id;
      state = { stopped: 0, crossedLine: false, entered: false };
    }
    if (!match) return;
    const error = updateJunctionApproach(state, match, car, vehicles, dt, signalAt(match.site, match.approach.axis, seconds));
    if (match.approach !== gradedApproach || !['drive-stop-sign', 'drive-junction-yield'].includes(error)) return error;
  };
}

export function trafficControl(actor, vehicles, dt, seconds, signalAt = junctionSignal) {
  const match = approachOf(actor, 36, 1);
  if (!match) {
    delete actor.junctionControl;
    return null;
  }
  const { site, approach, front } = match;
  const { line, entry, sign, axis } = approach;
  const remaining = line - front;
  const entryRemaining = entry - front;
  const beforeLine = remaining >= -0.08;
  if (!beforeLine && (!sign || sign === 'main' || entryRemaining <= 0)) return null;
  const signal = signalAt(site, axis, seconds);
  const bySigns = signsApply(signal);
  const state = actor.junctionControl?.id === approach.id ? actor.junctionControl : { id: approach.id, stopped: 0 };
  actor.junctionControl = state;
  if (remaining > 4) state.stopped = 0;
  if (sign === 'stop' && beforeLine && remaining < 1.8 && actor.speed <= 0.17) state.stopped += dt;
  if (signal === 'yellow' && state.signal !== 'yellow') {
    state.yellowException = normalStoppingDistance(actor.speed) > Math.max(0, remaining) + 0.15;
  }
  state.signal = signal;
  const waitAtLine = beforeLine && (junctionIsClosed(signal) || signal === 'yellow' && !state.yellowException
    || bySigns && sign === 'stop' && state.stopped < 0.32);
  const waitAtEntry = bySigns && (sign === 'stop' || sign === 'yield') && entryRemaining > 0 && majorTraffic(site, actor, vehicles);
  if (!waitAtLine && !waitAtEntry) return null;
  const distance = waitAtLine ? remaining - 0.85 : entryRemaining - 0.65;
  return { target: Math.sqrt(7.5 * Math.max(0, distance)), waiting: true };
}
