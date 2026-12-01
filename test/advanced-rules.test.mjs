import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { drivingScenarios, ruleId, scenarios } from '../game/catalog.mjs';
import { paths, references } from '../game/rule-sources.mjs';
import { episodeSignal, makeEpisode, project, railState, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

function prepare(scenarioId) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: 'test', scenarioId, origin, seed: 0 });
  const step = (along, options = {}) => {
    const { side = 1.8, yaw = 0, speed = 4, dt = 0.1, ...equipment } = options;
    return tickEpisode(episode, { ...project(origin, side, along), speed, yaw: origin.yaw + yaw, ...equipment }, dt);
  };
  step(-25, { speed: 0, side: episode.scenario.startSide ?? 1.8 });
  return { episode, step };
}

test('STOP: полная остановка перед линией отличается от медленного проезда', () => {
  const good = prepare('mandatory-stop');
  good.step(-11.2, { speed: 0, dt: 0.45 });
  good.step(-8.3);
  assert.equal(good.step(12).outcome, 'passed');
  const bad = prepare('mandatory-stop');
  bad.step(-9.8, { speed: 0.45, dt: 0.7 });
  assert.equal(bad.step(12).outcome, 'failed');
});

test('мигающий жёлтый: уступание проверяется даже без красного светофора', () => {
  const bad = prepare('flashing-junction');
  assert.equal(episodeSignal(bad.episode), 'flashing-yellow');
  bad.step(-6.6, { dt: 3.7 });
  assert.equal(bad.step(12).outcome, 'failed');
  const good = prepare('flashing-junction');
  good.step(-11, { speed: 0, dt: 8 });
  good.step(-6.6);
  assert.equal(good.step(12).outcome, 'passed');
});

test('затор: разрешение светофора не даёт зачёт при занятом выезде', () => {
  const bad = prepare('blocked-junction');
  assert.equal(episodeSignal(bad.episode), 'green');
  bad.step(-7, { dt: 2 });
  assert.equal(bad.step(13).outcome, 'failed');
  const good = prepare('blocked-junction');
  good.step(-11, { speed: 0, dt: 11 });
  good.step(-7);
  assert.equal(good.step(13).outcome, 'passed');
});

test('стрелка при красном: уступить при повороте, прямо ехать нельзя', () => {
  const good = prepare('arrow-right');
  good.step(-12, { speed: 0, dt: 9, side: 5.25 });
  good.step(-8, { side: 5.25 });
  assert.equal(good.step(-5.2, { side: 12, yaw: -Math.PI / 2 }).outcome, 'passed');
  const bad = prepare('arrow-right');
  bad.step(-8, { side: 5.25, dt: 3.4 });
  assert.deepEqual(bad.step(-5.2, { side: 12, yaw: -Math.PI / 2 }).violations, ['traffic']);
  const wrongDirection = prepare('arrow-right');
  wrongDirection.step(-8, { side: 5.25 });
  assert.deepEqual(wrongDirection.step(12, { side: 5.25 }).violations, ['direction']);
});

test('предписанный поворот: учитываются крайняя полоса, сигнал и направление выезда', () => {
  const good = prepare('mandatory-right');
  good.step(-8, { side: 5.25, indicator: 'right' });
  assert.equal(good.step(-5.1, { side: 11, yaw: -Math.PI / 2 }).outcome, 'passed');
  const bad = prepare('mandatory-right');
  bad.step(-8, { side: 2.1, hazards: true, indicator: 'right' });
  assert.deepEqual(bad.step(2, { side: 11, yaw: -Math.PI / 2 }).violations, ['exit', 'indicator', 'lane']);
});

test('переезд: начинающееся открытие не снимает запрет', () => {
  const bad = prepare('rail-crossing');
  bad.step(-12, { speed: 0, dt: 10 });
  assert.ok(railState(bad.episode).raised > 0);
  assert.ok(railState(bad.episode).red);
  bad.step(-8.5);
  assert.equal(bad.step(12).outcome, 'failed');
  const good = prepare('rail-crossing');
  good.step(-12, { speed: 0, dt: 11.3 });
  assert.equal(railState(good.episode).raised, 1);
  assert.equal(railState(good.episode).red, false);
  good.step(-8.5);
  assert.equal(good.step(12).outcome, 'passed');
});

test('остановка у зебры: 5 метров проверяются перед переходом, а не за ним', () => {
  assert.equal(prepare('parking-crossing').step(-8, { side: 5.8, speed: 0, dt: 1.6 }).outcome, 'failed');
  assert.equal(prepare('parking-crossing').step(5, { side: 5.8, speed: 0, dt: 1.6 }).outcome, 'passed');
});

test('жилой участок: применяется ограничение 20 км/ч, оценивается только зона', () => {
  const good = prepare('residential-speed');
  good.step(-23, { speed: 12 });
  good.step(0, { speed: 5.5 });
  assert.equal(good.step(18).outcome, 'passed');
  const bad = prepare('residential-speed');
  bad.step(0, { speed: 6.8 });
  assert.equal(bad.step(18).outcome, 'failed');
});

test('начало движения: нужен указатель до движения и интервал до попутного автомобиля', () => {
  const good = prepare('start-from-curb');
  good.step(-25, { side: 5.85, speed: 0, dt: 10 });
  good.step(-21, { side: 5.6, indicator: 'left' });
  assert.equal(good.step(-16, { side: 2.2, indicator: 'left' }).outcome, 'passed');
  const bad = prepare('start-from-curb');
  bad.step(-23, { side: 5.6, dt: 3 });
  assert.deepEqual(bad.step(-20, { side: 2.2 }).violations, ['indicator', 'traffic']);
});

test('дневной свет оценивается на ходу, а аварийка при вынужденной остановке', () => {
  const good = prepare('running-lights');
  good.step(-23, { speed: 0, lowBeam: false, dt: 1.5 });
  assert.equal(good.step(17, { lowBeam: true }).outcome, 'passed');
  const bad = prepare('running-lights');
  bad.step(-21, { lowBeam: false });
  assert.equal(bad.step(17, { lowBeam: true }).outcome, 'failed');
  assert.equal(prepare('breakdown-hazard').step(3, { side: 5.8, speed: 0, dt: 1.6, hazards: true }).outcome, 'passed');
  assert.equal(prepare('breakdown-hazard').step(3, { side: 5.8, speed: 0, dt: 1.6, indicator: 'right' }).outcome, 'failed');
});

test('у каждого упражнения есть исходная позиция и связь с реестром; представлены все главы', async () => {
  const coverage = JSON.parse(await readFile(new URL('../content/coverage.json', import.meta.url), 'utf8'));
  const entries = new Map(coverage.entries.map((entry) => [entry.id, entry]));
  const chapters = new Set();
  for (const scenario of scenarios) {
    for (const rule of scenario.rules) {
      const id = ruleId(rule);
      const entry = entries.get(id);
      assert.ok(entry?.scenarios.includes(scenario.id), `${scenario.id} / ${id}`);
      if (entry.path) {
        const [path, line, endLine] = references[id];
        assert.deepEqual([paths[path], line, endLine], [entry.path, entry.line, entry.endLine]);
      }
      if (id.startsWith('rule:')) chapters.add(Number(id.slice(5).split('.')[0]));
    }
    if (scenario.format === 'decision') {
      assert.equal(new Set(scenario.options).size, 3);
      assert.ok(scenario.options[scenario.correct]);
      assert.ok(scenario.explanation);
    }
  }
  assert.equal(new Set(scenarios.map(({ id }) => id)).size, scenarios.length);
  assert.equal(chapters.size, 26);
  assert.ok(drivingScenarios.some(({ layout }) => layout === 'roundabout'));
  const linkedRules = [...entries.values()].filter(({ id, status }) => id.startsWith('rule:') && status === 'partial');
  assert.equal(coverage.coverage.rule.linked, linkedRules.length);
  const referencesOnly = [...entries.values()].filter(({ id, status }) => id.startsWith('rule:') && status === 'reference');
  assert.deepEqual(referencesOnly.map(({ id }) => id), ['rule:1.5(1)', 'rule:2.1', 'rule:2.3', 'rule:19.8', 'rule:19.9']);
  assert.equal(linkedRules.length + referencesOnly.length, coverage.counts.rule);
  assert.equal(coverage.coverage.rule.review, 0);
  assert.ok(coverage.coverage['rule-case'].review > 0);
});
