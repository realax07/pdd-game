import { alongPath, junctions, nearestOnPath, streets, trafficRoutes } from './district.mjs';
import { measure } from './simulation.mjs';

const layout = [
  ['entuziastov', 'outerWestSouth', 'belt-west-lower', 20, 1, -9.5],
  ['altufevskoe', 'ostankino', 'sokolniki-north', 19, 1, -10.88],
  ['kutuzovsky', 'outerEast', 'belt-east', 23, -1, -9],
];

export const busLaneBoundary = 3.54;
export const busLaneCenter = 5.25;

export const busLanes = layout.map(([streetId, node, exitId, routeIndex, routeDirection, line]) => {
  const street = streets.find(({ id }) => id === streetId);
  const exitStreet = streets.find(({ id }) => id === exitId);
  const center = junctions.find(({ id }) => id === node);
  const direction = street.to === node ? 1 : -1;
  const incoming = alongPath(street, direction > 0 ? street.length : 0);
  const outbound = exitStreet.from === node;
  const exit = alongPath(exitStreet, outbound ? 0 : exitStreet.length);
  const route = trafficRoutes[routeIndex];
  const approach = alongPath(street, direction > 0 ? street.length - 38 : 38);
  return { id: streetId, node, street, direction, line, route, routeDirection,
    routeApproach: nearestOnPath(route, approach).along,
    origin: { x: center.x, z: center.z, yaw: incoming.yaw + (direction < 0 ? Math.PI : 0) },
    exit: { x: center.x, z: center.z, yaw: exit.yaw + (outbound ? 0 : Math.PI), half: exitStreet.half },
    start: -76, dashed: -29,
  };
});

export const busLaneStation = (lane, along) => lane.direction > 0 ? lane.street.length + along : -along;

export function busRouteOffset(lane, distance) {
  const length = lane.route.length;
  const ahead = (distance - lane.routeApproach) * lane.routeDirection;
  const along = ((ahead + length * 1.5) % length) - length * 0.5 - 38;
  const progress = Math.max(0, Math.min(1, (along - lane.start + 17) / 17, (17 - along) / 22));
  return progress * progress * (3 - 2 * progress) * (busLaneCenter - 1.83);
}

function busConflict(lane, car, along, vehicles) {
  return vehicles.some((vehicle) => {
    if (vehicle.model !== 'bus' || Math.cos(vehicle.yaw - lane.origin.yaw) < 0.85 || vehicle.speed < 0.7) return false;
    const position = measure(lane.origin, vehicle);
    if (position.side < busLaneBoundary || position.side > lane.street.half) return false;
    const gap = along - position.along - ((car.length ?? 4.7) + (vehicle.length ?? 11.8)) / 2;
    const closing = vehicle.speed - Math.max(0, car.speed);
    return position.along <= along + 1.4 && gap < 0.8 + Math.max(0, closing) * 1.8;
  });
}

function laneExit(lane, pose, along, side) {
  const outgoing = measure(lane.exit, pose);
  if (outgoing.along > lane.street.half + 4 && outgoing.side > 0.15 && outgoing.side < lane.exit.half
    && Math.cos(pose.yaw - lane.exit.yaw) > 0.8) return 'right';
  if (along > 13 || side < -13 || side > 21) return 'other';
  return null;
}

export function updateBusLane(state, lane, car, vehicles, dt) {
  const { along, side } = measure(lane.origin, car);
  const aligned = Math.cos(car.yaw - lane.origin.yaw) > 0.75;
  const approaching = along >= lane.start - 5 && along < lane.line && side > 0.15 && side < lane.street.half && aligned;
  const marked = approaching && along >= lane.start;
  const outer = marked && side > busLaneBoundary + 0.24;
  const inner = approaching && side < busLaneBoundary - 0.18;
  const violations = [];

  if (outer) {
    if (along < lane.dashed && !state.solid) {
      state.solid = true;
      violations.push('solid');
    }
    if (!state.outer && busConflict(lane, car, along, vehicles)) violations.push('traffic');
    if (along >= lane.dashed) {
      state.dashedFrom ??= along;
      if (side > lane.street.half - 1.25 && Math.abs(car.speed) < 0.14 && along < lane.line - 4) {
        state.curbTime = (state.curbTime ?? 0) + dt;
        state.curbStop ||= state.curbTime >= 1.2;
      } else state.curbTime = 0;
    }
    state.outer = true;
    state.laneBeforeTurn = 'outer';
  } else if (inner) {
    if (state.outer && !state.solid && !state.curbStop && along - (state.dashedFrom ?? along) >= 8) violations.push('through');
    state.outer = false;
    state.dashedFrom = null;
    state.curbStop = false;
    state.laneBeforeTurn = 'inner';
  }

  if (state.laneBeforeTurn && !state.exit) {
    state.exit = laneExit(lane, car, along, side);
    if (state.exit === 'right' && state.laneBeforeTurn === 'inner') violations.push('turn-lane');
    if (state.exit === 'other' && state.outer && !state.solid) violations.push('through');
  }
  return violations;
}

export function createBusLaneObserver() {
  let lane;
  let state;
  return (car, vehicles, dt) => {
    if (lane && (Math.hypot(car.x - lane.origin.x, car.z - lane.origin.z) > 88
      || measure(lane.origin, car).along < lane.start - 8)) lane = null;
    if (!lane) {
      lane = busLanes.find((candidate) => {
        if (Math.cos(car.yaw - candidate.origin.yaw) < 0.85) return false;
        const { along, side } = measure(candidate.origin, car);
        return along >= candidate.start - 5 && along < candidate.line - 0.5 && side > 0.15 && side < candidate.street.half;
      });
      state = {};
    }
    if (lane && state.exit && measure(lane.origin, car).along < lane.dashed - 5
      && Math.cos(car.yaw - lane.origin.yaw) > 0.9) state = {};
    return lane ? updateBusLane(state, lane, car, vehicles, dt) : [];
  };
}
