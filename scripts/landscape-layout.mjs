import { alongPath, blocks, districtBounds, landmarks, makePath, nearestOnPath, parks, plotIsClear, riverBanks,
  riverDistance, roadDistance, sidewalkWidth, streets } from '../game/district.mjs';
import { parcelIndex } from '../game/parcels.mjs';
import { project } from '../game/simulation.mjs';

import { roadSites, siteClearance } from '../game/road-sites.mjs';
import { busLanes } from '../game/bus-lanes.mjs';

const houses = ['HouseA', 'HouseC', 'HouseF', 'HouseH', 'HouseN'];
const trees = ['BirchNarrow', 'BirchBroad', 'MapleRound', 'MapleBranching'];
const flowers = ['FlowersRed', 'FlowersYellow', 'FlowersPurple'];
const choose = (list, random) => list[Math.floor(random() * list.length)];

function streetFacing(block) {
  let nearest;
  for (const street of streets) {
    const { along, distance2 } = nearestOnPath(street, block);
    const edge = Math.sqrt(distance2) - street.half;
    if (!nearest || edge < nearest.edge) nearest = { point: alongPath(street, along), edge };
  }
  const front = Math.atan2(nearest.point.x - block.x, nearest.point.z - block.z);
  const quarter = Math.round((front - block.yaw) / (Math.PI / 2));
  const yaw = block.yaw + quarter * Math.PI / 2;
  if (quarter % 2 === 0) return { yaw };
  return { yaw, width: block.depth, depth: block.width };
}

export function cityDressing(random) {
  const reserved = parcelIndex();
  for (const plot of [...blocks, ...landmarks, ...parks]) reserved.add(plot, 0.75);
  const installations = parcelIndex();
  const busSigns = busLanes.map(({ origin, street, start }) => ({ ...project(origin, street.half + 0.82, start),
    yaw: origin.yaw, width: 1.4, depth: 1.5 }));
  for (const plot of [...roadSites.flatMap(siteClearance), ...busSigns]) {
    reserved.add(plot, 1);
    installations.add(plot, 1);
  }
  const props = [];
  const lamps = [];
  const importedBuildings = new Set();
  for (const [index, block] of blocks.entries()) {
    let model = block.model;
    if (block.type === 'house') model = choose(houses, random);
    else if (block.type === 'brick' && (Math.hypot(block.x, block.z) < 280 || index % 4 === 0)) {
      model = block.height >= 14 ? 'BrickRow' : 'BrickCorner';
    } else if (block.type === 'market' && index % 3 === 0) model = 'BrickCorner';
    else if (block.type === 'tower' && Math.hypot(block.x, block.z) < 280) model = 'BrickBlock';
    if (!model) continue;
    importedBuildings.add(block);
    props.push({ ...block, ...(block.model || block.type === 'house' ? {} : streetFacing(block)), model });
  }
  const lampPlots = parcelIndex();
  for (const street of streets) {
    const interval = street.id.startsWith('mkad-') ? 75 : street.half >= 7 ? 39 : 44;
    for (let at = 16; at < street.length - 14; at += interval) {
      const p = alongPath(street, at);
      const side = Math.round(at) % 2 ? -1 : 1;
      const base = project(p, side * (street.half + 1.95), 0);
      const pole = { ...base, width: 1.3, depth: 1.3, yaw: p.yaw };
      const edge = roadDistance(base);
      if (edge < 1.2 || edge > 2.8 || riverDistance(base) < 3 || reserved.intersects(pole, 0.8) || lampPlots.intersects(pole, 3)) continue;
      lampPlots.add(pole);
      reserved.add(pole, 1);
      lamps.push({ base, head: project(p, side * (street.half + 0.34), 0), height: street.half >= 6 ? 6.6 : 4.35 });
    }
  }

  function plant(plot, collection, protect, marginal = 3) {
    if (!plotIsClear(plot, marginal) || protect.intersects(plot, 0.48)) return;
    protect.add(plot, 0.25);
    collection.push(plot);
  }

  function treeAt(position, chanceOfPine = 0.22) {
    const model = random() < chanceOfPine ? 'Pine' : choose(trees, random);
    const narrow = model === 'BirchNarrow' || model === 'Pine';
    const width = narrow ? 2.8 + random() * 1.2 : 4 + random() * 2.8;
    return { ...position, model, yaw: random() * Math.PI * 2, width, depth: width,
      height: narrow ? 6.4 + random() * 2.9 : 5 + random() * 3.2 };
  }

  function lowPlant(position, flowerChance) {
    const isFlower = random() < flowerChance;
    const width = (isFlower ? 0.34 : 0.76) + random() * 0.28;
    return { ...position, model: isFlower ? choose(flowers, random) : 'Grass',
      yaw: random() * Math.PI * 2, width, depth: width, height: isFlower ? 0.43 : 0.32 };
  }

  for (const street of streets) {
    const step = street.id.startsWith('mkad-') ? 103 : 36;
    for (let at = 14; at < street.length - 15; at += step + random() * 9) {
      const p = alongPath(street, at);
      const side = random() < 0.5 ? -1 : 1;
      const position = project(p, side * (street.half + 8.3 + random() * 2), 0);
      if (random() < 0.7) plant(treeAt(position), props, reserved);
      for (let i = 0; i < 3; i++) {
        const p = { x: position.x + (random() - 0.5) * 7, z: position.z + (random() - 0.5) * 7 };
        plant(lowPlant(p, 0.31), props, reserved);
      }
    }
  }
  for (const [index, points] of riverBanks.entries()) {
    const bank = makePath(points);
    const inland = index ? -1 : 1;
    for (let at = 11; at < bank.length - 10; at += 18 + random() * 9) {
      const p = alongPath(bank, at);
      const position = project(p, inland * (9 + random() * 2.5), 0);
      plant(treeAt(position, 0.1), props, reserved);
      for (let i = 0; i < 5; i++) {
        const edge = project(p, inland * (6.5 + random() * 2.4), (i - 2) * 1.1);
        plant(lowPlant(edge, 0.64), props, reserved);
      }
    }
  }
  const { minX, maxX, minZ, maxZ } = districtBounds;
  for (let i = 0; i < 1100; i++) {
    const position = { x: minX + (maxX - minX) * random(), z: minZ + (maxZ - minZ) * random() };
    const edge = roadDistance(position);
    if (edge > sidewalkWidth + 5 && edge < 34) plant(treeAt(position, 0.33), props, reserved);
  }

  for (const plot of [...parks, ...landmarks.filter(({ id }) => ['gorky', 'sokolniki', 'vdnh'].includes(id))]) {
    const use = parcelIndex();
    for (let i = 0; i < Math.ceil(plot.width * plot.depth / 12); i++) {
      const side = (random() - 0.5) * (plot.width - 9);
      const along = (random() - 0.5) * (plot.depth - 9);
      if (Math.abs(side) < 4.8 || Math.abs(along) < 4.8 || Math.hypot(side, along) < 10.5) continue;
      if (plot.id === 'vdnh' && ((along < -6 && Math.abs(side) < 10) || Math.hypot(side, along - 7.5) < 8)) continue;
      const point = project(plot, side, along);
      const object = i % 6 === 0 ? treeAt(point, 0.17) : lowPlant(point, 0.58);
      if (!installations.intersects(object)) plant(object, props, use, 3.1);
    }
  }
  return { props, lamps, importedBuildings };
}
