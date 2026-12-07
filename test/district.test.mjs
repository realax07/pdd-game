import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongPath, bankSegments, blocks, bridgeDecks, insideMkad, junctions, landmarks, obstructionAt, parks, perimeter, plotIsClear,
  riverDistance, roadDistance, roundaboutOrigin, sidewalkWidth, streets, surfaceAt, trafficRoutes, withinDistrict } from '../game/district.mjs';
import { metropolitanLabels, metropolitanStreets } from '../game/greater-moscow.mjs';
import { neighborhoodStreets } from '../game/neighborhood-layout.mjs';
import { markingStrip, roadMarkings } from '../game/road-markings.mjs';
import { advanceCar, episodeVehicle, makeEpisode, measure, project, signalLights, startCar, tickEpisode, toggleLights, trainingOrigin } from '../game/simulation.mjs';
import { advanceTraffic, createTraffic, mergeIntoTraffic, scriptedTraffic, trafficPose } from '../game/traffic.mjs';
import { footprint, footprintsOverlap } from '../game/vehicle-collision.mjs';
import { buildRoadPolygons, buildSidewalkPaths } from '../server/road-geometry.mjs';
import { parcelIndex } from '../game/parcels.mjs';
import { cityDressing } from '../scripts/landscape-layout.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function containsRing(ring, { x, z }) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1];
    const [bx, bz] = ring[i];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

const contains = (region, p) => region.some(([outline, ...holes]) => containsRing(outline, p) && !holes.some((hole) => containsRing(hole, p)));

test('единый асфальт и тротуары примыкают на всех четырёх подходах к постоянному кругу', () => {
  const { asphalt, sidewalks, island } = buildRoadPolygons();
  assert.equal(asphalt.length, 1);
  assert.equal(contains(asphalt, roundaboutOrigin), false);
  assert.equal(contains([island], roundaboutOrigin), true);
  assert.equal(obstructionAt(roundaboutOrigin), 'roundabout-island');
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const approach = { ...roundaboutOrigin, yaw };
    for (let along = -28; along <= -9; along += 0.2) {
      const lane = project(approach, 1.83, along);
      assert.equal(contains(asphalt, lane), true);
      assert.equal(contains(sidewalks, lane), false);
    }
    const side = yaw === 0 || yaw === -Math.PI / 2 ? 8.6 : 7.6;
    const walk = project(approach, side, -27);
    assert.equal(contains(sidewalks, walk), true);
    assert.equal(contains(asphalt, walk), false);
    assert.equal(surfaceAt(walk).type, 'sidewalk');
  }
});

test('замкнутые маршруты пешеходов проходят по вымощенным тротуарам в центре и на окраинах', () => {
  const { sidewalks } = buildRoadPolygons();
  const paths = buildSidewalkPaths();
  assert.ok(paths.length > 50);
  for (const ring of paths) {
    assert.deepEqual(ring[0], ring.at(-1));
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1];
      const [bx, bz] = ring[i];
      const samples = Math.ceil(Math.hypot(bx - ax, bz - az) / 5);
      for (let j = 0; j < samples; j++) {
        const p = { x: ax + (bx - ax) * j / samples, z: az + (bz - az) * j / samples };
        assert.ok(contains(sidewalks, p), `${p.x}, ${p.z}`);
        const edge = roadDistance(p);
        assert.ok(edge > 0.3 && edge < sidewalkWidth - 0.3, `${p.x}, ${p.z}`);
        assert.equal(obstructionAt(p, 0.28), null);
      }
    }
  }
});

test('встречные направления отделены сплошными, попутные полосы сохраняют штрихи', () => {
  for (const street of streets.filter(({ center }) => center)) {
    const lines = roadMarkings.filter((mark) => mark.street === street);
    const center = lines.filter(({ type }) => type === 'center');
    const offsets = Map.groupBy(center, ({ offset }) => offset);
    assert.deepEqual([...offsets.keys()], street.center === 'double' ? [-0.16, 0.16] : [0]);
    if (street.center === 'double') {
      const extents = (offset) => offsets.get(offset).map(({ from, to }) => [from, to]);
      assert.deepEqual(extents(-0.16), extents(0.16));
    }
    for (const line of center) {
      assert.ok(line.from > street.half && line.to < street.length - street.half);
      assert.ok(markingStrip(line).flat().every((point) => roadDistance(point) < 0));
    }
    if (street.half >= 7) assert.ok(lines.some(({ type }) => type === 'lane'));
  }
});

test('улицы разной ширины соединены с поворотами, а контур набережной совпадает с препятствием', () => {
  assert.ok(new Set(streets.map(({ half }) => half)).size > 4);
  assert.ok(streets.some((street) => street.spans[0].yaw !== street.spans.at(-1).yaw));
  const [a, b] = perimeter.slice(7, 9);
  const rail = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  assert.equal(obstructionAt(rail), 'perimeter');
  assert.equal(obstructionAt({ x: rail.x - 5, z: rail.z }), null);
});

test('МКАД, проспекты и старые кварталы соединены, все мосты проезжаются по своим полосам', () => {
  const connected = new Set(['market']);
  for (const node of connected) {
    for (const { at, street, direction } of junctions.find(({ id }) => id === node).arms) {
      const current = street.connections.findIndex((connection) => connection.at === at);
      connected.add(street.connections[current + direction].node);
    }
  }
  assert.ok(junctions.every(({ id }) => connected.has(id)));
  assert.ok(streets.reduce((total, street) => total + street.length, 0) > 100_000);
  const bridges = bridgeDecks();
  assert.equal(bridges.length, 16);
  const { asphalt } = buildRoadPolygons();
  for (const { street: bridge, points } of bridges) {
    let overWater = 0;
    for (const center of points) {
      if (riverDistance(center) > -2) continue;
      overWater++;
      for (const side of [-5.25, -1.83, 1.83, 5.25]) {
        const lane = project(center, side, 0);
        assert.equal(surfaceAt(lane).type, 'road', bridge.id);
        assert.equal(obstructionAt(lane, 0.9), null, bridge.id);
        assert.equal(contains(asphalt, lane), true, bridge.id);
      }
    }
    assert.ok(overWater > 6, bridge.id);
  }
  assert.equal(surfaceAt({ x: 198, z: 1 }).type, 'water');
  assert.equal(obstructionAt({ x: 198, z: 1 }), 'riverbank');
});

test('местные улицы разветвляют сеть внутри МКАД, застройка заполняет пространство между проспектами', () => {
  const localIds = new Set(neighborhoodStreets.map(([id]) => id));
  assert.ok(localIds.size >= 140);
  const fourWay = junctions.filter(({ id, arms }) => id.startsWith('local-') && arms.length === 4);
  assert.ok(fourWay.length >= 12);
  for (const { arms } of fourWay) {
    assert.equal(new Set(arms.map(({ street }) => street.id)).size, 3);
  }
  assert.ok(roadMarkings.some(({ street, type }) => localIds.has(street.id) && type === 'center-dashed'));
  const { asphalt } = buildRoadPolygons();
  for (const street of streets.filter(({ id }) => localIds.has(id))) {
    for (let at = 5; at < street.length - 4; at += 16) {
      const center = alongPath(street, at);
      for (const side of [-1.8, 1.8]) {
        const lane = project(center, side, 0);
        assert.ok(insideMkad(lane), street.id);
        assert.ok(contains(asphalt, lane), street.id);
        assert.equal(obstructionAt(lane, 1), null, street.id);
      }
    }
  }
  const blocksByArea = parcelIndex(85);
  for (const block of blocks) blocksByArea.add(block);
  let land = 0;
  let built = 0;
  for (let x = -1730; x < 1760; x += 44) {
    for (let z = -1560; z < 1610; z += 44) {
      if (!insideMkad({ x, z }) || riverDistance({ x, z }) < 3) continue;
      land++;
      if (blocksByArea.intersects({ x, z, width: 76, depth: 76 })) built++;
    }
  }
  assert.ok(built / land > 0.98);
});

test('новые районы за МКАД связаны с городской сетью и застроены многоэтажными кварталами', () => {
  const { asphalt } = buildRoadPolygons();
  for (const [id] of metropolitanStreets) {
    const street = streets.find((candidate) => candidate.id === id);
    for (let at = 5; at < street.length - 4; at += 16) {
      const center = alongPath(street, at);
      for (const side of [-1.8, 1.8]) {
        const lane = project(center, side, 0);
        assert.ok(withinDistrict(lane), id);
        assert.ok(contains(asphalt, lane), id);
        assert.equal(obstructionAt(lane, 1), null, id);
      }
    }
  }
  assert.ok(blocks.filter(({ height }) => height >= 15).length > 5000);
  for (const label of metropolitanLabels) {
    assert.ok(blocks.filter((block) => distance(block, label) < 400 && block.height >= 25).length > 60, label.title);
    assert.ok(trafficRoutes.some(({ stations }) => [...stations].some((id) => id.startsWith('mkad'))
      && [...stations].some((id) => id.startsWith(`${label.id}-`))), label.title);
  }
});

test('набережные обрываются у мостов, дома, парки и посадки занимают свободные участки', () => {
  assert.equal(landmarks.length, 9);
  const urbanSites = parcelIndex();
  for (const plot of [...landmarks, ...parks, ...blocks]) {
    assert.ok(plotIsClear(plot, 2.6));
    assert.equal(urbanSites.intersects(plot), false);
    urbanSites.add(plot);
  }
  for (const [a, b] of bankSegments()) {
    for (const p of [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, b]) {
      assert.ok(Math.abs(riverDistance(p)) < 0.01);
      assert.ok(roadDistance(p) > sidewalkWidth + 1);
    }
  }
  let seed = 2483;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const { props, lamps, importedBuildings } = cityDressing(random);
  assert.ok(importedBuildings.size >= 450);
  assert.ok(lamps.length >= 600);
  assert.ok(props.some(({ model }) => model.startsWith('Flowers')));
  for (const name of ['BrickCorner', 'BrickRow', 'BrickBlock', 'BirchNarrow', 'BirchBroad', 'MapleRound', 'MapleBranching']) {
    assert.ok(props.some(({ model }) => model === name), `На карте отсутствует ${name}`);
  }
  const buildings = parcelIndex();
  for (const block of blocks) buildings.add(block);
  for (const { base } of lamps) assert.equal(buildings.intersects({ ...base, width: 1.3, depth: 1.3 }), false);
  const plants = parcelIndex();
  for (const plot of props.filter(({ type }) => !type)) {
    assert.ok(plotIsClear(plot, 2.9));
    assert.equal(buildings.intersects(plot), false);
    assert.equal(plants.intersects(plot), false);
    plants.add(plot);
  }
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

test('игрок тормозит перед поперечным автобусом даже при длинном кадре', () => {
  const origin = { x: 0, z: 40, yaw: 0 };
  const car = Object.assign(startCar(origin, 0), { speed: 24 });
  const bus = { x: 0, z: 46, yaw: Math.PI / 2, length: 11.8, width: 2.51 };
  advanceCar(car, { gas: true }, 0.45, [bus]);
  assert.equal(car.bump, 'traffic');
  assert.equal(car.z, origin.z);
});

test('по краю проезжей части каждое колесо получает сцепление своего покрытия', () => {
  const origin = { x: 0, z: 43, yaw: 0 };
  const car = startCar(origin, 0, 6.7);
  advanceCar(car, {}, 0.02, [], (state) => {
    assert.deepEqual(state.wheelGrips, [0.67, 1, 0.67, 1]);
    return { speed: 0, steer: 0, turn: 0, slip: 0 };
  });
  assert.ok(car.roll < 0);
});

test('S тормозит до полной остановки, задний ход начинается при следующем нажатии', () => {
  const origin = { x: 0, z: 41, yaw: 0 };
  const car = Object.assign(startCar(origin, 0), { speed: 50 / 3.6 });
  for (let frame = 0; frame < 200; frame++) advanceCar(car, { reverse: true }, 0.02);
  assert.equal(car.speed, 0);
  assert.ok(car.z - origin.z > 13 && car.z - origin.z < 15.5);
  advanceCar(car, {}, 0.02);
  advanceCar(car, { reverse: true }, 0.02);
  assert.ok(car.speed < 0);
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

test('трафик проходит регулируемые перекрёстки без пересечения кузовов и блокировок длиннее полного цикла', () => {
  const actors = createTraffic();
  const stalledFrames = new Map(actors.map(({ id }) => [id, 0]));
  for (let frame = 0; frame < 6000; frame++) {
    advanceTraffic(actors, [], 0.04, frame * 0.04);
    const bodies = actors.map((actor) => footprint(actor));
    for (let i = 0; i < actors.length; i++) {
      const { id, speed } = actors[i];
      const stopped = speed < 0.05 ? stalledFrames.get(id) + 1 : 0;
      assert.ok(stopped < 1825, `${id} застрял на перекрёстке`);
      stalledFrames.set(id, stopped);
      for (let j = i + 1; j < bodies.length; j++) {
        assert.equal(footprintsOverlap(bodies[i], bodies[j]), false, `Шаг ${frame}: ${id} и ${actors[j].id}`);
      }
    }
  }
});

test('участник задания тормозит перед занятым местом и возобновляет движение', () => {
  const origin = trainingOrigin('priority');
  const episode = makeEpisode({ id: 'car', scenarioId: 'priority', origin, seed: 0 });
  const player = startCar(origin, 21);
  const obstacle = { ...project(origin, 17, -1.8), yaw: origin.yaw + Math.PI / 2 };
  for (let frame = 0; frame < 60; frame++) {
    tickEpisode(episode, player, 0.04, [obstacle]);
    assert.equal(footprintsOverlap(footprint(episodeVehicle(episode)), footprint(obstacle)), false);
  }
  assert.equal(episode.actorBraking, true);
  const stoppedAt = episodeVehicle(episode).side;
  tickEpisode(episode, player, 0.04, []);
  assert.ok(episodeVehicle(episode).side < stoppedAt);
  assert.equal(episode.actorBraking, false);
});

test('постоянный круг проезжается обычным управлением с пропуском машины и первым съездом', () => {
  const scenarioId = 'roundabout-drive';
  const origin = trainingOrigin(scenarioId);
  const episode = makeEpisode({ id: 'circle', scenarioId, origin, seed: 0 });
  const car = startCar(origin, 33, 4.9);
  const checkpoints = [[4.9, -24], [4.9, -20], [6.4, -15.3], [10.2, -10.9], [15.1, -6], [21.5, -3.1], [27, -1.9]];
  const targets = checkpoints.map(([side, along]) => project(origin, side, along));
  let target = 0;
  let result;
  for (let frame = 0; frame < 2400 && !result; frame++) {
    if (target < targets.length - 1 && distance(car, targets[target]) < 1.1) target++;
    const heading = Math.atan2(targets[target].x - car.x, targets[target].z - car.z) - car.yaw;
    const steering = Math.atan2(Math.sin(heading), Math.cos(heading));
    const wait = target === 1 && episode.seconds < 4.7;
    const vehicles = [episodeVehicle(episode)];
    advanceCar(car, { gas: !wait, brake: wait, left: steering > 0.06, right: steering < -0.06, speedLimit: 4.2 }, 1 / 120, vehicles);
    assert.equal(car.bump, null);
    result = tickEpisode(episode, car, 1 / 120, vehicles);
  }
  assert.equal(result?.outcome, 'passed');
  assert.ok(measure(origin, car).side > 20);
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
