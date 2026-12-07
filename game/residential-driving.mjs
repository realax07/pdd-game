import { nearestOnPath, residentialAccesses, residentialRoutes } from './district.mjs';
import { measure, project } from './simulation.mjs';

export const parkingSeconds = 300;
const parkingAreas = residentialAccesses.filter((zone) => !zone.route || zone === zone.route.gates[0]);

export function insideResidentialZone(zone, pose) {
  if (zone.route) return insideRoute(zone.route, pose);
  return insideAccess(zone, pose);
}

function insideAccess(zone, pose) {
  const { along, side } = measure(zone.origin, pose);
  if (along > zone.boundary) return false;
  return along >= -zone.access.length && Math.abs(side) <= zone.access.half
    || Boolean(zone.turnaround && Math.hypot(pose.x - zone.turnaround.x, pose.z - zone.turnaround.z) <= zone.turnaround.radius);
}

function insideRoute(route, pose) {
  return route.gates.every(({ origin, boundary }) => measure(origin, pose).along <= boundary)
    && (nearestOnPath(route.road, pose).distance2 <= route.road.half ** 2
      || nearestOnPath(route.bay, pose).distance2 <= route.bay.half ** 2);
}

export function updateParking(state, car, dt) {
  state.stopped = (state.stopped ?? 0) + dt;
  state.engineOn = car.engineRunning === false ? 0 : (state.engineOn ?? 0) + dt;
  if (state.stopped <= parkingSeconds || state.engineOn < 2 || state.recorded) return false;
  state.recorded = true;
  return true;
}

export function createResidentialParkingObserver() {
  let parked;
  return (car, vehicles, dt) => {
    if (Math.abs(car.speed) > 0.1) {
      parked = null;
      return null;
    }
    const zone = parkingAreas.find((candidate) => {
      const gates = candidate.route?.gates ?? [candidate];
      return gates.every(({ origin, boundary }) => measure(origin, car).along < boundary - 3.5)
        && insideResidentialZone(candidate, car);
    });
    const queued = zone && vehicles.some((vehicle) => {
      if (vehicle.kind === 'pedestrian') return false;
      const { side, along } = measure(car, vehicle);
      return Math.abs(side) < 1.65 && along > 0 && along < 9;
    });
    if (!zone || queued) {
      parked = null;
      return null;
    }
    if (parked?.zone !== zone || Math.hypot(car.x - parked.x, car.z - parked.z) > 0.7) {
      parked = { zone, x: car.x, z: car.z };
    }
    if (!updateParking(parked, car, dt)) return null;
    return zone.kind === 'residentialExit' ? 'idle-parking' : 'courtyard-idle-parking';
  };
}

function gateCrossing(gate, previous, current) {
  const before = measure(gate.origin, previous);
  const after = measure(gate.origin, current);
  if ((before.along <= gate.boundary) === (after.along <= gate.boundary)) return null;
  const fraction = (gate.boundary - before.along) / (after.along - before.along);
  const side = before.side + (after.side - before.side) * fraction;
  if (Math.abs(side) > gate.access.half + 0.25) return null;
  return after.along > gate.boundary ? 'exit' : 'entry';
}

export function updateResidentialVisit(state, route, car, dt) {
  const previous = state.previous;
  state.previous = { x: car.x, z: car.z };
  if (!previous) return null;
  if (!state.entrance && Math.hypot(car.x - route.parking.x, car.z - route.parking.z) > route.road.length) return null;
  for (const gate of route.gates) {
    const crossing = gateCrossing(gate, previous, car);
    if (crossing === 'entry') {
      state.entrance = gate;
      state.parked = false;
      state.stopped = 0;
    } else if (crossing === 'exit' && state.entrance) {
      const through = state.entrance !== gate;
      state.entrance = null;
      return { through, parked: state.parked };
    }
  }
  if (!state.entrance) return null;
  if (nearestOnPath(route.road, car).distance2 > (route.road.half + 10) ** 2) {
    state.entrance = null;
    return null;
  }
  const { side, along } = measure(route.parking, car);
  const inBay = Math.abs(side) < 0.65 && Math.abs(along) < 1.35
    && Math.abs(Math.cos(car.yaw - route.parking.yaw)) > 0.93;
  state.stopped = inBay && Math.abs(car.speed) < 0.1 ? state.stopped + dt : 0;
  if (state.stopped >= 5) state.parked = true;
  return null;
}

export function residentialActor(episode, time) {
  const { site: zone, variant } = episode;
  const travel = Math.max(0, time - 0.35);
  if (variant.residentialWalker) {
    const side = Math.max(-13, 9.5 - travel * variant.walkingSpeed);
    return { kind: 'person', side, along: zone.walkLine, yaw: zone.origin.yaw + Math.PI / 2,
      walking: travel > 0 && side > -13 };
  }
  const speed = variant.otherSpeed * 0.81;
  return { kind: 'car', side: -36 + travel * speed, along: zone.roadLine + 1.9,
    yaw: zone.origin.yaw - Math.PI / 2, speed };
}

function conflictsWithTraffic(zone, previous, front, vehicles) {
  return vehicles.some((vehicle) => {
    if (vehicle.kind === 'pedestrian' || vehicle.speed < 0.45 || Math.abs(Math.cos(vehicle.yaw - zone.origin.yaw)) > 0.38) return false;
    const p = measure(zone.origin, vehicle);
    if (Math.abs(p.along) >= zone.street.half + 0.15) return false;
    const limit = Math.max(zone.roadLine - 0.18, p.along - (vehicle.width ?? 1.94) / 2 - 0.52);
    if (previous.along > limit || front.along < limit) return false;
    const direction = -Math.sign(Math.sin(vehicle.yaw - zone.origin.yaw));
    const length = vehicle.length ?? 4.7;
    const distance = (front.side - p.side) * direction - length / 2;
    return distance >= -length - 1.35 && distance <= 1.7 + vehicle.speed * 1.65;
  });
}

export function checkResidentialDriving(state, zone, car, vehicles, checkSpeed = true) {
  const errors = [];
  if (checkSpeed && Math.abs(car.speed) * 3.6 > 20.5 && !state.speeding && insideResidentialZone(zone, car)) {
    state.speeding = true;
    errors.push('speed');
  }
  const front = measure(zone.origin, project(car, 0, (car.length ?? 4.64) / 2));
  if (front.along < zone.walkLine - 1.4 && Math.abs(front.side) < zone.access.half) state.approached = true;
  const previous = state.front;
  state.front = front;
  if (!state.approached || !previous || Math.abs(front.side) > zone.access.half + 2.2) return errors;
  if (!state.vehicle && car.speed > 0.08 && front.along > previous.along && conflictsWithTraffic(zone, previous, front, vehicles)) {
    state.vehicle = true;
    errors.push('vehicle');
  }
  if (!state.pedestrian && (Math.abs(car.speed) > 0.08 || car.bump === 'traffic') && vehicles.some((vehicle) => {
    if (vehicle.kind !== 'pedestrian') return false;
    const p = measure(zone.origin, vehicle);
    return Math.abs(p.along - zone.walkLine) < 0.72 && Math.abs(p.side - front.side) < (car.width ?? 1.9) / 2 + 0.68
      && front.along >= p.along - 0.75 && front.along <= p.along + 0.95;
  })) {
    state.pedestrian = true;
    errors.push('pedestrian');
  }
  return errors;
}

export function createResidentialObserver() {
  let zone;
  let lastInside;
  let progress;
  return (car, vehicles, gradedZone) => {
    const inside = residentialAccesses.find((candidate) => insideAccess(candidate, car));
    if (inside && (zone !== inside || lastInside !== inside)) {
      zone = inside;
      progress = {};
    }
    lastInside = inside;
    if (!zone) return [];
    const { along, side } = measure(zone.origin, car);
    if (Math.abs(side) > zone.access.half + 7 || along > zone.street.half + 5 || along < -zone.access.length - 10) {
      zone = null;
      return [];
    }
    const errors = checkResidentialDriving(progress, zone, car, vehicles, !zone.route);
    if (zone === gradedZone) return [];
    return zone.kind === 'courtyardExit' ? errors.map((error) => `courtyard-${error}`) : errors;
  };
}

export function createResidentialRouteObserver() {
  const visits = residentialRoutes.map((route) => ({ route, state: {} }));
  return (car, dt, gradedZone) => {
    const errors = [];
    for (const { route, state } of visits) {
      const visit = updateResidentialVisit(state, route, car, dt);
      if (visit?.through && !visit.parked) errors.push(route.signed ? 'through' : 'courtyard-through');
      const inside = Math.hypot(car.x - route.parking.x, car.z - route.parking.z) <= route.road.length && insideRoute(route, car);
      if (!inside && !state.entrance) state.speeding = false;
      if (inside && !state.speeding && Math.abs(car.speed) * 3.6 > 20.5) {
        state.speeding = true;
        if (gradedZone?.route !== route) errors.push(route.signed ? 'speed' : 'courtyard-speed');
      }
    }
    return errors;
  };
}
