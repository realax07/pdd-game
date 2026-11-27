import { mkdir, writeFile } from 'node:fs/promises';
import { createCanvas, CanvasElement } from '@napi-rs/canvas';
import { Blob } from 'node:buffer';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildCity, makeActorTemplates, makeObstacle, makeScenery, makeVehicle } from './city-assets.mjs';
import { drivingScenarios, variantOf } from '../game/catalog.mjs';
import { createTraffic } from '../game/traffic.mjs';
import { sceneryTemplate, vehicleTemplate } from '../game/scene-layout.mjs';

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
buildCity(city);
await bake('city', city);

const models = new THREE.Scene();
const player = makeVehicle(0x269487, 'sedan', true);
player.name = 'Player';
models.add(player, ...makeActorTemplates(), makeObstacle());
const samples = [...createTraffic(), { model: 'crossover', color: 0xb67955 }, { model: 'bus', color: 0xb67955 },
  { model: 'tram', color: 0xb85448 }, { model: 'hatch', color: 0xb85448 }];
for (const [name, [{ color, model }]] of Map.groupBy(samples, ({ color, model }) => vehicleTemplate(model, color))) {
  const vehicle = makeVehicle(color, model);
  vehicle.name = name;
  models.add(vehicle);
}
await bake('models', models);

const scenery = new THREE.Scene();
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
