import assert from 'node:assert/strict';
import test from 'node:test';
import { describeResult } from '../game/catalog.mjs';
import { controlledCrossingLine, queueBlocksCrossing, unbarredStop, zebraEdge } from '../game/crossing-driving.mjs';
import { episodeActor, episodeSignal, makeEpisode, project, tickEpisode, trainingOrigin } from '../game/simulation.mjs';
import { scriptedTraffic } from '../game/traffic.mjs';

function exercise(scenarioId, seed = 0) {
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: scenarioId, scenarioId, origin, seed });
  const move = (along, { dt = 0.05, speed = 3, side = 1.83, length = 4.4 } = {}) =>
    tickEpisode(episode, { ...project(origin, side, along), yaw: origin.yaw, speed, length }, dt);
  const wait = (along, dt) => move(along, { dt, speed: 0 });
  move(-25);
  return { episode, move, wait };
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
