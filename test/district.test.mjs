import assert from 'node:assert/strict';
import { test } from 'node:test';
import { obstructionAt, perimeter, roadDistance, streets, surfaceAt, trafficRoutes } from '../game/district.mjs';
import { advanceCar, makeEpisode, signalLights, startCar, toggleLights, trainingOrigin } from '../game/simulation.mjs';
import { advanceTraffic, createTraffic, mergeIntoTraffic, scriptedTraffic, trafficPose } from '../game/traffic.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('улицы разной ширины соединены с поворотами, а контур набережной совпадает с препятствием', () => {
  assert.ok(new Set(streets.map(({ half }) => half)).size > 4);
  assert.ok(streets.some((street) => street.spans[0].yaw !== street.spans.at(-1).yaw));
  const [a, b] = perimeter.slice(7, 9);
  const rail = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  assert.equal(obstructionAt(rail), 'perimeter');
  assert.equal(obstructionAt({ x: rail.x - 5, z: rail.z }), null);
});

test('машина может переехать бордюр, меняет высоту и возвращается на дорогу', () => {
  const car = Object.assign(startCar(), { x: -5.8, z: 43, yaw: -Math.PI / 2, speed: 4 });
  assert.equal(surfaceAt(car).type, 'road');
  for (let frame = 0; frame < 25; frame++) advanceCar(car, { gas: true }, 0.02);
  assert.equal(car.surface, 'sidewalk');
  assert.equal(car.bump, null);
  assert.ok(car.y > 0.05);
  car.speed = 0;
  for (let frame = 0; frame < 91; frame++) advanceCar(car, { reverse: true }, 0.02);
  assert.equal(car.surface, 'road');
});

test('трафик ездит по замкнутым дорогам, тормозя перед машиной, без скачка на стыке', () => {
  for (const route of trafficRoutes) {
    for (const direction of [-1, 1]) {
      assert.ok(distance(trafficPose(route, route.length - 0.1, direction, 1.83), trafficPose(route, 0.1, direction, 1.83)) < 0.4);
      for (let s = 0; s < route.length; s += 4.0) {
        const pose = trafficPose(route, s, direction, 1.83);
        assert.ok(roadDistance(pose) < 0.15);
        assert.equal(obstructionAt(pose, 0.85), null);
      }
    }
  }
  const [actor] = createTraffic();
  const obstacle = trafficPose(actor.route, actor.distance + actor.direction * 9, actor.direction, actor.lane);
  advanceTraffic([actor], [{ ...obstacle, speed: 0 }], 0.05);
  assert.equal(actor.brake, true);
});

test('автомобиль из эпизода сливается с обычным трафиком с прежней позиции', () => {
  const episode = makeEpisode({ id: 'priority-car', scenarioId: 'priority', origin: trainingOrigin('priority'), seed: 0 });
  episode.seconds = 9.8;
  const staged = scriptedTraffic(episode);
  assert.equal(staged.readyToMerge, true);
  const merged = mergeIntoTraffic(staged);
  assert.equal(merged.id, staged.id);
  assert.equal(distance(merged, staged), 0);
  advanceTraffic([merged], [], 0.05);
  assert.ok(distance(merged, staged) < 1.0);
  assert.ok(merged.speed > 0);
});

test('аварийка включает обе стороны синхронно и сохраняет выбранный поворотник', () => {
  const car = startCar();
  toggleLights(car, 'left');
  assert.deepEqual(signalLights(car, 0), { left: true, right: false });
  toggleLights(car, 'hazards');
  assert.deepEqual(signalLights(car, 0), { left: true, right: true });
  assert.deepEqual(signalLights(car, 0.4), { left: false, right: false });
  toggleLights(car, 'hazards');
  assert.deepEqual(signalLights(car, 0), { left: true, right: false });
  toggleLights(car, 'right');
  assert.deepEqual(signalLights(car, 0), { left: false, right: true });
});
