import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getScenario } from '../game/catalog.mjs';
import { busLaneStation, busLanes, createBusLaneObserver } from '../game/bus-lanes.mjs';
import { alongPath, courtyardExits, obstructionAt, residentialRoutes, residentialZones, surfaceAt } from '../game/district.mjs';
import { createDrivingCoach } from '../game/driving-coach.mjs';
import { createEventPlanner } from '../game/free-events.mjs';
import { roadMarkings } from '../game/road-markings.mjs';
import { freeEvents, roadSites, siteApproaches, siteClearance, siteTypes, supportsFreeEvent } from '../game/road-sites.mjs';
import { advanceCar, episodeActor, makeEpisode, project, railState, startCar, tickEpisode, toggleEngine, trainingOrigin } from '../game/simulation.mjs';
import { createTraffic } from '../game/traffic.mjs';
import { footprint, footprintsOverlap } from '../game/vehicle-collision.mjs';
import { createResidentialObserver, insideResidentialZone } from '../game/residential-driving.mjs';

const roadCar = (origin, side, along, speed = 5) => ({ ...startCar(origin), ...project(origin, side, along), speed });

test('три жилые зоны имеют проезжаемые въезды и постоянные знаки на границе ограничения', () => {
  assert.equal(residentialZones.length, 3);
  for (const zone of residentialZones) {
    const { origin, access, boundary } = zone;
    for (const side of [-1, 1]) {
      const sign = project(origin, side * (access.half + 0.8), boundary);
      assert.equal(surfaceAt(sign).type, 'sidewalk');
      assert.equal(obstructionAt(sign, 0.6), null);
      for (const along of [-61, -45, -19, -10, -5, 0]) {
        assert.equal(surfaceAt(project(origin, side * 1.75, along)).type, 'road');
      }
    }
    assert.ok(insideResidentialZone(zone, project(origin, 1.8, boundary - 0.05)));
    assert.ok(!insideResidentialZone(zone, project(origin, 1.8, boundary + 0.05)));
    assert.ok(supportsFreeEvent('residential-exit', origin));
    const car = roadCar(origin, 1.8, -42);
    assert.equal(createEventPlanner(() => 0)(car, 48, {}, [])?.site, zone);
    assert.equal(createEventPlanner(() => 0.6)(car, 48, {}, []), null);
    assert.equal(createEventPlanner(() => 0.6)(car, 48, { 'residential-exit': 'failed' }, [])?.site, zone);
  }
});

test('в свободной езде превышение скорости и непредоставление приоритета фиксируются один раз за проезд', () => {
  for (const zone of residentialZones) {
    const { origin, roadLine, boundary } = zone;
    const records = [];
    const coach = createDrivingCoach((id) => records.push(id));
    const other = { ...roadCar(origin, -9, roadLine + 1.9, 6), yaw: origin.yaw - Math.PI / 2 };
    coach(roadCar(origin, 1.8, boundary + 0.1, 10), [other], 0.1);
    assert.deepEqual(records, []);
    coach(roadCar(origin, 1.8, -34, 8), [other], 0.1);
    coach(roadCar(origin, 1.8, -31, 7), [other], 0.1);
    coach(roadCar(origin, 1.8, roadLine - 4, 4), [other], 0.1);
    coach(roadCar(origin, 1.8, roadLine - 1.5, 4), [other], 0.1);
    coach(roadCar(origin, 1.8, roadLine, 4), [other], 0.1);
    assert.deepEqual(records, ['drive-residential-speed', 'drive-residential-exit']);
    const observe = createResidentialObserver();
    observe(roadCar(origin, 1.8, -27), []);
    observe(roadCar(origin, 1.8, roadLine - 4), []);
    assert.deepEqual(observe(roadCar(origin, 1.8, roadLine - 1.5), [{ ...other, ...project(origin, 15, roadLine + 1.9) }]), []);
  }
});

test('дворы без знаков остаются проезжаемыми и требуют уступать без учебного эпизода', () => {
  assert.equal(courtyardExits.length, 3);
  for (const zone of courtyardExits) {
    const { origin, boundary, roadLine, walkLine } = zone;
    assert.deepEqual(siteClearance(zone), []);
    for (const along of [-60, -44, -30, -15, walkLine, 0]) {
      for (const side of [-1.6, 1.6]) {
        const point = project(origin, side, along);
        assert.equal(surfaceAt(point).type, 'road');
        assert.equal(obstructionAt(point, 0.85), null);
      }
    }
    const approaching = roadCar(origin, 1.6, -42);
    assert.ok(supportsFreeEvent('courtyard-exit-drive', origin));
    assert.equal(createEventPlanner(() => 0.6)(approaching, 48, {}, []), null);
    assert.equal(createEventPlanner(() => 0.6)(approaching, 48, { 'courtyard-exit-drive': 'failed' }, [])?.site, zone);

    const records = [];
    const coach = createDrivingCoach((id) => records.push(id));
    const other = { ...roadCar(origin, -9, roadLine + 1.9, 6), yaw: origin.yaw - Math.PI / 2 };
    const walker = { ...roadCar(origin, 1.6, walkLine, 0), kind: 'pedestrian' };
    coach(roadCar(origin, 1.6, boundary + 0.1, 8), [], 0.1);
    assert.deepEqual(records, []);
    coach(roadCar(origin, 1.6, -33, 8), [], 0.1);
    coach(roadCar(origin, 1.6, -30, 8), [], 0.1);
    coach(roadCar(origin, 1.6, walkLine - 2.6, 4), [walker], 0.1);
    coach(roadCar(origin, 1.6, roadLine - 1.5, 4), [other], 0.1);
    coach(roadCar(origin, 1.6, roadLine, 4), [other], 0.1);
    assert.deepEqual(records, ['drive-courtyard-speed', 'drive-courtyard-walker', 'drive-courtyard-yield']);
  }
});

test('сквозной проезд в обе стороны записывается один раз, заезд на парковку и возврат через тот же выезд разрешены', () => {
  for (const route of residentialRoutes) {
    const [first, second] = route.gates;
    assert.notEqual(first.street, second.street);
    for (let distance = 0; distance < route.road.length; distance += 1.5) {
      const point = alongPath(route.road, distance);
      assert.equal(surfaceAt(point).type, 'road');
      assert.equal(obstructionAt(point, 1.15), null);
    }
    assert.equal(surfaceAt(route.parking).type, 'road');
    assert.equal(obstructionAt(route.parking, 1.15), null);
    for (const gate of route.gates) {
      const { half } = gate.access;
      for (const side of [-half - 0.8, half + 0.8]) {
        assert.equal(surfaceAt(project(gate.origin, side, gate.boundary)).type, 'sidewalk');
      }
      const id = route.signed ? 'residential-exit' : 'courtyard-exit-drive';
      assert.equal(createEventPlanner(() => 0)(roadCar(gate.origin, 1.3, -21), 36, {}, [])?.id, id);
    }

    const expected = route.signed ? 'drive-residential-through' : 'drive-courtyard-through';
    const center = alongPath(route.road, route.road.length / 2);
    for (const [entrance, exit, parkedAt, through] of [
      [first, second, null, true], [second, first, center, true], [first, second, route.parking, false], [first, first, null, false],
    ]) {
      const records = [];
      const coach = createDrivingCoach((id) => records.push(id));
      coach(roadCar(entrance.origin, -1.7, entrance.boundary + 1), [], 0.1);
      coach(roadCar(entrance.origin, -1.7, entrance.boundary - 1), [], 0.1);
      coach(roadCar(center, 0, 0, 7), [], 0.1);
      coach(roadCar(center, 0, 1, 7), [], 0.1);
      const speed = route.signed ? 'drive-residential-speed' : 'drive-courtyard-speed';
      assert.equal(records.filter((id) => id === speed).length, 1);
      if (parkedAt) {
        for (let i = 0; i < 55; i++) coach(roadCar(parkedAt, 0, 0, 0), [], 0.1);
      }
      coach(roadCar(exit.origin, 1.7, exit.boundary - 1), [], 0.1);
      assert.ok(!records.includes(expected));
      coach(roadCar(exit.origin, 1.7, exit.boundary + 1), [], 0.1);
      coach(roadCar(exit.origin, 1.7, exit.boundary + 2), [], 0.1);
      assert.equal(records.filter((id) => id === expected).length, through ? 1 : 0);
    }
  }
});

test('маршрут мимо жилой зоны ведёт через общий перекрёсток и оценивает завершённый объезд', () => {
  const scenarioId = 'residential-shortcut-drive';
  const origin = trainingOrigin(scenarioId);
  const attempt = () => makeEpisode({ id: 'shortcut', scenarioId, origin, seed: 1 });
  const legal = attempt();
  const { path, gates, destination } = legal.practiceRoute;
  const [first, second] = gates;
  const junction = first.street.from;
  assert.equal(second.street.to, junction);
  assert.deepEqual(path[15], alongPath(first.street, 0));
  assert.deepEqual(path[16], alongPath(second.street, second.street.length));
  assert.ok(Math.cos(destination.yaw - alongPath(second.street, second.along).yaw) < -0.85);
  assert.equal(tickEpisode(legal, roadCar(origin, 5.25, -24), 0.1), null);
  assert.equal(tickEpisode(legal, roadCar(origin, 5.25, 30), 0.1), null);
  assert.equal(tickEpisode(legal, roadCar(destination, 4.1, 0), 0.1), null);
  assert.equal(tickEpisode(legal, roadCar(path[15], 2.5, 0), 0.1), null);
  assert.equal(tickEpisode(legal, roadCar(destination, -1.8, 0), 0.1), null);
  assert.equal(tickEpisode(legal, roadCar(destination, 4.1, 0), 0.1).outcome, 'passed');

  const illegal = attempt();
  const drive = (gate, offset) => tickEpisode(illegal, roadCar(gate.origin, 1.4, gate.boundary + offset), 0.1);
  assert.equal(drive(first, 1), null);
  assert.equal(drive(first, -1), null);
  assert.equal(drive(second, -1), null);
  assert.deepEqual(drive(second, 1).violations, ['decision']);
});

test('стоянка с двигателем считается после пяти минут и записывается один раз за стоянку', () => {
  for (const [area, inside, expected] of [
    [residentialZones[0], roadCar(residentialZones[0].origin, 1.8, -27, 0), 'drive-residential-idle-parking'],
    [courtyardExits[0], roadCar(courtyardExits[0].origin, 1.4, -27, 0), 'drive-courtyard-idle-parking'],
    ...residentialRoutes.map((route) => [route.gates[0], roadCar(route.parking, 0, 0, 0),
      route.signed ? 'drive-residential-idle-parking' : 'drive-courtyard-idle-parking']),
  ]) {
    const records = [];
    const coach = createDrivingCoach((id) => records.push(id));
    coach(roadCar(area.origin, 1.4, area.boundary - 0.4, 0), [], 350);
    const ahead = { ...inside, ...project(inside, 0, 5), model: 'sedan' };
    coach(inside, [ahead], 350);
    coach(inside, [], 300);
    assert.deepEqual(records, []);
    coach(inside, [], 0.1);
    coach(inside, [], 120);
    assert.deepEqual(records, [expected]);
    coach({ ...inside, speed: 0.5 }, [], 0.1);
    coach({ ...inside, engineRunning: false }, [], 350);
    coach(inside, [], 1.5);
    assert.deepEqual(records, [expected]);
    coach({ ...inside, speed: 1 }, [], 0.1);
    coach(inside, [], 301);
    assert.deepEqual(records, [expected, expected]);
  }
});

test('бортовое управление выключает тягу, а упражнение оценивает двигатель по истечении времени', () => {
  const scenarioId = 'residential-idle-parking';
  const origin = trainingOrigin(scenarioId);
  const pose = startCar(origin, 0, 0);
  const attempt = () => makeEpisode({ id: 'idle-parking', scenarioId, origin, seed: 1 });
  const correct = attempt();
  assert.equal(tickEpisode(correct, pose, 7), null);
  assert.equal(toggleEngine(pose), true);
  advanceCar(pose, { gas: true }, 0.1);
  advanceCar(pose, { reverse: true }, 0.1);
  assert.equal(pose.speed, 0);
  assert.equal(tickEpisode(correct, pose, 8), null);
  assert.equal(tickEpisode(correct, pose, 0.1).outcome, 'passed');
  const incorrect = attempt();
  assert.equal(toggleEngine(pose), true);
  assert.equal(tickEpisode(incorrect, pose, 15), null);
  assert.deepEqual(tickEpisode(incorrect, pose, 0.1).violations, ['decision']);
  advanceCar(pose, { gas: true }, 0.1);
  assert.ok(pose.speed > 0.1);
  assert.equal(toggleEngine(pose), false);
  assert.equal(pose.engineRunning, true);
  assert.equal(tickEpisode(attempt(), { ...pose, speed: 1 }, 0.1).outcome, 'aborted');
});

test('выделенная полоса занимает только одну сторону улицы и имеет прерывистый участок у поворота', () => {
  assert.equal(busLanes.length, 3);
  for (const lane of busLanes) {
    assert.equal(surfaceAt(project(lane.origin, lane.street.half + 0.82, lane.start)).type, 'sidewalk');
    const marks = roadMarkings.filter(({ street }) => street === lane.street);
    const at = busLaneStation(lane, (lane.start + lane.dashed) / 2);
    assert.equal(marks.filter(({ offset, from, to }) => Math.sign(offset) === lane.direction && Math.abs(offset) > 3 && at >= from && at <= to)
      .map(({ type }) => type).join(','), 'bus-lane-solid');
    assert.ok(marks.some(({ type, offset }) => type === 'bus-lane-dashed' && Math.sign(offset) === lane.direction));
    const coach = createBusLaneObserver();
    const { origin } = lane;
    assert.deepEqual(coach(roadCar(origin, 1.8, -61), [], 0.1), []);
    assert.deepEqual(coach(roadCar(origin, 5.25, -60), [], 0.1), ['solid']);
    assert.deepEqual(coach(roadCar(origin, 5.25, -59), [], 0.1), []);
    assert.deepEqual(coach(roadCar(origin, 5.25, 16), [], 0.1), []);
  }
});

test('в свободной езде прерывистая разрешает поворот, а проезд прямо по выделенной фиксируется', () => {
  const { origin, exit } = busLanes[0];
  for (const [side, destination, errors] of [[5.25, exit, []], [1.8, exit, ['turn-lane']], [5.25, origin, ['through']], [1.8, origin, []]]) {
    const coach = createBusLaneObserver();
    assert.deepEqual(coach(roadCar(origin, 1.8, -32), [], 0.1), []);
    assert.deepEqual(coach(roadCar(origin, side, -21), [], 0.1), []);
    assert.deepEqual(coach(roadCar(destination, 1.8, 17), [], 0.1), errors);
  }
  const coach = createBusLaneObserver();
  const bus = { ...roadCar(origin, 5.25, -28, 8), model: 'bus', length: 11.8 };
  coach(roadCar(origin, 1.8, -17), [bus], 0.1);
  assert.deepEqual(coach(roadCar(origin, 5.25, -17, 3), [bus], 0.1), ['traffic']);
  assert.deepEqual(coach(roadCar(origin, 5.25, -16, 3), [bus], 0.1), []);
});

test('отработка поворота различает перестроение, помеху автобусу и запрещающий сигнал', () => {
  const lane = busLanes[0];
  const bus = { ...roadCar(lane.origin, 5.25, -30, 8), model: 'bus', length: 11.8 };
  const start = startCar(lane.origin, getScenario('bus-lane-turn').startDistance);
  for (const busLead of [false, true]) {
    const buses = createTraffic(undefined, lane, busLead).filter(({ model }) => model === 'bus');
    assert.ok(buses.every((actor) => !footprintsOverlap(footprint(start), footprint(actor))));
  }
  for (const [side, traffic, signal, errors] of [[5.25, [], 'green', []], [1.8, [], 'green', ['turn-lane']],
    [5.25, [bus], 'green', ['traffic']], [5.25, [], 'red', ['signal']]]) {
    const episode = makeEpisode({ id: 'turn-test', scenarioId: 'bus-lane-turn', origin: lane.origin, seed: 1 });
    const approach = episode.site.approaches[episode.direction];
    assert.equal(lane.street, approach.street);
    assert.ok(Math.abs(lane.line - approach.line) < 0.03);
    tickEpisode(episode, roadCar(lane.origin, 1.8, -49), 0.1, [], 'green');
    tickEpisode(episode, roadCar(lane.origin, side, -20, 3), 0.1, traffic, 'green');
    tickEpisode(episode, roadCar(lane.origin, side, -7, 4), 0.1, traffic, signal);
    const result = tickEpisode(episode, roadCar(lane.exit, 1.8, 16), 0.1, [], signal);
    assert.equal(result.outcome, errors.length ? 'failed' : 'passed');
    assert.deepEqual(result.violations, errors);
  }
});

const zebra = roadSites.find(({ kind }) => kind === 'zebra');
const rail = roadSites.find(({ kind }) => kind === 'gatedRail');

test('дневная езда без света записывается один раз до включения фар', () => {
  const records = [];
  const coach = createDrivingCoach((id) => records.push(id));
  const car = { ...startCar(), lowBeam: false };
  coach(car, [], 1);
  assert.deepEqual(records, []);
  car.speed = 7;
  for (let frame = 0; frame < 60; frame++) coach(car, [], 0.05);
  car.speed = 0;
  coach(car, [], 1);
  car.speed = 4;
  coach(car, [], 1);
  assert.deepEqual(records, ['drive-unlit']);
  car.lowBeam = true;
  coach(car, [], 0.05);
  car.lowBeam = false;
  car.speed = -1;
  for (let frame = 0; frame < 15; frame++) coach(car, [], 0.05);
  assert.deepEqual(records, ['drive-unlit', 'drive-unlit']);
});

test('оборудование закреплено в координатах карты и совместимо с разметкой', () => {
  assert.ok(roadSites.length >= 35);
  assert.equal(new Set(roadSites.map(({ id }) => id)).size, roadSites.length);
  for (const id of freeEvents) assert.ok(getScenario(id));
  for (const site of roadSites) {
    for (const { origin } of siteApproaches(site)) {
      if (!site.approaches && !site.access) {
        const curb = site.kind === 'tramStop' ? site.street.half + 1.05 : 8.35;
        for (const side of [-curb, curb]) assert.equal(surfaceAt(project(origin, side, 0)).type, 'sidewalk', site.id);
      }
      if (site.kind.endsWith('Rail')) {
        for (let side = -62; side <= 62; side += 1.4) {
          const point = project(origin, side, 0);
          assert.equal(obstructionAt(point, 1.3), null, site.id);
          if (Math.abs(side) > 11) assert.equal(surfaceAt(point).type, 'verge', site.id);
        }
      }
    }
    const gap = siteTypes[site.kind].gap;
    if (gap) {
      assert.ok(!roadMarkings.some(({ street, from, to }) =>
        street === site.street && from < site.along + gap - 1e-8 && to > site.along - gap + 1e-8), site.id);
    }
  }
});

test('розыгрыш делается один раз за приближение, а повторный проезд возможен с обеих сторон', () => {
  const [approach, reverse] = siteApproaches(zebra);
  const car = startCar(approach.origin, 43);
  const missed = createEventPlanner(() => 0.99);
  assert.equal(missed(car, 60, {}, []), null);
  assert.equal(missed(car, 66, { pedestrian: 'failed' }, []), null);
  const selected = createEventPlanner(() => 0);
  assert.equal(selected(car, 60, {}, []).site.id, zebra.id);
  assert.equal(selected(car, 61, {}, []), null);
  selected(startCar(approach.origin, 100), 200, {}, []);
  const next = selected(startCar(reverse.origin, 43), 300, {}, []);
  assert.equal(next.direction, -1);
  assert.equal(next.site.id, zebra.id);
  const facingAway = createEventPlanner(() => 0);
  assert.equal(facingAway({ ...car, yaw: car.yaw + Math.PI }, 60, {}, []), null);
  const unavailable = createEventPlanner(() => 0);
  assert.equal(unavailable(car, 60, {}, [], false), null);
  assert.equal(unavailable(car, 61, {}, [], true), null);
});

test('провалы и новые ситуации повышают шанс события даже на переходе с одним вариантом', () => {
  const site = roadSites.find(({ kind }) => kind === 'signalCrossing');
  const car = startCar(siteApproaches(site)[0].origin, 43);
  const draw = (value, status) => createEventPlanner(() => value)(car, 60, { 'pedestrian-green': status }, []);
  assert.ok(draw(0.6, 'failed'));
  assert.equal(draw(0.6), null);
  assert.ok(draw(0.4));
  assert.equal(draw(0.4, 'passed'), null);
  assert.ok(draw(0.1, 'passed'));
});

test('пропуск пешехода возможен вне ранее размеченных учебных мест', () => {
  const origin = { x: 0, z: 0, yaw: 0 };
  const site = zebra;
  const fixed = startCar(site.origin, 43);
  const planner = createEventPlanner(() => 0);
  assert.equal(planner(fixed, 150, { 'white-cane': 'failed' }, []).site.id, site.id);
  const farSites = roadSites.filter(({ origin }) => Math.hypot(origin.x, origin.z) > 320);
  assert.ok(farSites.length);
  // Find a long street with an unequipped approach using the same street projection the player sees.
  const unbound = roadSites.flatMap(({ street }) => street?.spans ?? []).some((span) => {
    if (span.span < 150) return false;
    const pose = { x: span.from.x, z: span.from.z, yaw: span.yaw };
    for (let along = 10; along < span.span - 75; along += 10) {
      const car = { ...startCar(origin), ...project(pose, 1.8, along), yaw: pose.yaw, speed: 10 };
      const selected = createEventPlanner(() => 0)(car, 200, {}, []);
      if (selected?.id === 'white-cane' && !selected.site) return true;
    }
    return false;
  });
  assert.ok(unbound);
});

test('въезд на рельсы при недостатке места за ними считается ошибкой', () => {
  const { origin, direction } = siteApproaches(rail)[0];
  function step(input, along, speed, dt) {
    const car = { ...startCar(origin), ...project(origin, 1.8, along), speed };
    return tickEpisode(input, car, dt);
  }
  const attempt = () => makeEpisode({ id: 'rail-queue', scenarioId: 'rail-queue', origin, site: rail, direction, seed: 0, free: true });
  const denied = attempt();
  step(denied, -34, 8, 0.1);
  assert.equal(episodeActor(denied).speed, 0);
  step(denied, -3, 5, 1);
  assert.equal(step(denied, 6, 6, 1).outcome, 'failed');
  const allowed = attempt();
  step(allowed, -34, 8, 0.1);
  step(allowed, -5, 0, 7.3);
  step(allowed, -5, 0, 3.5);
  step(allowed, -3, 4, 0.5);
  assert.equal(step(allowed, 6, 6, 1).outcome, 'passed');
});

test('шлагбаум закрывается перед поездом и остаётся закрытым, пока поезд проходит переезд', () => {
  const { origin, direction } = siteApproaches(rail)[0];
  const episode = makeEpisode({ id: 'rail', scenarioId: 'rail-crossing', origin, site: rail, direction, seed: 0, free: true });
  assert.equal(railState(episode).raised, 1);
  assert.equal(railState(episode).red, true);
  episode.seconds = 2;
  assert.equal(railState(episode).raised, 0);
  assert.ok(railState(episode).trainSide > 40);
  episode.seconds = 6.1;
  assert.ok(Math.abs(railState(episode).trainSide) < 1e-8);
  assert.equal(railState(episode).red, true);
  episode.seconds = episode.variant.redSeconds;
  assert.equal(railState(episode).raised, 1);
  assert.equal(railState(episode).red, false);
});

test('пересечение сплошной и замечание за перестроение фиксируются один раз за манёвр', () => {
  const observed = [];
  const coach = createDrivingCoach((id) => observed.push(id));
  const car = { ...startCar(), speed: 6, z: -64 };
  const move = (side, dt = 0.2) => { car.x = -side; return coach(car, [], dt); };
  move(1.8);
  move(0.82);
  move(0.31);
  move(-2.2);
  assert.deepEqual(observed, ['drive-double-line']);
  move(1.8);
  move(0.21);
  move(1.8);
  move(3.12);
  assert.equal(observed.length, 2);
  move(4.21);
  move(4.25);
  assert.deepEqual(observed, ['drive-double-line', 'drive-double-line', 'drive-lane-indicator']);
  car.indicator = 'left';
  move(4, 0.3);
  move(3.7, 0.3);
  move(2.9);
  assert.equal(observed.length, 3);
});

test('превышение под постоянным знаком считается один раз за проезд в его направлении', () => {
  const observed = [];
  const coach = createDrivingCoach((id) => observed.push(id));
  const site = roadSites.find(({ kind }) => kind === 'speedZone');
  const { origin } = siteApproaches(site)[0];
  const car = startCar(origin, 0);
  car.speed = site.limit / 3.6 + 4;
  coach(car, [], 0.1);
  coach(car, [], 1);
  coach(Object.assign(car, project(origin, 1.8, 20)), [], 0.1);
  coach(Object.assign(car, project(origin, -1.8, 0), { yaw: origin.yaw + Math.PI }), [], 0.1);
  assert.deepEqual(observed, ['drive-posted-speed']);
});
