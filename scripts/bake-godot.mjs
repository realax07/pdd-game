import { mkdir, writeFile } from 'node:fs/promises';
import { createCanvas, CanvasElement } from '@napi-rs/canvas';
import { Blob } from 'node:buffer';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildCity, makeActorTemplates, makeObstacle, makeScenery, makeSiteTemplates, makeTransit, makeUrbanBuildings } from './city-assets.mjs';
import { drivingScenarios, variantOf } from '../game/catalog.mjs';
import { sceneryTemplate, vehicleTemplate } from '../game/scene-layout.mjs';
import { buildSidewalkPaths } from '../server/road-geometry.mjs';
import { sidewalkHeight } from '../game/district.mjs';
import { schoolBus } from '../game/crossing-driving.mjs';
import { roadSites } from '../game/road-sites.mjs';

// Three's build-time exporter expects these browser APIs for canvas-backed sign textures.
globalThis.document = { createElement() {
  const canvas = createCanvas(1, 1);
  Object.defineProperty(canvas, 'data', { value: undefined });
  return canvas;
} };
globalThis.HTMLCanvasElement = CanvasElement;
if (!CanvasElement.prototype.toBlob) {
  CanvasElement.prototype.toBlob = function toBlob(callback, mimeType) {
    callback(new Blob([this.toBuffer(mimeType)], { type: mimeType }));
  };
}
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
  }

  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;
      this.onloadend?.();
    });
  }
};

const destination = new URL('../godot/generated/', import.meta.url);
await mkdir(destination, { recursive: true });

async function bake(name, scene) {
  scene.traverse((node) => { node.userData = {}; });
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, maxTextureSize: 512 });
  await writeFile(new URL(`${name}.glb`, destination), Buffer.from(glb));
  console.log(`${name}.glb · ${Math.round(glb.byteLength / 1024)} КБ`);
}

const city = new THREE.Scene();
const props = buildCity(city);
await bake('city', city);
await bake('urban-buildings', makeUrbanBuildings());
const round = (value) => Math.round(value * 1000) / 1000;
await writeFile(new URL('landscape.json', destination), JSON.stringify(props.map(({ model, x, y = 0.041, z, yaw, width, height, depth }) =>
  [model, ...[x, y, z, yaw, width, height, depth].map(round)])));
await writeFile(new URL('sidewalks.json', destination), JSON.stringify({ height: sidewalkHeight, paths: buildSidewalkPaths() }));

const models = new THREE.Scene();
models.add(...makeActorTemplates(), makeObstacle());
const samples = [{ model: 'bus', color: 0xb67955 }, { model: 'tram', color: 0xb85448 }, schoolBus];
for (const { color, model } of samples) {
  const vehicle = makeTransit(model);
  vehicle.name = vehicleTemplate(model, color);
  models.add(vehicle);
}
await bake('models', models);

const scenery = new THREE.Scene();
const limits = new Set(roadSites.flatMap(({ limit }) => limit ? [limit] : []));
scenery.add(...makeSiteTemplates(limits));
for (const scenario of drivingScenarios) {
  const variants = new Map();
  for (let i = 0; i < 4; i++) {
    const variant = variantOf(scenario.id, i);
    variants.set(sceneryTemplate(scenario.id, variant), variant);
  }
  for (const [name, variant] of variants) {
    const group = makeScenery(scenario, variant);
    if (!group.children.length) continue;
    group.name = name;
    scenery.add(group);
  }
}
await bake('scenery', scenery);
