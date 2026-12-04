import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getScenario } from '../game/catalog.mjs';
import { obstructionAt, surfaceAt } from '../game/district.mjs';
import { createDrivingCoach } from '../game/driving-coach.mjs';
import { createEventPlanner } from '../game/free-events.mjs';
import { roadMarkings } from '../game/road-markings.mjs';
import { freeEvents, roadSites, siteApproaches, siteTypes } from '../game/road-sites.mjs';
import { episodeActor, makeEpisode, project, railState, startCar, tickEpisode } from '../game/simulation.mjs';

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
      if (!site.approaches) {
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
