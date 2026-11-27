import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDrivingCoach } from '../game/driving-coach.mjs';
import { episodeSignal, makeEpisode, project, startCar, tickEpisode, trainingOrigin } from '../game/simulation.mjs';

function scenario(scenarioId) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: 'safety', scenarioId, origin, seed: 0 });
  return { episode, step(along, speed, dt = 0.025, bump = null) {
    return tickEpisode(episode, { ...project(origin, 1.8, along), yaw: origin.yaw, speed, bump }, dt);
  } };
}

test('при жёлтом оценивается возможность обычной остановки в момент смены сигнала', () => {
  const slow = scenario('yellow-signal');
  slow.step(-21, 8);
  slow.step(-20.4, 8);
  assert.equal(episodeSignal(slow.episode), 'yellow');
  assert.equal(slow.episode.canContinueOnYellow, false);
  slow.step(-10, 8, 1.3);
  assert.deepEqual(slow.step(12, 8).violations, ['yellow']);

  const fast = scenario('yellow-signal');
  fast.step(-20.4, 13);
  assert.equal(fast.episode.canContinueOnYellow, true);
  fast.step(-10, 12, 0.9);
  assert.equal(fast.step(12, 11).outcome, 'passed');

  const waiting = scenario('yellow-signal');
  waiting.step(-20.4, 8);
  waiting.step(-11, 0, 3.2);
  assert.equal(episodeSignal(waiting.episode), 'red');
  waiting.step(-11, 0, 4.6);
  assert.equal(episodeSignal(waiting.episode), 'green');
  waiting.step(-10, 3);
  assert.equal(waiting.step(12, 5).outcome, 'passed');
});

test('препятствие отличает остановку с запасом от контакта', () => {
  const safe = scenario('emergency-stop');
  safe.step(-42, 9);
  assert.equal(safe.step(-32, 0, 0.5).outcome, 'passed');
  const collision = scenario('emergency-stop');
  collision.step(-23, 9);
  assert.equal(collision.step(-0.4, 2, 0.05, 'traffic').outcome, 'failed');
});

test('на дистанцию влияет устойчивое сближение, а безопасное сопровождение засчитывается', () => {
  const safe = scenario('following-gap');
  let result;
  for (let frame = 0; frame < 81 && !result; frame++) result = safe.step(-25 + frame * 0.565, 5.65, 0.1);
  assert.equal(result?.outcome, 'passed');
  const close = scenario('following-gap');
  close.step(-25, 7);
  close.step(-12, 7, 0.85);
  assert.equal(close.step(20, 7).outcome, 'failed');
});

test('предупреждение о поворотнике срабатывает до разметки и учитывает направление движения', () => {
  const car = Object.assign(startCar(), { x: -1.8, z: -52, yaw: 0, speed: 8 });
  const coach = createDrivingCoach();
  assert.equal(coach(car, [], 0.1), null);
  car.x = -2.57;
  assert.equal(coach(car, [], 0.15).code, 'right');
  assert.ok(Math.abs(car.x) < 3.54);
  const returning = createDrivingCoach();
  car.x = 5.05;
  car.yaw = Math.PI;
  car.indicator = 'left';
  returning(car, [], 0.1);
  returning(car, [], 0.25);
  car.x = 4.4;
  assert.equal(returning(car, [], 0.1), null);
  car.hazards = true;
  car.x = 4;
  assert.equal(returning(car, [], 0.1).code, 'left');
});

test('тренер различает приближение к сплошной и слишком близкую езду за машиной', () => {
  const car = Object.assign(startCar(), { x: -1.8, z: -53, yaw: 0, speed: 11 });
  const center = createDrivingCoach();
  center(car, [], 0.1);
  car.x = -0.8;
  assert.equal(center(car, [], 0.1).code, 'solid');
  car.x = -1.8;
  const coach = createDrivingCoach();
  const leader = { x: car.x, z: car.z + 9, yaw: 0, speed: 6 };
  assert.equal(coach(car, [leader], 0.4), null);
  assert.equal(coach(car, [leader], 0.45).code, 'distance');
});
