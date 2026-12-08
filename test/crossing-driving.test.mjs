import assert from 'node:assert/strict';
import test from 'node:test';
import { describeResult } from '../game/catalog.mjs';
import { controlledCrossingLine, queueBlocksCrossing, tram, tramBoarding, tramStopLine, tramStopZone, unbarredStop, zebraEdge } from '../game/crossing-driving.mjs';
import { courtyardExits, residentialZones, tramRoute, tramStops, surfaceAt } from '../game/district.mjs';
import { createEventPlanner } from '../game/free-events.mjs';
import { siteApproaches, supportsFreeEvent } from '../game/road-sites.mjs';
import { episodeActor, episodeSignal, makeEpisode, measure, project, startCar, tickEpisode, trainingOrigin } from '../game/simulation.mjs';
import { advanceTraffic, createTraffic, scriptedTraffic, trafficPose, tramAvailable } from '../game/traffic.mjs';

function exercise(scenarioId, seed = 0) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: scenarioId, scenarioId, origin, seed });
  const move = (along, { dt = 0.05, speed = 3, side = 1.83, length = 4.4 } = {}) =>
    tickEpisode(episode, { ...project(origin, side, along), yaw: origin.yaw, speed, length }, dt);
  const wait = (along, dt) => move(along, { dt, speed: 0 });
  move(-25);
  return { episode, move, wait };
}

test('табло требует ждать до выключения, даже если пассажир уже дошёл', () => {
  const hurry = exercise('tram-boarding', 0);
  hurry.wait(-16, 5.3);
  assert.equal(tramBoarding(hurry.episode).doors, false);
  assert.equal(tramBoarding(hurry.episode).display, true);
  hurry.move(tramStopZone.start - 1.5, { side: 5.25, speed: 0.25 });
  hurry.wait(-15, 2);
  assert.deepEqual(hurry.move(15, { side: 5.25 }).violations, ['display']);
  const safe = exercise('tram-boarding', 1);
  safe.wait(-13, 8);
  assert.equal(tramBoarding(safe.episode).display, false);
  assert.equal(safe.move(15, { side: 5.25 }).outcome, 'passed');
});

test('без табло нужно уступить и при посадке, и при высадке', () => {
  for (const seed of [2, 3]) {
    const unsafe = exercise('tram-boarding', seed);
    const { episode } = unsafe;
    assert.equal(tramBoarding(episode).display, false);
    const first = tramBoarding(episode, 1).passenger;
    const later = tramBoarding(episode, 2.5).passenger;
    assert.equal(later.side > first.side, Boolean(seed % 2));
    unsafe.wait(-19, 2.5);
    unsafe.move(tramStopZone.door - 1.2, { side: episodeActor(episode).side });
    unsafe.wait(-15, 8);
    assert.deepEqual(unsafe.move(15, { side: 5.25 }).violations, ['passenger']);
  }
});

test('остановка без разметки проверяет границу по задней части трамвая', () => {
  const safe = exercise('tram-unmarked', 1);
  const { site } = safe.episode;
  assert.equal(site.marked, false);
  assert.equal(tramStopLine(site), -tram.length / 2);
  // The bumper is beyond the usual marking but still behind the tram.
  safe.move(-8.8, { dt: 1, side: 5.25, speed: 0 });
  assert.equal(tramBoarding(safe.episode).display, true);
  assert.equal(safe.episode.violations.size, 0);
  safe.move(-8.8, { dt: 8, side: 5.25, speed: 0 });
  assert.equal(safe.move(15, { side: 5.25 }).outcome, 'passed');

  const early = exercise('tram-unmarked', 0);
  early.move(-8.2, { side: 5.25, speed: 0.1 });
  early.move(-8.2, { dt: 8, side: 5.25, speed: 0 });
  const result = early.move(15, { side: 5.25 });
  assert.deepEqual(result.violations, ['display']);
  assert.deepEqual(describeResult(early.episode.scenario, result.outcome, result.violations).map(({ rule }) => rule), ['14.6']);
});

test('площадка поднимается над дорогой, пассажиру уступают и при выключенном табло', () => {
  const boarding = exercise('tram-platform', 2);
  const { episode } = boarding;
  const { origin, site } = episode;
  assert.equal(surfaceAt(project(origin, 5.25, 0)).type, 'road');
  assert.equal(surfaceAt(project(origin, site.platform.near + 0.45, tramStopZone.door)).type, 'sidewalk');
  assert.equal(tramBoarding(episode).inRoad, false);
  boarding.wait(-15, 2);
  assert.equal(tramBoarding(episode).display, false);
  assert.equal(tramBoarding(episode).inRoad, true);
  boarding.move(tramStopZone.door - 1.5, { side: episodeActor(episode).side });
  boarding.wait(-15, 8);
  assert.deepEqual(boarding.move(15, { side: 5.25 }).violations, ['passenger']);

  const alighting = exercise('tram-platform', 1);
  alighting.wait(-15, 3.8);
  assert.equal(tramBoarding(alighting.episode).inRoad, false);
  assert.equal(tramBoarding(alighting.episode).display, true);
  alighting.move(tramStopZone.start - 1.5, { side: 5.25 });
  alighting.wait(-15, 3);
  assert.deepEqual(alighting.move(15, { side: 5.25 }).violations, ['display']);
});

test('трамвайные остановки на пути и событие планируется только у стоящего трамвая', () => {
  for (const site of tramStops) {
    const [{ origin }] = siteApproaches(site);
    const dock = trafficPose(tramRoute, site.trackAt, 1, tram.lane);
    const location = measure(origin, dock);
    assert.ok(Math.abs(location.along) < 0.08 && Math.abs(location.side - tram.lane) < 0.08);
    assert.equal(surfaceAt(project(origin, site.street.half + 0.95, 4.5)).type, 'sidewalk');
    assert.ok(supportsFreeEvent(site.exercise, origin));
    if (site.exercise !== 'tram-boarding') assert.equal(supportsFreeEvent('tram-boarding', origin), false);
    for (const lane of [1.83, 5.25]) {
      const car = startCar(origin, 41, lane);
      assert.equal(createEventPlanner(() => 0)(car, 60, {}, []), null);
      assert.equal(createEventPlanner(() => 0)(car, 60, {}, [], true, () => true)?.site, site);
      assert.equal(createEventPlanner(() => 0.60)(car, 60, {}, [], true, () => true), null);
      assert.equal(createEventPlanner(() => 0.60)(car, 60, { [site.exercise]: 'failed' }, [], true, () => true)?.id, site.exercise);
    }
  }
  const site = tramStops[0];
  const tramCar = createTraffic(site).find(({ atStop }) => atStop === site.id);
  assert.ok(tramAvailable([tramCar], site));
  const origin = siteApproaches(site)[0].origin;
  const late = makeEpisode({ id: 'late', scenarioId: 'tram-boarding', origin, seed: 0, site, free: true });
  assert.equal(tickEpisode(late, startCar(origin, 8, 5.25), 0.05, [tramCar]).shown, false);
  for (let frame = 0; frame < 440; frame++) advanceTraffic([tramCar], [], 0.025, undefined, undefined, site.id);
  assert.ok(Math.abs(tramCar.distance - site.trackAt) < 1e-8);
  assert.equal(tramCar.atStop, site.id);
  for (let frame = 0; frame < 440; frame++) advanceTraffic([tramCar], [], 0.025);
  assert.equal(tramCar.atStop, undefined);
  assert.ok(tramCar.distance > site.trackAt + 25);
});

for (const [scenarioId, zone] of [['residential-exit', residentialZones[0]], ['courtyard-exit-drive', courtyardExits[0]]]) {
  test(`${scenarioId} различает уступание, превышение скорости и помеху на тротуаре`, () => {
    const { origin, roadLine, walkLine } = zone;
    const make = (seed) => makeEpisode({ id: 'exit-test', scenarioId, origin, seed });
    const pose = (side, along, speed = 4, yaw = origin.yaw) => ({ ...startCar(origin), ...project(origin, side, along), speed, yaw });
    const moving = { ...pose(-8, roadLine + 1.9, 6, origin.yaw - Math.PI / 2), id: 'exit-test' };
    const clear = { ...moving, ...project(origin, 14, roadLine + 1.9) };
    const turn = pose(12, roadLine + 2.2, 4, origin.yaw - Math.PI / 2);
    for (const [speed, traffic, errors] of [[5, [clear], []], [8, [moving], ['speed', 'vehicle']]]) {
      const episode = make(0);
      assert.equal(episode.site, zone);
      tickEpisode(episode, pose(1.8, -31, speed), 0.1, traffic);
      assert.equal(scriptedTraffic(episode).readyToMerge, false);
      tickEpisode(episode, pose(1.8, roadLine - 5), 0.2, traffic);
      tickEpisode(episode, pose(1.8, roadLine - 1.2), 0.2, traffic);
      assert.deepEqual(tickEpisode(episode, turn, 0.2, [clear]).violations, errors);
    }
    const pedestrian = { ...pose(1.8, walkLine, 0, origin.yaw + Math.PI / 2), kind: 'pedestrian' };
    const crossing = make(1);
    tickEpisode(crossing, pose(1.8, -31), 0.1, [pedestrian]);
    tickEpisode(crossing, pose(1.8, walkLine - 2.6), 0.1, [pedestrian]);
    assert.deepEqual(tickEpisode(crossing, turn, 0.2, []).violations, ['pedestrian']);
    assert.equal(episodeActor(crossing).kind, 'person');
  });
}

test('a green light does not take priority over pedestrians still crossing', () => {
  const red = exercise('pedestrian-green');
  assert.equal(episodeSignal(red.episode), 'red');
  red.move(controlledCrossingLine - 2.1);
  red.wait(-5, 10);
  assert.deepEqual(red.move(5).violations, ['signal']);

  const early = exercise('pedestrian-green');
  early.wait(-8, 4.4);
  assert.equal(episodeSignal(early.episode), 'green');
  assert.ok(episodeActor(early.episode).side > 0);
  early.move(-3);
  const result = early.move(5);
  const rules = describeResult(early.episode.scenario, result.outcome, result.violations);
  assert.deepEqual(rules.map(({ rule }) => rule), ['14.3']);

  const safe = exercise('pedestrian-green', 3);
  safe.wait(-8, 10);
  safe.move(-3);
  assert.equal(safe.move(5).outcome, 'passed');
});

test('the queue behind the zebra must leave room for the entire selected vehicle', () => {
  const early = exercise('crosswalk-queue');
  const actor = episodeActor(early.episode);
  assert.ok(queueBlocksCrossing(actor));
  assert.equal(scriptedTraffic(early.episode).length, actor.length);
  assert.equal(scriptedTraffic(early.episode).brake, true);
  const gap = { ...actor, along: zebraEdge + actor.length / 2 + 4.7 };
  assert.equal(queueBlocksCrossing(gap, 4.3), false);
  assert.equal(queueBlocksCrossing(gap, 4.76), true);
  early.move(-3.8);
  early.wait(-2, 11);
  assert.equal(early.move(5).outcome, 'failed');

  const safe = exercise('crosswalk-queue', 3);
  safe.wait(-4.1, 13);
  assert.equal(scriptedTraffic(safe.episode).brake, false);
  safe.move(-3.8);
  assert.equal(safe.move(5).outcome, 'passed');
});

test('the white cane grants priority before the pedestrian enters the lane', () => {
  const early = exercise('white-cane');
  assert.equal(episodeActor(early.episode).cane, true);
  assert.equal(episodeActor(early.episode).walking, false);
  early.move(-3);
  assert.equal(early.move(5).outcome, 'failed');

  const safe = exercise('white-cane');
  safe.wait(-4, 9);
  safe.move(-3);
  assert.equal(safe.move(5).outcome, 'passed');
});

test('школьный автобус требует отдельно снизить скорость и уступить ребёнку', () => {
  const fast = exercise('school-bus-crossing');
  fast.move(-13, { speed: 8 });
  fast.move(-7, { speed: 8, dt: 8 });
  fast.move(-4, { speed: 8 });
  assert.deepEqual(fast.move(7, { speed: 8 }).violations, ['approach']);

  const early = exercise('school-bus-crossing');
  early.move(-13, { speed: 8 });
  early.move(-4, { speed: 2, dt: 2 });
  early.move(-1.5, { speed: 2 });
  const failure = early.move(7, { speed: 2 });
  assert.deepEqual(failure.violations, ['pedestrian']);
  assert.deepEqual(describeResult(early.episode.scenario, failure.outcome, failure.violations).map(({ rule }) => rule), ['14.7']);

  const both = exercise('school-bus-crossing');
  both.move(-13, { speed: 8 });
  both.move(-1.5, { speed: 8, dt: 2 });
  const bothFailures = both.move(7, { speed: 8 });
  assert.deepEqual(bothFailures.violations, ['approach', 'pedestrian']);
  const feedback = describeResult(both.episode.scenario, bothFailures.outcome, bothFailures.violations);
  assert.equal(feedback.length, 1);
  assert.match(feedback[0].reason, /снизить скорость.*пропустите детей/);

  const safe = exercise('school-bus-crossing', 3);
  safe.wait(-4, 0.1);
  assert.equal(episodeActor(safe.episode).walking, false);
  safe.wait(-4, 8);
  assert.ok(episodeActor(safe.episode).side < 0);
  safe.move(-3, { speed: 2 });
  assert.equal(safe.move(7, { speed: 2 }).outcome, 'passed');
});

test('the residential exercise reports speeding and failure to yield separately', () => {
  const early = exercise('residential-pedestrian');
  early.move(-2, { speed: 6 });
  assert.deepEqual(early.move(21).violations, ['pedestrian', 'speed']);

  const safe = exercise('residential-pedestrian');
  safe.wait(-6, 9);
  safe.move(2, { speed: 5.4 });
  assert.equal(safe.move(21, { speed: 5.4 }).outcome, 'passed');
});

test('the ungated railway distinguishes the ten-metre stopping point and the tracks', () => {
  const early = exercise('unbarred-rail');
  early.wait(unbarredStop - 2.1, 1);
  early.move(-3.8);
  early.wait(-2, 9);
  assert.deepEqual(early.move(6).violations, ['approach', 'tracks']);

  const tooClose = exercise('unbarred-rail');
  tooClose.wait(unbarredStop - 2, 1);
  tooClose.wait(unbarredStop - 2, 9);
  assert.deepEqual(tooClose.move(6).violations, ['approach']);

  const safe = exercise('unbarred-rail');
  safe.wait(unbarredStop - 2.2, 1);
  safe.wait(unbarredStop - 2.2, 9);
  assert.equal(safe.move(6).outcome, 'passed');
});
