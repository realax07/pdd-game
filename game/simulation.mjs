import { getScenario, variantOf } from './catalog.mjs';
import { alongPath, courtyardExits, junctions, residentialRoutes, residentialZones, streets, obstructionAt, roundaboutOrigin, start, surfaceAt, trainingStreet, tramStops } from './district.mjs';
import { evaluateAdvanced } from './advanced-driving.mjs';
import { busActor, circleActor, finishingGreenAt, progressPriority } from './priority-driving.mjs';
import { footprint, footprintsOverlap, movingFootprintsOverlap } from './vehicle-collision.mjs';
import { barrierAt, evaluateSafety, redYellowSignal, yellowSignal } from './safety-rules.mjs';
import { controlledCrossingLine, crossingActor, crossingSignal, evaluateCrossing, tramBoarding, tramStopLine } from './crossing-driving.mjs';
import { defaultVehicle } from './vehicles.mjs';
import { controlledJunctions, updateJunctionApproach } from './junction-control.mjs';
import { busLanes, updateBusLane } from './bus-lanes.mjs';
import { checkResidentialDriving, parkingSeconds, residentialActor, updateParking, updateResidentialVisit } from './residential-driving.mjs';
import { emergencyDeceleration, emergencyPressureRate, handbrakeDeceleration, handbrakePressureRate,
  normalDeceleration, normalStoppingDistance, roadGrip, servicePressureRate } from './braking.mjs';

export const START = start;

export function project(origin, side, along) {
  const sin = Math.sin(origin.yaw);
  const cos = Math.cos(origin.yaw);
  return { x: origin.x - cos * side + sin * along, z: origin.z + sin * side + cos * along };
}

export function measure(origin, point) {
  const x = point.x - origin.x;
  const z = point.z - origin.z;
  const sin = Math.sin(origin.yaw);
  const cos = Math.cos(origin.yaw);
  return { side: -cos * x + sin * z, along: sin * x + cos * z };
}

export function startCar(origin = START, distance = 32, side = 1.8, lowBeam = true, vehicle = defaultVehicle) {
  const spawn = project(origin, side, -distance);
  return { ...spawn, y: surfaceAt(spawn).y, pitch: 0, yaw: origin.yaw, speed: 0, steer: 0, slip: 0, skidding: false,
    indicator: null, hazards: false, engineRunning: true, lowBeam, bump: null, surface: 'road', vehicle, length: vehicle.length, width: vehicle.width };
}

export function toggleEngine(car) {
  if (Math.abs(car.speed) > 0.1) return false;
  car.engineRunning = car.engineRunning === false;
  return true;
}

export function toggleLights(car, light) {
  if (light === 'hazards') car.hazards = !car.hazards;
  else if (light === 'headlights') car.lowBeam = !car.lowBeam;
  else car.indicator = car.indicator === light ? null : light;
}

export function signalLights(car, time) {
  const flash = Math.floor(time * 3.2) % 2 === 0;
  return {
    left: flash && (car.hazards || car.indicator === 'left'),
    right: flash && (car.hazards || car.indicator === 'right'),
  };
}

function carCollision(car, pose, nearby) {
  const radius = (car.width ?? 1.89) * 0.48;
  const overhang = (car.length ?? 4.64) / 2 - radius;
  const fixed = obstructionAt(project(pose, 0, overhang), radius) ?? obstructionAt(project(pose, 0, -overhang), radius)
    ?? obstructionAt(pose, radius);
  if (fixed) return fixed;
  const obstacles = nearby.filter((other) => (car.x - other.x) ** 2 + (car.z - other.z) ** 2 < 21 ** 2).map((other) => footprint(other));
  return movingFootprintsOverlap(car, pose, obstacles) ? 'traffic' : null;
}

// Deterministic reference for the Node map and rule tests. Driving in the browser uses vehicle_motion.gd.
function referenceMotion(state) {
  const { brake, dt, grip, limit, on_road, emergency, handbrake } = state;
  let { speed, steer } = state;
  const braking = brake || emergency || handbrake;
  const reverse = state.reverse && !state.gas && !braking;
  const gas = state.gas && !braking;
  const movingOpposite = (gas && speed < 0) || (reverse && speed > 0);
  const requested = emergency ? emergencyDeceleration : handbrake ? handbrakeDeceleration : normalDeceleration;
  const rate = emergency ? emergencyPressureRate : handbrake ? handbrakePressureRate : servicePressureRate;
  const pace = Math.abs(speed);
  const pressure = braking || movingOpposite ? Math.min(1, state.pressure + dt * rate) : 0;
  const riseTime = Math.min(dt, (1 - state.pressure) / rate);
  const averagePressure = pressure - (pressure - state.pressure) * riseTime / (2 * dt);
  const force = Math.min(requested * state.brakeFactor * Math.sqrt(grip) * averagePressure, emergencyDeceleration * grip);
  if (braking || movingOpposite) speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - force * dt);
  else if (gas) speed += (speed > limit ? -7.2 : Math.min((limit - speed) / dt, 3.9 - speed * 0.11)) * dt;
  else if (reverse) speed = Math.max(-4, speed - 2.7 * dt);
  else speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - ((on_road ? 1.1 : 2.35) + Math.abs(speed) * 0.05) * dt);
  const steering = Number(state.left) - Number(state.right);
  steer += (steering - steer) * (1 - Math.exp(-dt * 11));
  const steeringGain = Math.min(Math.abs(speed) * 0.23, 1.35, 14 / Math.max(8, Math.abs(speed)));
  const stopped = (braking || movingOpposite) && speed === 0 && force > 0;
  const travel = (state.speed + speed) / 2 * (stopped ? Math.min(dt, pace / force) : dt);
  return { speed, steer, turn: steer * dt * Math.sign(speed) * steeringGain, travel, slip: 0, pressure,
    skidding: false, braking: braking || movingOpposite };
}

function wheelSurfaces(car, vehicle) {
  const halfTrack = (vehicle.track ?? defaultVehicle.track) / 2;
  const halfWheelbase = vehicle.wheelbase / 2;
  return [
    surfaceAt(project(car, halfTrack, halfWheelbase)), surfaceAt(project(car, -halfTrack, halfWheelbase)),
    surfaceAt(project(car, halfTrack, -halfWheelbase)), surfaceAt(project(car, -halfTrack, -halfWheelbase)),
  ];
}

export function advanceCar(car, input, dt, nearby = [], move = referenceMotion) {
  if (dt <= 0) return car;
  const current = surfaceAt(car);
  const onRoad = current.type === 'road';
  const surfaceLimit = onRoad ? 25 : current.type === 'sidewalk' ? 8.5 : 5.8;
  const vehicle = car.vehicle ?? defaultVehicle;
  const engineRunning = car.engineRunning !== false;
  const gas = engineRunning && Boolean(input.gas);
  const wheelGrips = wheelSurfaces(car, vehicle).map(({ type }) => roadGrip(type, input.wet));
  const initialSpeed = car.speed;
  const reverseHeld = Boolean(input.reverse && !gas);
  car.reverseBraking = reverseHeld && (car.reverseHeld ? car.reverseBraking : initialSpeed > 0);
  car.reverseHeld = reverseHeld;
  const nextMotion = move({
    speed: car.speed, steer: car.steer, slip: car.slip ?? 0, dt, on_road: onRoad,
    wheelbase: vehicle.wheelbase, track: vehicle.track ?? defaultVehicle.track, steering: vehicle.steering, brakeFactor: vehicle.brake,
    acceleration: vehicle.acceleration, pressure: car.brakePressure ?? 0,
    rearLateralSpeed: car.rearLateralSpeed ?? 0, wheelGrips, grip: roadGrip(current.type, input.wet),
    limit: Math.min(surfaceLimit, input.speedLimit ?? 25),
    gas, reverse: engineRunning && reverseHeld && !car.reverseBraking, brake: Boolean(input.brake || car.reverseBraking),
    emergency: Boolean(input.emergency), handbrake: Boolean(input.handbrake), left: Boolean(input.left), right: Boolean(input.right),
  });
  const yaw = car.yaw + nextMotion.turn;
  const travel = nextMotion.travel ?? nextMotion.speed * dt;
  const halfTurn = nextMotion.turn * 0.5;
  const lateral = nextMotion.sideTravel ?? vehicle.wheelbase * Math.sin(halfTurn);
  const next = { ...project({ x: car.x, z: car.z, yaw: car.yaw + halfTurn }, -lateral, travel), yaw };
  Object.assign(car, { speed: nextMotion.speed, steer: nextMotion.steer, wheelAngle: nextMotion.wheelAngle, slip: nextMotion.slip,
    rearLateralSpeed: nextMotion.rearLateralSpeed ?? 0, skidFront: nextMotion.skidFront, skidRear: nextMotion.skidRear,
    skidding: nextMotion.skidding, braking: nextMotion.braking, brakePressure: nextMotion.pressure,
    deceleration: nextMotion.deceleration ?? (Math.abs(initialSpeed) - Math.abs(nextMotion.speed)) / dt, emergency: input.emergency });
  car.bump = Math.hypot(travel, lateral) > 0.0001 ? carCollision(car, next, nearby) : null;
  if (car.bump) {
    car.speed *= 0.35;
    car.slip = 0;
    car.rearLateralSpeed = 0;
    car.skidFront = car.skidRear = false;
    car.skidding = false;
  } else {
    Object.assign(car, next);
  }
  const [frontLeft, frontRight, rearLeft, rearRight] = wheelSurfaces(car, vehicle);
  const ground = surfaceAt(car);
  const response = 1 - Math.exp(-dt * 10);
  car.y += ((frontLeft.y + frontRight.y + rearLeft.y + rearRight.y) / 4 - car.y) * response;
  const compression = car.braking ? Math.max(0, car.deceleration) * 0.0057 : 0;
  const pitch = Math.atan2((rearLeft.y + rearRight.y - frontLeft.y - frontRight.y) / 2, vehicle.wheelbase);
  const camber = Math.atan2((frontRight.y + rearRight.y - frontLeft.y - rearLeft.y) / 2, vehicle.track ?? defaultVehicle.track);
  car.pitch += (pitch + compression - car.pitch) * response;
  car.roll = (car.roll ?? 0) + (camber + (nextMotion.roll ?? 0) - (car.roll ?? 0)) * response;
  car.surface = ground.type;
  return car;
}

const tramPracticeSites = new Map(tramStops.toReversed().map((site) => [site.exercise, site]));

export function trainingOrigin(id) {
  if (id === 'roundabout-drive') return roundaboutOrigin;
  if (id === 'flashing-stop') return flashingStopPractice().approach.origin;
  const tramStop = tramPracticeSites.get(id);
  if (tramStop) return { ...tramStop.origin, yaw: tramStop.origin.yaw + (tramStop.direction < 0 ? Math.PI : 0) };
  if (id === 'residential-exit') return residentialZones[0].origin;
  if (id === 'courtyard-exit-drive') return courtyardExits[0].origin;
  if (id === 'residential-shortcut-drive') return residentialRoutes[0].origin;
  if (id === 'residential-idle-parking') return residentialRoutes[0].parking;
  if (id === 'bus-lane-turn') return busLanes[0].origin;
  if (['rail-crossing', 'unbarred-rail', 'rail-queue'].includes(id)) {
    const freight = streets.find(({ id }) => id === 'freight-avenue');
    return alongPath(freight, 47);
  }
  const trainingJunction = junctions.find(({ id }) => id === 'market');
  return getScenario(id).location === 'junction' ? { x: trainingJunction.x, z: trainingJunction.z, yaw: 0 } : trainingStreet;
}

function flashingStopPractice() {
  const site = controlledJunctions.find(({ node }) => node === 'north');
  return { site, approach: site.approaches.find(({ street }) => street.id === 'park-link') };
}

export function makeEpisode({ id, scenarioId, origin, seed, site, direction, roadHalf, free = false }) {
  if (!site && scenarioId === 'flashing-stop') {
    const practice = flashingStopPractice();
    site = practice.site;
    direction = practice.approach.direction;
  }
  site ??= tramPracticeSites.get(scenarioId);
  if (!site && scenarioId === 'residential-exit') site = residentialZones[0];
  if (!site && scenarioId === 'courtyard-exit-drive') site = courtyardExits[0];
  const practiceRoute = scenarioId === 'residential-shortcut-drive' ? residentialRoutes[0] : null;
  if (practiceRoute) site = practiceRoute.gates[0];
  if (scenarioId === 'residential-idle-parking') site = residentialRoutes[0].gates[0];
  const busLane = scenarioId === 'bus-lane-turn' ? busLanes[0] : null;
  if (busLane) {
    site = controlledJunctions.find(({ node }) => node === busLane.node);
    direction = site.approaches.find(({ street }) => street === busLane.street).direction;
  }
  const arm = site?.approaches?.[direction];
  return {
    id, scenario: getScenario(scenarioId), origin, seed, site, direction, roadHalf, free,
    busLane, practiceRoute,
    junctionExercise: arm?.flashingExercise === scenarioId ? arm : undefined,
    variant: variantOf(scenarioId, seed), shown: false, seconds: 0, elapsed: 0,
    topSpeed: 0, stopped: 0, indicatorTime: 0, violations: new Set(), committed: false,
    startedInLane: null,
  };
}

export function episodeSignal(episode) {
  if (episode.scenario.id === 'red-yellow-signal') return redYellowSignal(episode);
  if (['yellow-signal', 'green-flashing-signal'].includes(episode.scenario.id)) return yellowSignal(episode);
  if (episode.scenario.id === 'pedestrian-green') return crossingSignal(episode);
  if (['left', 'blocked-junction', 'traffic-officer', 'officer-raised', 'tram-priority-drive', 'second-light'].includes(episode.scenario.id)) return 'green';
  if (episode.scenario.id === 'finishing-green') return episode.seconds < finishingGreenAt ? 'red' : 'green';
  if (episode.scenario.id === 'flashing-junction') return 'flashing-yellow';
  if (episode.scenario.id === 'arrow-right') return 'red';
  return episode.seconds < episode.variant.redSeconds ? 'red' : 'green';
}

export function railState(episode) {
  const { seconds, variant } = episode;
  const opening = Math.max(0, Math.min(1, (seconds - variant.redSeconds + 2) / 2));
  const closing = episode.site ? Math.max(0, 1 - seconds / 1.65) : 0;
  const raised = Math.max(opening, closing);
  const trainDelay = episode.site ? 2.5 : 0.7;
  return { raised, red: seconds < variant.redSeconds, trainSide: 54 - Math.max(0, seconds - trainDelay) * 15 };
}

export function episodeActor(episode, t = episode.actorSeconds ?? episode.seconds) {
  const { id } = episode.scenario;
  const move = Math.max(0, t - 0.45) * episode.variant.otherSpeed;
  switch (id) {
    case 'residential-exit':
    case 'courtyard-exit-drive':
      return episode.shown ? residentialActor(episode, episode.variant.residentialWalker ? episode.pedestrianTime ?? 0 : t) : null;
    case 'emergency-stop':
      return { side: 1.8, along: barrierAt, yaw: episode.origin.yaw, kind: 'barrier', speed: 0, width: 2.4, length: 0.9 };
    case 'following-gap': {
      const speed = episode.variant.otherSpeed * 0.87;
      const along = Math.min(36, -10 + Math.max(0, t - 0.3) * speed);
      return { side: 1.83, along, yaw: episode.origin.yaw, kind: 'car', speed: along === 36 ? 0 : speed };
    }
    case 'priority':
    case 'equal':
    case 'flashing-junction':
    case 'main-road-bend-drive':
      return episode.junctionExercise ? null : { side: 28 - move, along: -1.8, yaw: episode.origin.yaw + Math.PI / 2, kind: 'car' };
    case 'roundabout-drive': {
      const path = circleActor(t);
      return { ...path, yaw: episode.origin.yaw + path.relativeYaw };
    }
    case 'tram-priority-drive':
      return { side: Math.max(-56, 39 - Math.max(0, t - 0.8) * 7.8), along: -1.8, yaw: episode.origin.yaw + Math.PI / 2, kind: 'tram', length: 12.6, width: 2.62, speed: t > 13 ? 0 : 7.8 };
    case 'bus-departure-drive':
      return busActor(episode);
    case 'finishing-green':
      return { side: 28 - Math.max(0, t - 3.1) * 8.8, along: -1.8, yaw: episode.origin.yaw + Math.PI / 2, kind: 'car' };
    case 'arrow-right':
      return { side: -28 + move, along: -1.8, yaw: episode.origin.yaw - Math.PI / 2, kind: 'car' };
    case 'blocked-junction':
      if (episode.site?.boxed) {
        const movingAt = episode.queueMovesAt ?? Infinity;
        const motionTime = Math.max(0, t - movingAt);
        const speed = Math.min(7, motionTime * 2.4);
        const distance = motionTime <= 7 / 2.4 ? 1.2 * motionTime ** 2 : 7 ** 2 / 4.8 + (motionTime - 7 / 2.4) * 7;
        return { side: 1.83, along: 10.1 + distance, yaw: episode.origin.yaw, kind: 'car', speed };
      }
      return { side: episode.startedInLane > 3.55 ? 5.25 : 1.8,
        along: 11.8 + Math.max(0, t - episode.variant.redSeconds + 3) * 5.4, yaw: episode.origin.yaw, kind: 'car' };
    case 'left':
    case 'uncontrolled-left':
      return { side: -1.8, along: 28 - move, yaw: episode.origin.yaw + Math.PI, kind: 'car' };
    case 'pedestrian':
      return { side: Math.max(-8.8, 8.4 - Math.max(0, t - 0.1) * 1.65), along: 0, yaw: episode.origin.yaw + Math.PI / 2, kind: 'person' };
    case 'crossing-occlusion':
      return { side: Math.max(-8.8, 8.1 - Math.max(0, t - 0.9) * 1.55), along: 0, yaw: episode.origin.yaw + Math.PI / 2, kind: 'person' };
    case 'turning-pedestrian':
      return { side: 10.1, along: Math.max(-9, 8.1 - Math.max(0, t - 0.45) * 1.68), yaw: episode.origin.yaw + Math.PI, kind: 'person' };
    case 'lane':
      return { side: 5.3, along: -33 + move * 1.25, yaw: episode.origin.yaw, kind: 'car' };
    case 'start-from-curb':
      return { side: 1.8, along: -46 + move * 1.25, yaw: episode.origin.yaw, kind: 'car' };
    default:
      return crossingActor(episode, t);
  }
}

export function episodeVehicle(episode, actor = episodeActor(episode)) {
  if (!actor || actor.kind === 'person') return null;
  return { ...actor, ...project(episode.origin, actor.side, actor.along), id: episode.id,
    ...(actor.kind === 'bus' ? { length: 11.8, width: 2.51 } : {}) };
}

export function episodeResult(episode, preferred) {
  const outcome = episode.violations.size ? 'failed' : preferred;
  return {
    outcome, shown: episode.shown, violations: [...episode.violations].sort(),
    evidence: { seconds: Math.round(episode.seconds * 100) / 100, speed: Math.round(episode.topSpeed * 10) / 10 },
  };
}

function tickFlashingJunction(episode, car, traffic, dt, signal, along, side) {
  const approach = episode.junctionExercise;
  const front = along + (car.length ?? 4.7) / 2;
  const distance = Math.hypot(along, side);
  const inbound = side > 0.15 && side < approach.half && Math.cos(car.yaw - approach.origin.yaw) > 0.81;
  const progress = episode.approachProgress ??= { stopped: 0, crossedLine: false, entered: false };
  if (!episode.shown) {
    const flashing = signal === 'flashing-yellow';
    const alreadyPastLine = front > approach.line && (!flashing || !(progress.front <= approach.line));
    if (episode.elapsed > 38 || distance > 59 || inbound && alreadyPastLine) return episodeResult(episode, 'aborted');
    if (!inbound || along < approach.line - 28) return null;
    if (!flashing) {
      updateJunctionApproach(progress, { site: episode.site, approach, front }, car, traffic, dt, signal);
      return null;
    }
    episode.shown = true;
  }
  episode.seconds += dt;
  episode.topSpeed = Math.max(episode.topSpeed, Math.abs(car.speed) * 3.6);
  if (inbound && along < 7 && !episode.committed) {
    updateJunctionApproach(progress, { site: episode.site, approach, front }, car, traffic, dt, signal);
    if (progress.missedStop) episode.violations.add('stop');
    if (progress.missedYield) episode.violations.add(approach.sign === 'stop' ? 'traffic' : 'decision');
    episode.committed = progress.entered;
  }
  if (episode.committed && (along >= 11 || along > approach.entry && Math.abs(side) >= 11)) return episodeResult(episode, 'passed');
  if (episode.seconds > 115 || distance > 59 || Math.abs(side) > 17) return episodeResult(episode, 'aborted');
  return null;
}

export function tickEpisode(episode, car, dt, traffic, activeSignal) {
  const { scenario, origin, variant } = episode;
  const { along, side } = measure(origin, car);
  episode.elapsed += dt;
  if (scenario.id === 'residential-idle-parking') {
    episode.shown = true;
    episode.seconds += dt;
    if (Math.abs(car.speed) > 0.35 || Math.hypot(along, side) > 1.2) return episodeResult(episode, 'aborted');
    const parking = episode.parking ??= {};
    if (updateParking(parking, car, dt * 20)) {
      episode.violations.add('decision');
      return episodeResult(episode, 'failed');
    }
    if (parking.stopped > parkingSeconds && car.engineRunning === false) return episodeResult(episode, 'passed');
    return null;
  }
  if (episode.practiceRoute) {
    const route = episode.practiceRoute;
    episode.shown = true;
    episode.seconds += dt;
    episode.topSpeed = Math.max(episode.topSpeed, Math.abs(car.speed) * 3.6);
    const visit = updateResidentialVisit(episode.residentialVisit ??= {}, route, car, dt);
    if (visit?.through) {
      episode.violations.add('decision');
      return episodeResult(episode, 'failed');
    }
    if (car.surface === 'road' && Math.hypot(car.x - route.junction.x, car.z - route.junction.z) < 11) episode.usedJunction = true;
    const goal = measure(route.destination, car);
    if (episode.usedJunction && Math.abs(goal.along) < 6 && goal.side > 0.3 && goal.side < route.gates[1].street.half
      && Math.cos(car.yaw - route.destination.yaw) > 0.85) return episodeResult(episode, 'passed');
    if (episode.elapsed > 165 || Math.hypot(along, side) > 240) return episodeResult(episode, 'aborted');
    return null;
  }
  if (episode.busLane) {
    episode.shown = true;
    episode.seconds += dt;
    episode.topSpeed = Math.max(episode.topSpeed, Math.abs(car.speed) * 3.6);
    const progress = episode.busLaneProgress ??= {};
    for (const error of updateBusLane(progress, episode.busLane, car, traffic ?? [], dt)) episode.violations.add(error);
    const approach = episode.site.approaches[episode.direction];
    if (along < 4 && side > 0.15 && side < approach.half && Math.cos(car.yaw - origin.yaw) > 0.74) {
      const state = episode.busSignalProgress ??= { stopped: 0, crossedLine: false, entered: false };
      const front = along + (car.length ?? 4.7) / 2;
      if (updateJunctionApproach(state, { site: episode.site, approach, front }, car, traffic ?? [], dt, activeSignal)) {
        episode.violations.add('signal');
      }
    }
    if (progress.exit === 'right') return episodeResult(episode, 'passed');
    if (progress.exit === 'other') {
      if (!episode.violations.size) return episodeResult(episode, 'aborted');
      return episodeResult(episode, 'failed');
    }
    if (episode.elapsed > 115 || along < episode.busLane.start - 10 || Math.abs(side) > 24) return episodeResult(episode, 'aborted');
    return null;
  }
  if (episode.junctionExercise) {
    const signal = episode.free ? activeSignal : 'flashing-yellow';
    return tickFlashingJunction(episode, car, traffic ?? [], dt, signal, along, side);
  }
  const residential = episode.site?.access;
  const startOfExercise = residential || scenario.id === 'emergency-stop' ? -45 : episode.free ? -40 : -26;
  if (!episode.shown && (!episode.free || Math.cos(origin.yaw - car.yaw) > 0.9) && along >= startOfExercise && along < 0 && side > 0 && side < 7.5) {
    if (episode.site?.kind === 'tramStop' && (along + (car.length ?? 4.4) / 2 >= tramStopLine(episode.site)
      || traffic && !traffic.some((actor) => actor.atStop === episode.site.id))) return episodeResult(episode, 'aborted');
    episode.shown = true;
    episode.startedInLane = side;
  }
  if (!episode.shown) {
    if (episode.elapsed > 35 || along > 8 || Math.abs(side) > 14 || along < -60) return episodeResult(episode, 'aborted');
    return null;
  }

  const actorBefore = traffic && episodeVehicle(episode);
  const previousTime = episode.seconds;
  if (episode.site?.boxed && scenario.id === 'blocked-junction') {
    if (traffic) episode.queueVisible = traffic.some(({ id }) => id === episode.id);
    if ((activeSignal === 'green' || activeSignal === 'flashing-green') && along > -23) {
      episode.queueMovesAt ??= (episode.actorSeconds ?? previousTime) + 6.5 + (episode.seed % 4) * 0.6;
    }
  }
  if (episode.site && scenario.id === 'pedestrian-green' && previousTime === 0) {
    episode.canContinueOnYellow = normalStoppingDistance(car.speed, car.vehicle?.brake, roadGrip(car.surface ?? 'road', false))
      > Math.max(0, controlledCrossingLine - along - (car.length ?? 4.4) / 2) + 0.15;
  }
  episode.seconds += dt;
  if (residential && variant.residentialWalker) {
    const time = (episode.pedestrianTime ?? 0) + dt;
    const walker = residentialActor(episode, time);
    const pedestrian = { ...project(origin, walker.side, walker.along), length: 0.45, width: 0.45, yaw: walker.yaw };
    if (footprintsOverlap(footprint(pedestrian, 0.05), footprint(car))) {
      if (Math.abs(car.speed) > 0.08) episode.violations.add('pedestrian');
    } else episode.pedestrianTime = time;
  }
  if (episode.site?.kind === 'tramStop') {
    const time = (episode.boardingTime ?? 0) + dt;
    const { passenger, inRoad } = tramBoarding(episode, time);
    const next = { ...project(origin, passenger.side, passenger.along), yaw: passenger.yaw, length: 0.43, width: 0.43 };
    if (inRoad && footprintsOverlap(footprint(next, 0.06), footprint(car))) {
      episode.boardingTime ??= 0;
      episode.violations.add('passenger');
    } else episode.boardingTime = time;
  }
  let vehicleBlocked;
  if (actorBefore) {
    const obstacles = [car, ...traffic.filter((other) => other.id !== actorBefore.id)]
      .filter((other) => (other.x - actorBefore.x) ** 2 + (other.z - actorBefore.z) ** 2 < 23 ** 2)
      .map((other) => footprint(other));
    vehicleBlocked = (actor) => movingFootprintsOverlap(actorBefore, episodeVehicle(episode, actor), obstacles);
    if (actorBefore.kind !== 'bus' && actorBefore.kind !== 'barrier') {
      const time = (episode.actorSeconds ?? previousTime) + dt;
      episode.actorBraking = vehicleBlocked(episodeActor(episode, time));
      if (!episode.actorBraking) episode.actorSeconds = time;
      else episode.actorSeconds ??= previousTime;
    }
  }
  const kph = Math.abs(car.speed) * 3.6;
  episode.topSpeed = Math.max(episode.topSpeed, kph);
  const actor = episodeActor(episode);
  const forward = car.speed > 0.35;
  const followsLane = Math.cos(car.yaw - origin.yaw) > 0.9;
  const front = along + (car.length ?? 4.4) / 2;
  const fail = (code = 'decision') => episode.violations.add(code);
  const finish = (outcome = 'passed') => episodeResult(episode, outcome);

  switch (scenario.id) {
    case 'residential-exit':
    case 'courtyard-exit-drive': {
      const progress = episode.residentialProgress ??= {};
      const participants = [...(traffic ?? [])];
      if (actor.kind === 'person' && !participants.some(({ kind }) => kind === 'pedestrian')) {
        participants.push({ ...project(origin, actor.side, actor.along), yaw: actor.yaw, kind: 'pedestrian' });
      }
      if (!traffic || participants.some(({ id }) => id === episode.id) || actor.kind === 'person') episode.sawParticipant = true;
      for (const error of checkResidentialDriving(progress, episode.site, car, participants)) fail(error);
      if (progress.approached && Math.abs(side) >= 10.5 && Math.abs(along) < episode.site.street.half + 0.4
        && Math.abs(Math.cos(car.yaw - origin.yaw)) < 0.48) return finish(episode.sawParticipant ? 'passed' : 'invalid');
      return episode.seconds > 115 || along < -67 || along > episode.site.street.half + 9 || Math.abs(side) > 18
        ? finish('aborted') : null;
    }
    case 'speed':
    case 'residential-speed':
      if (front >= -18 && along < 18 && kph > variant.speedLimit + 0.5) fail();
      if (along >= 18 && side > 0 && side < 7.5) return finish();
      break;
    case 'signal':
      if (front >= -8.4 && forward && side > 0 && side < 7.5) {
        if (!episode.committed && episodeSignal(episode) === 'red') fail();
        episode.committed = true;
      }
      if (episode.committed && along >= 11 && side > 0 && side < 7.5) return finish();
      break;
    case 'priority':
    case 'equal':
    case 'flashing-junction':
      if (front >= -5.5 && side > 0 && side < 7.5 && forward) {
        if (!episode.committed && actor.side > side - 5 && actor.side < side + variant.otherSpeed * 2.6) fail();
        episode.committed = true;
      }
      if (episode.committed && along >= 11 && side > 0 && side < 7.5) return finish();
      break;
    case 'pedestrian':
      if (front >= -1.7 && along < 2 && side > 0 && side < 7.3 && forward && actor.side <= 7.3 && actor.side >= side - 1.8) fail();
      if (along >= 6 - 1e-6 && side > 0 && side < 7.5) return finish();
      break;
    case 'left':
    case 'uncontrolled-left': {
      const turnedLeft = Math.sin(car.yaw - origin.yaw) > 0.55;
      if (turnedLeft && side < 1 && along > -7 && along < 8 && forward && !episode.committed) {
        if (actor.along > -6 && actor.along < variant.otherSpeed * 2.6) fail();
        episode.committed = true;
      }
      if (episode.committed && turnedLeft && side < -10 && Math.abs(along) < 7.4) return finish();
      break;
    }
    case 'lane':
      episode.indicatorTime = car.indicator === 'right' && !car.hazards ? episode.indicatorTime + dt : 0;
      if (side > 3.55 && episode.startedInLane < 3.55 && along > -14 && along < 20 && !episode.committed) {
        if (variant.paint === 'solid') fail('marking');
        if (episode.indicatorTime < 0.35) fail('indicator');
        if (actor.along > along - 10 && actor.along < along + 6) fail('traffic');
        episode.committed = true;
      }
      if (variant.paint === 'solid' && along >= 18 && !episode.committed && side > 0 && side < 3.5) return finish();
      if (variant.paint === 'dashed' && episode.committed && side >= 4.5 && side <= 6.7 && forward && followsLane) return finish();
      if (episode.violations.has('marking') || along > 22) return finish('aborted');
      break;
    case 'stop': {
      const atCurb = followsLane && side > 4.45 && side < 6.7;
      episode.stopped = kph < 0.7 && atCurb && along >= -15 && along < 28 ? episode.stopped + dt : 0;
      if (episode.stopped > 1.45) {
        if (variant.stopSign === '3.27' && along < 9) fail();
        return finish();
      }
      break;
    }
    default: {
      const emergencyNeeded = scenario.id === 'smooth-slowdown' && car.emergency && traffic?.some((other) => {
        const relative = measure(car, other);
        const closing = Math.max(0, car.speed + (car.deceleration ?? 0) * dt - Math.max(0, (other.speed ?? 0) * Math.cos(other.yaw - car.yaw)));
        const clearance = relative.along - ((car.length ?? 4.64) + (other.length ?? 4.7)) / 2;
        return closing > 1 && relative.along > 0 && Math.abs(relative.side) < ((car.width ?? 1.89) + (other.width ?? 1.9)) * 0.5
          && clearance < normalStoppingDistance(closing, car.vehicle?.brake, roadGrip(car.surface, variant.wet)) + 1.5;
      });
      const state = { along, side, front, kph, actor, forward, followsLane, car, dt, fail, finish, vehicleBlocked, emergencyNeeded };
      const advanced = evaluateAdvanced(episode, state) ?? progressPriority(episode, state)
        ?? evaluateSafety(episode, state) ?? evaluateCrossing(episode, state);
      if (advanced) return advanced;
      if (scenario.layout === 'roundabout') return null;
    }
  }

  if (episode.seconds > 115 || along > 28 || along < -46 || Math.abs(side) > 13.5) return finish('aborted');
  return null;
}

export function objective(episode) {
  if (episode.free && episode.junctionExercise && !episode.shown) {
    return 'Следите за текущим сигналом и знаками приоритета на перекрёстке.';
  }
  if (episode.site?.kind === 'tramStop' && episode.site.marked && episode.variant.tramDisplay) {
    return 'Остановитесь перед первой жёлтой линией, пока горит табло. Дождитесь, пока пассажир освободит дорогу и табло погаснет.';
  }
  if (episode.scenario.id === 'lane' && episode.variant.paint === 'solid') {
    return 'Проедьте прямо в своей полосе. Соседняя полоса отделена сплошной линией.';
  }
  if (episode.scenario.id === 'stop' && episode.variant.stopSign === '3.27') {
    return 'Остановитесь у правого края для посадки пассажира там, где запрет уже не действует.';
  }
  return episode.scenario.instruction;
}
