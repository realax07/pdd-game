import { residentialAccesses } from './district.mjs';
import { measure, project } from './simulation.mjs';

export function insideResidentialZone(zone, pose) {
  const { along, side } = measure(zone.origin, pose);
  if (along > zone.boundary) return false;
  return along >= -zone.access.length && Math.abs(side) <= zone.access.half
    || Math.hypot(pose.x - zone.turnaround.x, pose.z - zone.turnaround.z) <= zone.turnaround.radius;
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

export function checkResidentialDriving(state, zone, car, vehicles) {
  const errors = [];
  if (insideResidentialZone(zone, car) && Math.abs(car.speed) * 3.6 > 20.5 && !state.speeding) {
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
    const inside = residentialAccesses.find((candidate) => insideResidentialZone(candidate, car));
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
    const errors = checkResidentialDriving(progress, zone, car, vehicles);
    if (zone === gradedZone) return [];
    return zone.kind === 'courtyardExit' ? errors.map((error) => `courtyard-${error}`) : errors;
  };
}
