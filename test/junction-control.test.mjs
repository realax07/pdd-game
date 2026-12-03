import assert from 'node:assert/strict';
import { test } from 'node:test';
import { junctions, obstructionAt, streets, surfaceAt } from '../game/district.mjs';
import { createEventPlanner } from '../game/free-events.mjs';
import { approachOf, controlledJunctions, createJunctionObserver, junctionLamp, junctionSignal, trafficControl } from '../game/junction-control.mjs';
import { supportsFreeEvent } from '../game/road-sites.mjs';
import { makeEpisode, project, startCar, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

const square = controlledJunctions.find(({ node }) => node === 'square');
const approach = square.approaches.find(({ street }) => street.id === 'station');
const stopSite = controlledJunctions.find(({ node }) => node === 'north');
const secondary = stopSite.approaches.find(({ sign }) => sign === 'stop');
const major = stopSite.approaches.find(({ sign }) => sign === 'main');

function carAt(arm, along, speed = 5, side = 1.8) {
  return { ...startCar(arm.origin), ...project(arm.origin, side, along), speed };
}

test('у каждого пересечения сети есть светофор и стоп-линия на всех входящих дорогах', () => {
  const expected = junctions.filter(({ id }) => streets.filter(({ from, to }) => id === from || id === to).length >= 3);
  assert.deepEqual(controlledJunctions.map(({ node }) => node), expected.map(({ id }) => id));
  const armIDs = new Set();
  for (const site of controlledJunctions) {
    const incident = streets.filter(({ from, to }) => site.node === from || site.node === to);
    assert.deepEqual(site.approaches.map(({ street }) => street), incident);
    for (const arm of site.approaches) {
      const { id, origin, half, line } = arm;
      assert.ok(!armIDs.has(id));
      armIDs.add(id);
      const pole = project(origin, half + 0.7, line);
      assert.equal(surfaceAt(pole).type, 'sidewalk', id);
      assert.equal(obstructionAt(pole, 0.45), null, id);
      for (const side of [0.3, half - 0.3]) assert.equal(surfaceAt(project(origin, side, line)).type, 'road', id);
      assert.equal(approachOf(carAt(arm, line - 5), 36)?.approach.id, id);
    }
  }
});

test('фазы всех пересечений разводят конфликтующие направления, включая четыре въезда на круг', () => {
  const available = new Set(['green', 'flashing-green', 'yellow']);
  const ring = controlledJunctions.find(({ roundabout }) => roundabout);
  assert.equal(ring.phases, 4);
  assert.equal(ring.approaches.length, 4);
  for (const site of controlledJunctions) {
    const axes = [...new Set(site.approaches.map(({ axis }) => axis))];
    for (let seconds = 0; seconds < 100; seconds += 0.25) {
      assert.ok(axes.filter((axis) => available.has(junctionSignal(site, axis, seconds))).length <= 1, site.node);
    }
    for (const axis of axes) {
      const opposing = site.approaches.filter((arm) => arm.axis === axis);
      assert.ok(opposing.length <= 2);
      if (opposing.length === 2) assert.ok(Math.cos(opposing[0].approach - opposing[1].approach) < -0.94);
      const phases = new Set(Array.from({ length: 75 }, (_, second) => junctionSignal(site, axis, second)));
      assert.deepEqual(phases, new Set(['green', 'flashing-green', 'yellow', 'red', 'red-yellow']));
    }
  }
  const phase = (time) => junctionSignal(square, 0, time - square.offset);
  assert.deepEqual([12.9, 13, 15.9, 16, 19, 46, 48].map(phase), ['green', 'flashing-green', 'flashing-green', 'yellow', 'red', 'red-yellow', 'green']);
});

test('мигающий зелёный разрешает проезд даже в тёмную часть мигания', () => {
  for (const [seconds, lamp] of [[8.25, 2], [8.75, -1]]) {
    assert.equal(junctionSignal(square, approach.axis, seconds), 'flashing-green');
    assert.equal(junctionLamp('flashing-green', seconds), lamp);
    const observe = createJunctionObserver();
    observe(carAt(approach, approach.line - 4), [], 0.1, seconds);
    assert.equal(trafficControl(carAt(approach, approach.line - 4), [], 0.1, seconds), null);
    assert.equal(observe(carAt(approach, approach.line - 1), [], 0.1, seconds + 0.1), null);
  }
});

test('красный и красно-жёлтый дают одну ошибку при пересечении линии, положение за линией не пересчитывается', () => {
  const time = (phase) => phase - square.offset;
  for (const phase of [22, 47]) {
    const observe = createJunctionObserver();
    assert.equal(observe(carAt(approach, -14), [], 0.1, time(phase)), null);
    assert.equal(observe(carAt(approach, -10.5), [], 0.1, time(phase)), 'drive-red-signal');
    assert.equal(observe(carAt(approach, -10), [], 0.1, time(phase)), null);
  }
  const observe = createJunctionObserver();
  observe(carAt(approach, -14), [], 0.1, time(15.7));
  assert.equal(observe(carAt(approach, -10.5), [], 0.1, time(15.9)), null);
  assert.equal(observe(carAt(approach, -8), [], 0.1, time(20)), null);
});

test('на жёлтом учитывается возможность остановки в момент смены сигнала', () => {
  for (const [speed, along, result] of [[4, -16, 'drive-yellow-signal'], [14, -15.5, null]]) {
    const observe = createJunctionObserver();
    observe(carAt(approach, along, speed), [], 0.1, 10.9);
    observe(carAt(approach, along + 1, speed), [], 0.1, 11);
    assert.equal(observe(carAt(approach, -10, speed), [], 0.1, 11.6), result);
  }
});

test('знаки приоритета применяются при выключенном светофоре, а при зелёном действует сигнал', () => {
  const traffic = [carAt(major, -16, 9.2)];
  const dark = () => null;
  const green = createJunctionObserver(() => 'green');
  green(carAt(secondary, -15), traffic, 0.1, 1);
  assert.equal(green(carAt(secondary, secondary.entry), traffic, 0.1, 1.1), null);
  const rolling = createJunctionObserver(dark);
  rolling(carAt(secondary, -15), traffic, 0.1, 1);
  assert.equal(rolling(carAt(secondary, -10, 1), traffic, 0.1, 1.1), 'drive-stop-sign');
  for (const [vehicles, result] of [[traffic, 'drive-junction-yield'], [[], null]]) {
    const observe = createJunctionObserver(dark);
    observe(carAt(secondary, -15), vehicles, 0.1, 1);
    observe(carAt(secondary, secondary.line - 3.1, 0), vehicles, 0.3, 1.3);
    assert.equal(observe(carAt(secondary, secondary.line - 2, 1), vehicles, 0.1, 1.4), null);
    assert.equal(observe(carAt(secondary, secondary.entry - 1.6, 1), vehicles, 0.1, 1.5), result);
  }
});

test('фоновый водитель останавливается по сигналу, а после стоп-линии продолжает освобождать перекрёсток', () => {
  const car = carAt(approach, approach.line - 2.8, 3.2);
  assert.ok(trafficControl(car, [], 0.1, 19)?.target < 1);
  assert.equal(trafficControl(carAt(approach, approach.line - 1), [], 0.1, 19), null);
  assert.equal(trafficControl(carAt(approach, approach.line - 2.8), [], 0.1, 1), null);
});

test('затор назначается только у постоянного размеченного перекрёстка и ожидает зелёного', () => {
  const planned = createEventPlanner(() => 0)(carAt(approach, -43), 55, {}, []);
  assert.equal(planned?.id, 'blocked-junction');
  assert.equal(planned.site.id, square.id);
  assert.equal(supportsFreeEvent(planned.id, planned.origin), true);
  assert.equal(supportsFreeEvent(planned.id, { ...planned.origin, x: planned.origin.x + 1 }), false);
  const simulate = () => makeEpisode({ ...planned, id: 'test', scenarioId: planned.id, seed: 1, free: true });
  const denied = simulate();
  tickEpisode(denied, carAt(approach, -29), 1, undefined, 'red');
  tickEpisode(denied, carAt(approach, -14, 0), 9, undefined, 'red');
  assert.equal(denied.queueMovesAt, undefined);
  tickEpisode(denied, carAt(approach, -7, 4), 1, undefined, 'green');
  assert.equal(tickEpisode(denied, carAt(approach, 13), 1, undefined, 'green').outcome, 'failed');
  const allowed = simulate();
  tickEpisode(allowed, carAt(approach, -29), 1, undefined, 'red');
  tickEpisode(allowed, carAt(approach, -12.4, 0), 12, undefined, 'green');
  tickEpisode(allowed, carAt(approach, -7), 1, undefined, 'green');
  assert.equal(tickEpisode(allowed, carAt(approach, 13), 1, undefined, 'green').outcome, 'passed');
});

test('в отработке красный с жёлтым требует дождаться полного зелёного', () => {
  const scenarioId = 'red-yellow-signal';
  const origin = trainingOrigin(scenarioId);
  const arm = { origin };
  const make = () => makeEpisode({ id: 'sample', scenarioId, origin, seed: 0 });
  for (const [wait, result] of [[9.5, 'failed'], [12, 'passed']]) {
    const episode = make();
    tickEpisode(episode, carAt(arm, -18, 0), wait);
    tickEpisode(episode, carAt(arm, -8, 4), 0.1);
    const attempt = tickEpisode(episode, carAt(arm, 13, 5), 0.1);
    assert.equal(attempt.outcome, result);
    assert.deepEqual(attempt.violations, result === 'failed' ? ['red-yellow'] : []);
  }
});

test('поднятая рука запрещает въезд, если водитель мог остановиться обычным торможением', () => {
  const scenarioId = 'officer-raised';
  const origin = trainingOrigin(scenarioId);
  const arm = { origin };
  const make = (seed) => makeEpisode({ id: 'officer', scenarioId, origin, seed });
  const denied = make(0);
  tickEpisode(denied, carAt(arm, -24, 8.5), 0.1);
  tickEpisode(denied, carAt(arm, -9, 8.5), 1.8);
  assert.equal(tickEpisode(denied, carAt(arm, 12, 8.5), 2).outcome, 'failed');
  const stopped = make(0);
  tickEpisode(stopped, carAt(arm, -24, 8.5), 0.1);
  tickEpisode(stopped, carAt(arm, -12, 0), 5.5);
  tickEpisode(stopped, carAt(arm, -9, 4), 1);
  assert.equal(tickEpisode(stopped, carAt(arm, 12, 7), 2).outcome, 'passed');
  const exception = make(1);
  tickEpisode(exception, carAt(arm, -20, 12.8), 0.1);
  tickEpisode(exception, carAt(arm, -16.2, 12.8), 0.3);
  assert.equal(exception.canContinueRaised, true);
  tickEpisode(exception, carAt(arm, -9, 12.8), 0.6);
  assert.equal(tickEpisode(exception, carAt(arm, 12, 12.8), 1.6).outcome, 'passed');
});
