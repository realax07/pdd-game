import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseScenario, describeResult, getScenario, variantOf } from '../game/catalog.mjs';
import { advanceCar, makeEpisode, measure, nearAnchors, project, startCar, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

function track(scenarioId, seed = 0) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: 'attempt', scenarioId, origin, seed });
  return {
    episode,
    step(along, side = 1.8, speed = 5, dt = 0.1, extra = {}) {
      return tickEpisode(episode, { ...project(origin, side, along), speed, yaw: origin.yaw, ...extra }, dt);
    },
    approach() { this.step(-25); },
  };
}

test('скорость учитывает границы зоны и вариант ограничения', () => {
  const good = track('speed');
  good.approach();
  good.step(-20.5, 1.8, 13);
  good.step(-10, 1.8, 8.3);
  assert.equal(good.step(18).outcome, 'passed');
  const bad = track('speed', 1);
  bad.approach();
  bad.step(0, 1.8, 12);
  assert.equal(bad.step(18).outcome, 'failed');
});

test('светофор различает проезд красного и остановку до разрешающего сигнала', () => {
  const bad = track('signal');
  bad.approach();
  bad.step(-9.5);
  assert.equal(bad.step(12).outcome, 'failed');
  const good = track('signal');
  good.approach();
  assert.equal(good.step(-11.1, 1.8, 0, 12), null);
  good.step(-9);
  assert.equal(good.step(12).outcome, 'passed');
});

for (const scenarioId of ['priority', 'equal']) {
  test(`${scenarioId}: можно проехать после пересечения главной траектории`, () => {
    const bad = track(scenarioId);
    bad.approach();
    bad.step(-6.5, 1.8, 6, 3.8);
    assert.equal(bad.step(12).outcome, 'failed');
    const good = track(scenarioId);
    good.approach();
    good.step(-9, 1.8, 0, 6.4);
    good.step(-6.5);
    assert.equal(good.step(12).outcome, 'passed');
  });
}

test('пешеход: машина уступает по траектории, соседняя полоса оценивается отдельно', () => {
  const bad = track('pedestrian');
  bad.approach();
  bad.step(-2, 1.8, 4, 4);
  assert.equal(bad.step(6).outcome, 'failed');
  const good = track('pedestrian');
  good.approach();
  good.step(-4.4, 1.8, 0, 7);
  good.step(-2, 1.8, 4);
  assert.equal(good.step(7).outcome, 'passed');
});

test('левый поворот: конфликт со встречной машиной сохраняется, уход на другую ветку прерывает оценку', () => {
  const angle = { yaw: Math.PI / 2 };
  const bad = track('left');
  bad.approach();
  bad.step(0, 0, 5, 3, angle);
  assert.equal(bad.step(2, -11, 4, 0.1, angle).outcome, 'failed');
  const good = track('left');
  good.approach();
  good.step(-4, 1.8, 0, 6.4);
  good.step(0, 0, 4, 0.1, angle);
  assert.equal(good.step(2, -11, 4, 0.1, angle).outcome, 'passed');
  const skipped = track('left');
  skipped.approach();
  assert.equal(skipped.step(30).outcome, 'aborted');
});

test('перестроение: оценка различает сигнал, приоритет и сплошную', () => {
  const right = { indicator: 'right' };
  const bad = track('lane');
  bad.approach();
  bad.step(-5, 3.6, 4, 3.6);
  const badResult = bad.step(-3, 5, 4);
  assert.deepEqual(badResult.violations, ['indicator', 'traffic']);
  const good = track('lane');
  good.approach();
  good.step(0, 1.8, 4, 8, right);
  good.step(4, 3.8, 4, 0.1, right);
  assert.equal(good.step(7, 4.7, 4, 0.1, right).outcome, 'passed');
  const solid = track('lane', 3);
  solid.approach();
  const result = solid.step(18);
  assert.equal(result.outcome, 'passed');
  const rules = describeResult(getScenario('lane'), 'passed', [], variantOf('lane', 3));
  assert.deepEqual(rules.map(({ rule }) => rule), ['9.7']);
  const wrongSolid = track('lane', 3);
  wrongSolid.approach();
  assert.ok(wrongSolid.step(0, 4, 4, 0.1, right).violations.includes('marking'));
  const hazard = track('lane');
  hazard.approach();
  hazard.step(0, 1.8, 4, 8, right);
  hazard.step(4, 3.8, 4, 0.1, { ...right, hazards: true });
  assert.ok(hazard.step(7, 4.7).violations.includes('indicator'));
});

test('краткая остановка разрешена под 3.28, а под 3.27 — после конца зоны', () => {
  for (const [seed, along, expected] of [[0, 0, 'failed'], [1, 0, 'passed'], [0, 14, 'passed']]) {
    const scenario = track('stop', seed);
    scenario.approach();
    assert.equal(scenario.step(along, 6, 0, 1.6).outcome, expected);
  }
});

test('адаптация чаще выбирает ошибки и новые ситуации и оставляет изученные темы в ротации', () => {
  const counts = { speed: 0, signal: 0, left: 0 };
  for (let sample = 0; sample < 800; sample++) {
    counts[chooseScenario(Object.keys(counts), { speed: 'failed', left: 'passed' }, [], () => sample / 800)]++;
  }
  assert.deepEqual(counts, { speed: 400, signal: 300, left: 100 });
  assert.equal(chooseScenario(['speed', 'signal', 'left'], { speed: 'failed', left: 'passed' }, ['speed', 'left', 'speed'], () => 0), 'signal');
});

test('поездка подбирает участок впереди и пересчитывает сторону при повороте', () => {
  const initial = startCar();
  assert.equal(nearAnchors(initial).junction.z, -90);
  for (let frame = 0; frame < 360; frame++) advanceCar(initial, { gas: true }, 1 / 60);
  assert.ok(initial.z > -82);
  assert.ok(initial.speed > 12);
  const east = nearAnchors({ x: -38, z: 1.8, yaw: Math.PI / 2 }).junction;
  assert.equal(east.x, 0);
  assert.ok(Math.abs(measure(east, { x: -38, z: 1.8 }).side - 1.8) < 0.001);
  assert.equal(track('signal').step(10).shown, false);
});
