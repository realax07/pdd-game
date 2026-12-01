import { junctions, obstructionAt, riverDistance, streets, surfaceAt } from './district.mjs';
import { normalStoppingDistance, roadGrip } from './braking.mjs';
import { measure, project } from './simulation.mjs';

const placements = [
  { node: 'square', main: 'station', signals: true, boxed: true, offset: 5 },
  { node: 'outerWest', main: 'belt-west-lower', signals: true, offset: 13 },
  { node: 'easternParks', main: 'volgogradsky', signals: true, boxed: true, offset: 25 },
  { node: 'north', main: 'market-street', secondary: 'stop' },
  { node: 'observatory', main: 'university-radial', secondary: 'yield' },
  { node: 'northBridgeEast', main: 'northern-bridge', secondary: 'yield' },
];

export const controlledJunctions = placements.map(({ node, main, signals, boxed, offset, secondary }) => {
  const { x, z } = junctions.find(({ id }) => id === node);
  const arms = streets.filter(({ from, to }) => from === node || to === node).map((street) => {
    const out = street.from === node;
    const edge = out ? street.spans[0] : street.spans.at(-1);
    const yaw = edge.yaw + (out ? Math.PI : 0);
    return { street, origin: { x, z, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) }, straight: edge.span, half: street.half };
  });
  const primary = arms.find(({ street }) => street.id === main);
  const approaches = arms.map((arm, direction) => {
    const axis = Math.abs(Math.cos(arm.origin.yaw - primary.origin.yaw)) > 0.8 ? 0 : 1;
    const distances = [9, 10, 11, 12, 13, 14, 15, 16];
    const distance = distances.find((at) => {
      const pole = project(arm.origin, arm.half + 0.7, -at);
      return surfaceAt(pole).type === 'sidewalk' && !obstructionAt(pole, 0.55) && riverDistance(pole) > 2;
    });
    if (!distance) throw new Error(`У перекрёстка ${node} нет места для оборудования на ${arm.street.id}.`);
    const exit = arms.find((other) => Math.cos(other.origin.yaw - arm.origin.yaw) < -0.97);
    const entry = -Math.max(...arms.filter((other) => Math.abs(Math.cos(other.origin.yaw - arm.origin.yaw)) < 0.6)
      .map((other) => other.half / Math.abs(Math.sin(other.origin.yaw - arm.origin.yaw))));
    return { ...arm, id: `${node}:${direction}`, direction, axis, line: -distance, entry,
      sign: signals ? null : axis === 0 ? 'main' : secondary,
      queue: Boolean(boxed && arm.straight >= 30 && exit?.straight >= 24) };
  });
  return { id: `junction:${node}`, node, kind: signals ? 'signalJunction' : 'priorityJunction',
    origin: primary.origin, approaches, boxed: Boolean(boxed), offset };
});

const greenSeconds = 16;
const yellowEnd = greenSeconds + 3;
const halfCycle = yellowEnd + 5;
const cycle = halfCycle * 2;

export const junctionColor = { red: 0, yellow: 1, green: 2, 'red-yellow': 3 };
export const junctionIsClosed = (signal) => signal === 'red' || signal === 'red-yellow';

export function junctionSignal(site, axis, seconds) {
  const time = ((seconds + site.offset + axis * halfCycle) % cycle + cycle) % cycle;
  if (time < greenSeconds) return 'green';
  if (time < yellowEnd) return 'yellow';
  if (time >= cycle - 2) return 'red-yellow';
  return 'red';
}

export function approachOf(pose, range, includePast = 8) {
  let best;
  for (const site of controlledJunctions) {
    if ((pose.x - site.origin.x) ** 2 + (pose.z - site.origin.z) ** 2 > (range + 1) ** 2) continue;
    for (const approach of site.approaches) {
      if (Math.cos(pose.yaw - approach.origin.yaw) < 0.81) continue;
      const { side, along } = measure(approach.origin, pose);
      if (side <= 0.15 || side >= approach.half || along < -range || along > includePast) continue;
      const reach = (pose.length ?? 4.7) / 2;
      if (!best || along < best.along) best = { site, approach, along, side, front: along + reach };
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

function updateApproach(state, match, car, vehicles, dt, seconds) {
  const { site, approach, front } = match;
  const { line, entry, sign, axis } = approach;
  const remaining = line - front;
  if (remaining > 6) {
    state.stopped = 0;
    state.crossedLine = false;
    state.entered = false;
  }
  if (sign === 'stop' && remaining >= -0.15 && remaining <= 3.8 && Math.abs(car.speed) <= 0.12) state.stopped += dt;
  const signal = site.kind === 'signalJunction' ? junctionSignal(site, axis, seconds) : null;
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
  if (crossedLine && junctionIsClosed(signal)) return 'drive-red-signal';
  if (crossedLine && signal === 'yellow' && !state.yellowException) return 'drive-yellow-signal';
  if (crossedLine && sign === 'stop' && state.stopped < 0.22) return 'drive-stop-sign';
  if (entered && (sign === 'stop' || sign === 'yield') && majorTraffic(site, car, vehicles)) return 'drive-junction-yield';
  return null;
}

export function createJunctionObserver() {
  let id;
  let state;
  return (car, vehicles, dt, seconds) => {
    const match = approachOf(car, 39);
    if (id !== match?.approach.id) {
      id = match?.approach.id;
      state = { stopped: 0, crossedLine: false, entered: false };
    }
    return match && updateApproach(state, match, car, vehicles, dt, seconds);
  };
}

export function trafficControl(actor, vehicles, dt, seconds) {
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
  const signal = site.kind === 'signalJunction' ? junctionSignal(site, axis, seconds) : null;
  const state = actor.junctionControl?.id === approach.id ? actor.junctionControl : { id: approach.id, stopped: 0 };
  actor.junctionControl = state;
  if (remaining > 4) state.stopped = 0;
  if (sign === 'stop' && beforeLine && remaining < 1.8 && actor.speed <= 0.17) state.stopped += dt;
  if (signal === 'yellow' && state.signal !== 'yellow') {
    state.yellowException = normalStoppingDistance(actor.speed) > Math.max(0, remaining) + 0.15;
  }
  state.signal = signal;
  const waitAtLine = beforeLine && (junctionIsClosed(signal) || signal === 'yellow' && !state.yellowException
    || sign === 'stop' && state.stopped < 0.32);
  const waitAtEntry = (sign === 'stop' || sign === 'yield') && entryRemaining > 0 && majorTraffic(site, actor, vehicles);
  if (!waitAtLine && !waitAtEntry) return null;
  const distance = waitAtLine ? remaining - 0.85 : entryRemaining - 0.65;
  return { target: Math.sqrt(7.5 * Math.max(0, distance)), waiting: true };
}
