import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongPath, junctions, obstructionAt, streets, surfaceAt } from '../game/district.mjs';
import { createEventPlanner } from '../game/free-events.mjs';
import { approachOf, controlledJunctions, createJunctionObserver, createJunctionSignals, junctionLamp, junctionSignal, trafficControl } from '../game/junction-control.mjs';
import { supportsFreeEvent } from '../game/road-sites.mjs';
import { episodeActor, makeEpisode, project, startCar, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

const square = controlledJunctions.find(({ node }) => node === 'square');
const approach = square.approaches.find(({ street }) => street.id === 'station');
const stopSite = controlledJunctions.find(({ node }) => node === 'north');
const secondary = stopSite.approaches.find(({ sign }) => sign === 'stop');
const major = stopSite.approaches.find(({ sign }) => sign === 'main');
const signedJunctions = controlledJunctions.filter(({ approaches }) => approaches.some(({ flashingExercise }) => flashingExercise));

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

test('перекрёсток переходит на мигание после общего красного и восстанавливает цикл с общей паузой', () => {
  for (const site of signedJunctions) {
    const phases = [...new Set(site.approaches.map(({ axis }) => axis))];
    for (let begin = 0; begin < 80; begin += 0.25) {
      const { signalAt, startFlashing, restore, reset } = createJunctionSignals();
      startFlashing(site, begin);
      let end = begin;
      while (signalAt(site, 0, end) !== 'flashing-yellow' && end < begin + 25) {
        for (const axis of phases) assert.equal(signalAt(site, axis, end), junctionSignal(site, axis, end));
        end += 0.25;
      }
      for (const axis of phases) {
        assert.equal(signalAt(site, axis, end), 'flashing-yellow');
        assert.equal(junctionSignal(site, axis, end - 0.3), 'red');
      }
      assert.equal(signalAt(square, 0, end), junctionSignal(square, 0, end));
      restore(site, end);
      assert.deepEqual(phases.map((axis) => signalAt(site, axis, end + 2.9)), phases.map(() => 'red'));
      assert.equal(signalAt(site, 0, end + 3), 'red-yellow');
      assert.equal(signalAt(site, 0, end + 5), 'green');
      for (const axis of phases.filter((axis) => axis > 0)) assert.equal(signalAt(site, axis, end + 5), 'red');
      reset();
      assert.equal(signalAt(site, 0, end + 5), junctionSignal(site, 0, end + 5));
    }
  }
  const signals = createJunctionSignals();
  signals.startFlashing(stopSite, 0);
  signals.restore(stopSite, 0);
  assert.equal(signals.signalAt(stopSite, 0, 27), junctionSignal(stopSite, 0, 27));
});

test('мигающий жёлтый разыгрывается со второстепенных улиц всех трёх оснащённых перекрёстков', () => {
  assert.equal(signedJunctions.length, 3);
  for (const site of signedJunctions) {
    for (const arm of site.approaches) {
      const inbound = arm.street.to === site.node;
      const point = alongPath(arm.street, inbound ? arm.street.length - 39 : 39);
      const origin = { ...point, yaw: point.yaw + (inbound ? 0 : Math.PI) };
      const player = carAt({ origin }, 0);
      const id = arm.flashingExercise;
      const planned = createEventPlanner(() => 0)(player, 50, {}, []);
      if (!id) {
        assert.equal(supportsFreeEvent('flashing-junction', arm.origin), false);
        assert.equal(supportsFreeEvent('flashing-stop', arm.origin), false);
        assert.notEqual(planned?.site, site);
        continue;
      }
      assert.equal(planned?.site, site, arm.street.id);
      assert.equal(planned?.id, id);
      assert.equal(supportsFreeEvent(id, arm.origin), true);
      assert.equal(createEventPlanner(() => 0.6)(player, 50, {}, []), null);
      assert.equal(createEventPlanner(() => 0.6)(player, 50, { [id]: 'failed' }, [])?.id, id);
    }
  }
});

test('на мигающем жёлтом STOP обязателен, фоновый поток уступает главной', () => {
  const flash = () => 'flashing-yellow';
  assert.equal(junctionLamp(flash(), 0.1), 1);
  assert.equal(junctionLamp(flash(), 0.6), -1);
  const approach = carAt(secondary, secondary.line - 3.1, 0);
  assert.equal(trafficControl(approach, [], 0.15, 5, flash)?.target, 0);
  assert.equal(trafficControl(approach, [], 0.25, 5.25, flash), null);
  assert.ok(trafficControl(approach, [carAt(major, -14, 8)], 0.1, 5.4, flash)?.waiting);
  assert.equal(trafficControl(carAt(major, major.line - 3.2), [approach], 0.1, 5.4, flash), null);
  const observer = createJunctionObserver(flash);
  observer(carAt(secondary, secondary.line - 4), [], 0.1, 0.6);
  assert.equal(observer(carAt(secondary, secondary.line - 2), [], 0.1, 0.7), 'drive-stop-sign');
  const graded = createJunctionObserver(flash);
  graded(carAt(secondary, secondary.line - 4), [], 0.1, 0.6, secondary);
  assert.equal(graded(carAt(secondary, secondary.line - 2), [], 0.1, 0.7, secondary), undefined);
});

test('на постоянном перекрёстке попытка начинается только при мигании и оценивает обе обязанности', () => {
  const flashing = 'flashing-yellow';
  const make = (site, arm) => makeEpisode({ id: 'flash', scenarioId: arm.flashingExercise, origin: arm.origin, seed: 1,
    site, direction: arm.direction, free: true });
  const step = (episode, arm, along, speed, vehicles = [], signal = flashing) =>
    tickEpisode(episode, carAt(arm, along, speed), 0.3, vehicles, signal);
  for (const [stop, busy, failures] of [[true, false, []], [false, false, ['stop']], [true, true, ['traffic']], [false, true, ['stop', 'traffic']]]) {
    const episode = make(stopSite, secondary);
    step(episode, secondary, -18, 8, [], 'red');
    assert.equal(episode.shown, false);
    step(episode, secondary, -17, 7);
    assert.equal(episode.shown, true);
    step(episode, secondary, secondary.line - 3.2, stop ? 0 : 1.5);
    step(episode, secondary, secondary.entry - 1.6, 3, busy ? [carAt(major, -15, 8)] : []);
    const result = step(episode, secondary, 13, 5);
    assert.equal(result.outcome, failures.length ? 'failed' : 'passed');
    assert.deepEqual(result.violations, failures);
  }
  const yieldSite = signedJunctions.find(({ node }) => node === 'northBridgeEast');
  const arm = yieldSite.approaches.find(({ sign }) => sign === 'yield');
  const cross = yieldSite.approaches.find(({ sign }) => sign === 'main');
  const attempt = make(yieldSite, arm);
  step(attempt, arm, -19, 5);
  assert.equal(episodeActor(attempt), null);
  step(attempt, arm, arm.entry - 1.6, 5, [carAt(cross, -16, 8)]);
  assert.deepEqual(step(attempt, arm, 13, 5).violations, ['decision']);
  const early = make(yieldSite, arm);
  step(early, arm, -19, 8, [], 'green');
  assert.equal(step(early, arm, arm.entry - 1.6, 8, [], 'green').shown, false);

  const waiting = make(stopSite, secondary);
  step(waiting, secondary, secondary.line - 3.2, 0, [], 'red');
  assert.equal(waiting.shown, false);
  step(waiting, secondary, secondary.entry - 1.6, 3);
  assert.equal(step(waiting, secondary, 13, 5).outcome, 'passed');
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
