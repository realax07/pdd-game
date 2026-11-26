import assert from 'node:assert/strict';
import { test } from 'node:test';
import { obstructionAt, surfaceAt } from '../game/district.mjs';
import { officerPhase, roundaboutLayout } from '../game/priority-driving.mjs';
import { episodeActor, episodeSignal, makeEpisode, project, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

function exercise(scenarioId) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: scenarioId, scenarioId, origin, seed: 1 });
  const step = (along, { side = 1.8, yaw = 0, speed = 4.8, dt = 0.1 } = {}) => (
    tickEpisode(episode, { ...project(origin, side, along), yaw: origin.yaw + yaw, speed }, dt)
  );
  step(-25, { side: episode.scenario.startSide ?? 1.8, speed: 0 });
  return { origin, episode, step };
}

test('на круге оцениваются уступание при въезде, направление и съезд', () => {
  const good = exercise('roundabout-drive');
  const layout = { type: 'roundabout', origin: good.origin };
  assert.equal(obstructionAt(good.origin, 0, layout), 'roundabout-island');
  assert.equal(surfaceAt(project(good.origin, 0, -roundaboutLayout.lane), layout).type, 'road');
  good.step(-23, { side: 4.9, speed: 0, dt: 5.5 });
  good.step(-17, { side: 4.9 });
  assert.equal(good.step(-8, { side: 13, yaw: -Math.PI / 3 }), null);
  assert.equal(good.step(-5, { side: 22, yaw: -Math.PI / 2 }).outcome, 'passed');
  const bad = exercise('roundabout-drive');
  bad.step(-17, { side: 4.9, dt: 1.5 });
  bad.step(-8, { side: 13, yaw: -Math.PI / 3 });
  assert.deepEqual(bad.step(-5, { side: 22, yaw: -Math.PI / 2 }).violations, ['traffic']);
  const wrongDirection = exercise('roundabout-drive');
  wrongDirection.step(-23, { side: 4.9, speed: 0, dt: 5.5 });
  wrongDirection.step(-17, { side: 4.9 });
  wrongDirection.step(-13, { side: -5, yaw: 0.72 });
  assert.deepEqual(wrongDirection.step(-13, { side: -6, yaw: 0.72, dt: 111 }).violations, ['direction']);
});

test('регулировщик изменяет разрешение отдельно от зелёного светофора', () => {
  const bad = exercise('traffic-officer');
  assert.equal(episodeSignal(bad.episode), 'green');
  assert.equal(officerPhase(bad.episode.seconds), 'front');
  bad.step(-8);
  assert.equal(bad.step(12).outcome, 'failed');
  const good = exercise('traffic-officer');
  good.step(-11, { speed: 0, dt: 8.2 });
  assert.equal(officerPhase(good.episode.seconds), 'raised');
  good.step(-11, { speed: 0, dt: 1.2 });
  assert.equal(officerPhase(good.episode.seconds), 'side');
  good.step(-8);
  assert.equal(good.step(12).outcome, 'passed');
});

test('при разрешении обоим водитель должен уступить трамваю', () => {
  const bad = exercise('tram-priority-drive');
  assert.equal(episodeActor(bad.episode).kind, 'tram');
  assert.equal(episodeSignal(bad.episode), 'green');
  bad.step(-7, { dt: 4.1 });
  assert.equal(bad.step(12.5).outcome, 'failed');
  const good = exercise('tram-priority-drive');
  good.step(-11, { speed: 0, dt: 8 });
  good.step(-7);
  assert.equal(good.step(12.5).outcome, 'passed');
});

test('автобус включает левый указатель и остаётся у остановки, если игрок не дал интервал', () => {
  const bad = exercise('bus-departure-drive');
  bad.step(-5, { side: 1.8, dt: 3.2 });
  assert.equal(episodeActor(bad.episode).indicator, 'left');
  assert.equal(episodeActor(bad.episode).speed, 0);
  assert.equal(bad.step(23).outcome, 'failed');
  const good = exercise('bus-departure-drive');
  good.step(-13.5, { speed: 0, dt: 2.25 });
  assert.ok(episodeActor(good.episode).speed > 0);
  good.step(-11, { dt: 3.4 });
  assert.equal(episodeActor(good.episode).indicator, null);
  assert.equal(good.step(14).outcome, 'passed');
});

test('при повороте главной дороги учитывается приоритет машины справа', () => {
  const bad = exercise('main-road-bend-drive');
  bad.step(-6.6, { dt: 3.7 });
  assert.equal(bad.step(12).outcome, 'failed');
  const good = exercise('main-road-bend-drive');
  good.step(-11, { speed: 0, dt: 7.4 });
  good.step(-6.6);
  assert.equal(good.step(12).outcome, 'passed');
});

test('новый зелёный отдельно проверяет, закончил ли другой водитель проезд', () => {
  const red = exercise('finishing-green');
  red.step(-8, { dt: 4.3 });
  assert.deepEqual(red.step(12).violations, ['signal']);
  const early = exercise('finishing-green');
  early.step(-8, { dt: 5.55 });
  assert.equal(episodeSignal(early.episode), 'green');
  assert.deepEqual(early.step(12).violations, ['traffic']);
  const good = exercise('finishing-green');
  good.step(-11, { speed: 0, dt: 9 });
  good.step(-8);
  assert.equal(good.step(12).outcome, 'passed');
});

test('через первый зелёный можно проехать, но у второй линии действует второй светофор', () => {
  const bad = exercise('second-light');
  assert.equal(episodeSignal(bad.episode), 'green');
  bad.step(6.8, { dt: 4.3 });
  assert.equal(bad.step(17).outcome, 'failed');
  const good = exercise('second-light');
  good.step(4.1, { speed: 0, dt: 14 });
  good.step(6.8);
  assert.equal(good.step(17).outcome, 'passed');
});

test('встречный автомобиль имеет преимущество перед левым поворотом без светофора', () => {
  const bad = exercise('uncontrolled-left');
  bad.step(1, { side: 0.4, yaw: Math.PI / 4, dt: 3.3 });
  assert.equal(bad.step(1, { side: -11, yaw: Math.PI / 2 }).outcome, 'failed');
  const good = exercise('uncontrolled-left');
  good.step(-6.8, { speed: 0, dt: 9 });
  good.step(1, { side: 0.4, yaw: Math.PI / 4 });
  assert.equal(good.step(1, { side: -11, yaw: Math.PI / 2 }).outcome, 'passed');
});

test('пешеход при правом повороте проверяется на выходе по новой дороге', () => {
  const bad = exercise('turning-pedestrian');
  bad.step(-4.4, { side: 8.4, yaw: -Math.PI / 2, dt: 7.7 });
  assert.equal(bad.step(-4.4, { side: 13.1, yaw: -Math.PI / 2 }).outcome, 'failed');
  const good = exercise('turning-pedestrian');
  good.step(-8, { side: 5, speed: 0, dt: 11 });
  good.step(-4.4, { side: 8.4, yaw: -Math.PI / 2 });
  assert.equal(good.step(-4.4, { side: 13.1, yaw: -Math.PI / 2 }).outcome, 'passed');
});
