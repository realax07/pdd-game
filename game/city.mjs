import * as THREE from './three/three.module.js';
import { alongPath, blocks, circleTrafficRoute, parks, perimeter, roadDistance, roadHeight, roundaboutOrigin, sidewalkHeight, streets, surfaceAt, waterfront } from './district.mjs';
import { episodeActor, episodeSignal, episodeVehicle, project, railState, signalLights } from './simulation.mjs';
import { advanceTraffic, createTraffic, mergeIntoTraffic, scriptedTraffic } from './traffic.mjs';
import { officerPhase, roundaboutLayout } from './priority-driving.mjs';
import { markingStrip, roadMarkings } from './road-markings.mjs';
import roadPolygons from './road-polygons.mjs';
import { footprint, footprintsOverlap } from './vehicle-collision.mjs';

const plane = new THREE.PlaneGeometry(1, 1);
const cube = new THREE.BoxGeometry(1, 1, 1);
const materials = new Map();
const signs = new Map();

function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.79 }));
  return materials.get(color);
}

function box(parent, width, height, length, x, y, z, surface, shadows = false) {
  const mesh = new THREE.Mesh(cube, typeof surface === 'number' ? material(surface) : surface);
  mesh.scale.set(width, height, length);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function flat(parent, width, length, x, z, y, surface) {
  const mesh = new THREE.Mesh(plane, typeof surface === 'number' ? material(surface) : surface);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.scale.set(width, length, 1);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function facade(palette, random, floors, base = false) {
  return new THREE.MeshStandardMaterial({
    roughness: 0.82,
    map: canvasTexture(256, 512, (ctx, width, height) => {
      ctx.fillStyle = palette[0];
      ctx.fillRect(0, 0, width, height);
      const story = (height - 18) / floors;
      const windowHeight = Math.min(102, story * 0.59);
      const ground = base ? height - story : height;
      for (let y = story * 0.16; y < ground - 10; y += story) {
        ctx.fillStyle = palette[1];
        ctx.fillRect(0, y + windowHeight + story * 0.08, width, Math.max(2, story * 0.035));
        for (let x = 13; x < width - 23; x += 43) {
          const window = ctx.createLinearGradient(x, y, x + 28, y + windowHeight);
          window.addColorStop(0, random() < 0.26 ? '#9dadaa' : '#526975');
          window.addColorStop(0.48, '#8ba5a9');
          window.addColorStop(0.52, '#597781');
          window.addColorStop(1, '#324550');
          ctx.fillStyle = '#283136';
          ctx.fillRect(x, y, 29, windowHeight);
          ctx.fillStyle = window;
          ctx.fillRect(x + 2, y + 2, 25, windowHeight - 4);
          ctx.fillStyle = '#a9b7b2';
          ctx.fillRect(x + 13, y + 2, 1, windowHeight - 4);
          ctx.fillStyle = '#decfbb';
          ctx.fillRect(x - 2, y + windowHeight - 1, 33, 2);
        }
      }
      if (base) {
        ctx.fillStyle = palette[1];
        ctx.fillRect(0, ground, width, story);
        for (let x = 10; x < width; x += 49) {
          ctx.fillStyle = '#35464d';
          ctx.fillRect(x, ground + story * 0.24, 33, story * 0.67);
          ctx.fillStyle = '#819c9e';
          ctx.fillRect(x + 2, ground + story * 0.26, 29, story * 0.41);
        }
      }
    }),
  });
}

function stadiumShape(sections) {
  const vertices = [];
  for (const { z, width, bottom, shoulder, crown } of sections) {
    const ring = [
      [-width * 0.78, bottom], [-width, bottom + 0.22], [-width, shoulder - 0.13], [-width * 0.86, shoulder],
      [-width * 0.58, crown], [width * 0.58, crown], [width * 0.86, shoulder], [width, shoulder - 0.13],
      [width, bottom + 0.22], [width * 0.78, bottom],
    ];
    for (const [x, y] of ring) vertices.push(x, y, z);
  }
  const indices = [];
  for (let row = 1; row < sections.length; row++) {
    for (let column = 0; column < 10; column++) {
      const a = (row - 1) * 10 + column;
      const b = (row - 1) * 10 + (column + 1) % 10;
      indices.push(a, b, b + 10, a, b + 10, a + 10);
    }
  }
  const last = (sections.length - 1) * 10;
  for (let i = 1; i < 9; i++) indices.push(0, i + 1, i, last, last + i, last + i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const body = stadiumShape([
  { z: -2.28, width: 0.79, bottom: 0.46, shoulder: 0.82, crown: 0.91 },
  { z: -2.16, width: 0.98, bottom: 0.32, shoulder: 0.93, crown: 0.99 },
  { z: -1.65, width: 1.01, bottom: 0.31, shoulder: 0.98, crown: 1.04 },
  { z: -0.4, width: 0.99, bottom: 0.31, shoulder: 1.01, crown: 1.04 },
  { z: 0.7, width: 0.97, bottom: 0.31, shoulder: 0.99, crown: 1.02 },
  { z: 1.82, width: 0.97, bottom: 0.31, shoulder: 0.82, crown: 0.91 },
  { z: 2.22, width: 0.88, bottom: 0.34, shoulder: 0.73, crown: 0.79 },
]);
const cabinGeometry = stadiumShape([
  { z: -1.47, width: 0.7, bottom: 0.93, shoulder: 1.05, crown: 1.07 },
  { z: -0.85, width: 0.75, bottom: 0.95, shoulder: 1.42, crown: 1.5 },
  { z: 0.32, width: 0.74, bottom: 0.95, shoulder: 1.44, crown: 1.5 },
  { z: 1.18, width: 0.77, bottom: 0.92, shoulder: 1.03, crown: 1.04 },
]);
const tallCabin = stadiumShape([
  { z: -1.99, width: 0.76, bottom: 1.0, shoulder: 1.08, crown: 1.17 },
  { z: -1.39, width: 0.80, bottom: 1.01, shoulder: 1.53, crown: 1.6 },
  { z: 0.37, width: 0.76, bottom: 0.99, shoulder: 1.50, crown: 1.57 },
  { z: 1.22, width: 0.78, bottom: 0.95, shoulder: 1.05, crown: 1.08 },
]);
const wheelArch = new THREE.TorusGeometry(0.366, 0.035, 6, 18, Math.PI).rotateY(Math.PI / 2);
const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 22).rotateZ(Math.PI / 2);
const rim = new THREE.CylinderGeometry(0.232, 0.232, 0.254, 18).rotateZ(Math.PI / 2);
const hub = new THREE.CylinderGeometry(0.09, 0.09, 0.28, 12).rotateZ(Math.PI / 2);
const glass = new THREE.MeshStandardMaterial({ color: 0x304550, roughness: 0.23, metalness: 0.29, side: THREE.DoubleSide });
const tire = material(0x222429);
const silver = new THREE.MeshStandardMaterial({ color: 0xbac2c6, metalness: 0.63, roughness: 0.31 });

function lamp(color, emissive = color, intensity = 0.55) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.32 });
}

function vehicle(color, model = 'sedan', detail = false) {
  if (model === 'bus' || model === 'tram') return transitVehicle(model);
  const car = new THREE.Group();
  const shellGroup = new THREE.Group();
  car.add(shellGroup);
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.28, roughness: 0.29, clearcoat: 0.83, side: THREE.DoubleSide });
  const shell = new THREE.Mesh(body, paint);
  shell.castShadow = true;
  const tall = model !== 'sedan';
  shellGroup.add(shell, new THREE.Mesh(tall ? tallCabin : cabinGeometry, glass));
  if (model === 'hatch') shellGroup.scale.set(0.92, 0.95, 0.86);
  if (model === 'wagon') shellGroup.scale.set(1, 0.97, 1.03);
  if (model === 'crossover') shellGroup.scale.set(1.04, 1.13, 0.97);
  box(shellGroup, 1.2, 0.055, tall ? 1.7 : 1.15, 0, tall ? 1.57 : 1.49, tall ? -0.51 : -0.24, paint);
  box(shellGroup, 1.43, 0.12, 0.042, 0, 0.55, 2.232, 0x262b2d);
  box(shellGroup, 1.03, 0.031, 0.038, 0, 0.625, 2.235, silver);
  box(shellGroup, 0.63, 0.15, 0.04, 0, 0.70, 2.232, 0x303639);
  box(shellGroup, 0.67, 0.022, 0.042, 0, 0.71, 2.252, silver);
  box(shellGroup, 1.52, 0.075, 0.09, 0, 0.43, -2.235, 0x283336);
  box(shellGroup, 0.55, 0.138, 0.054, 0, 0.62, -2.288, 0x121719);
  box(shellGroup, 0.42, 0.102, 0.032, 0, 0.64, -2.325, 0xe4e6dc);
  const plate = canvasTexture(192, 48, (ctx, w, h) => {
    ctx.fillStyle = '#f4f2dc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#182427';
    ctx.font = 'bold 35px sans-serif';
    ctx.fillText(detail ? 'А 026 МО' : 'М 415 ОР', 7, 37, 140);
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText('77', 149, 22);
    ctx.font = '11px sans-serif';
    ctx.fillText('RUS', 151, 40);
  });
  const registration = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map: plate, roughness: 0.7 }));
  registration.scale.set(0.43, 0.105, 1);
  registration.position.set(0, 0.64, -2.343);
  registration.rotation.y = Math.PI;
  shellGroup.add(registration);
  car.userData.wheels = [];
  car.userData.blinkers = { left: [], right: [] };
  car.userData.headlights = [];
  for (const side of [-1, 1]) {
    const sideName = side === 1 ? 'left' : 'right';
    box(shellGroup, 0.054, 0.085, 2.06, side * 0.985, 0.4, 0.06, model === 'crossover' ? 0x222529 : 0x404b4c);
    for (const z of [-1.46, 1.4]) {
      const wheelMesh = new THREE.Mesh(wheel, tire);
      const rimMesh = new THREE.Mesh(rim, material(0x41494c));
      const hubMesh = new THREE.Mesh(hub, material(0x454d53));
      const parts = new THREE.Group();
      parts.position.set(side * 0.922, 0.34, z);
      parts.add(wheelMesh, rimMesh, hubMesh);
      const arch = new THREE.Mesh(wheelArch, model === 'crossover' ? material(0x282d2d) : paint);
      arch.position.set(side * 1.018, 0.353, z);
      shellGroup.add(arch);
      if (detail) {
        for (let index = 0; index < 6; index++) {
          const angle = index * Math.PI / 3;
          const spoke = box(parts, 0.018, 0.159, 0.035, side * 0.137, Math.cos(angle) * 0.127, Math.sin(angle) * 0.127, silver);
          spoke.rotation.x = angle;
        }
      } else {
        const cap = new THREE.Mesh(hub, silver);
        cap.scale.set(1, 2.15, 2.15);
        parts.add(cap);
      }
      shellGroup.add(parts);
      car.userData.wheels.push({ parts, front: z > 0 });
    }
    const head = box(shellGroup, 0.50, 0.11, 0.09, side * 0.64, 0.768, 2.185, 0x36464c);
    head.rotation.y = side * 0.19;
    const light = box(shellGroup, 0.37, 0.045, 0.085, side * 0.62, 0.788, 2.219, lamp(0xcadce8, 0xecfaff, 0.37));
    light.rotation.y = side * 0.17;
    car.userData.headlights.push(light.material);
    box(shellGroup, 0.49, 0.135, 0.066, side * 0.61, 0.811, -2.245, 0x481d22);
    const rear = box(shellGroup, 0.36, 0.058, 0.067, side * 0.55, 0.825, -2.275, lamp(0xb81d21, 0xf21b20, 0.5));
    const amber = lamp(0x704122, 0xffb62e, 0.05);
    box(shellGroup, 0.158, 0.053, 0.074, side * 0.793, 0.815, -2.271, amber);
    box(shellGroup, 0.146, 0.063, 0.074, side * 0.825, 0.734, 2.197, amber).rotation.y = side * 0.28;
    box(shellGroup, 0.068, 0.047, 0.123, side * 1.056, 1.059, 0.773, amber);
    car.userData.blinkers[sideName].push(amber);
    car.userData[side === 1 ? 'brakeLeft' : 'brakeRight'] = rear;
    box(shellGroup, 0.247, 0.127, 0.238, side * 0.981, 1.071, 0.745, paint);
    box(shellGroup, 0.139, 0.083, 0.018, side * 1.014, 1.077, 0.618, silver);
    box(shellGroup, 0.045, tall ? 0.51 : 0.43, 0.078, side * 0.723, 1.245, -0.19, 0x233039).rotation.z = side * 0.11;
    box(shellGroup, 0.022, 0.036, 0.155, side * 0.997, 0.92, 0.02, 0x344348);
    box(shellGroup, 0.022, 0.036, 0.155, side * 0.996, 0.91, -0.82, 0x344348);
    if (model === 'crossover') box(shellGroup, 0.085, 0.055, 1.42, side * 0.535, 1.645, -0.51, silver);
  }
  return car;
}

function transitVehicle(type) {
  const bus = type === 'bus';
  const group = new THREE.Group();
  const length = bus ? 11.8 : 12.6;
  const width = bus ? 2.51 : 2.62;
  const accent = bus ? 0x22727f : 0x9d333d;
  const shell = bus ? 0xc4d3ca : 0xd0cdc0;
  const dark = 0x223940;
  const end = length / 2;
  group.userData.wheels = [];
  group.userData.headlights = [];
  group.userData.blinkers = { left: [], right: [] };
  box(group, width, 2.7, length - 0.21, 0, 1.77, 0, shell, true);
  box(group, width - 0.08, 0.28, length - 0.18, 0, 3.09, 0, shell, true);
  box(group, width - 0.02, 0.88, length, 0, 0.97, 0, accent);
  if (!bus) {
    box(group, 1.04, 0.22, 3.15, 0, 3.28, -0.34, 0x56666b, true);
    box(group, 0.08, 0.09, 1.88, 0, 4.35, -0.52, 0x4d5352);
    const collector = box(group, 0.08, 1.28, 0.08, 0, 3.83, -0.92, 0x4d5352);
    collector.rotation.x = -0.55;
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.015);
    for (let z = -end + 0.9; z < end - 0.35; z += 1.32) {
      box(group, 0.026, 0.87, 1.16, x, 2.31, z, dark);
      box(group, 0.028, 0.08, 1.13, x, 2.72, z, 0x7d979b);
    }
    for (const z of [-3.75, 3.45]) {
      const parts = new THREE.Group();
      parts.position.set(side * (width / 2 - 0.14), bus ? 0.51 : 0.38, z);
      const tireMesh = new THREE.Mesh(wheel, bus ? tire : material(0x41464a));
      tireMesh.scale.set(1.28, bus ? 1.45 : 1.06, bus ? 1.45 : 1.06);
      const hubMesh = new THREE.Mesh(rim, silver);
      hubMesh.scale.set(1.25, 1.38, 1.38);
      parts.add(tireMesh, hubMesh);
      group.add(parts);
      group.userData.wheels.push({ parts, front: false });
    }
    if (side < 0) {
      for (const z of [-2.58, 3.63]) {
        box(group, 0.044, 2.08, 1.13, x - 0.018, 1.52, z, 0x425257);
        for (const offset of [-0.26, 0.26]) box(group, 0.052, 1.31, 0.41, x - 0.025, 1.68, z + offset, dark);
      }
    }
    const rear = box(group, 0.22, 0.22, 0.08, side * 0.86, 1.1, -end - 0.013, lamp(0xb81d21, 0xf21b20, 0.55));
    group.userData[side === 1 ? 'brakeLeft' : 'brakeRight'] = rear;
    const flasher = lamp(0x9b7023, 0xffb62e, 0.05);
    box(group, 0.21, 0.09, 0.075, side * 0.86, 1.29, -end - 0.018, flasher);
    box(group, 0.16, 0.09, 0.07, side * 0.94, 1.16, end + 0.018, flasher);
    group.userData.blinkers[side === 1 ? 'left' : 'right'].push(flasher);
    const beam = box(group, 0.37, 0.13, 0.075, side * 0.81, 0.88, end + 0.027, lamp(0xd3e6ef, 0xf3fcf6, 0.8));
    group.userData.headlights.push(beam.material);
  }
  box(group, width * 0.92, 0.96, 0.055, 0, 2.26, end, dark);
  box(group, width * 0.77, 0.69, 0.054, 0, 2.28, -end, dark);
  box(group, width * 0.87, 0.18, 0.062, 0, 2.91, end + 0.004, 0x325355);
  const destination = canvasTexture(192, 32, (ctx, w, h) => {
    ctx.fillStyle = '#172a2b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe09e'; ctx.font = 'bold 22px sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.fillText(bus ? '24  РЫНОК' : '3  ВОКЗАЛ', w / 2, h / 2, w - 15);
  });
  const display = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: destination }));
  display.scale.set(1.62, 0.23, 1);
  display.position.set(0, 2.87, end + 0.048);
  group.add(display);
  return group;
}

function human() {
  const person = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.129, 12, 10), material(0xba815d));
  head.position.y = 1.58;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.32, 5, 10), material(0xec9c52));
  body.scale.set(0.9, 1, 0.57);
  body.position.y = 1.22;
  body.castShadow = true;
  const limbs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, 0.93, 0);
    box(leg, 0.122, 0.47, 0.128, 0, -0.235, 0, 0x394354);
    box(leg, 0.112, 0.4, 0.126, 0, -0.61, 0, 0x394354);
    box(leg, 0.135, 0.09, 0.235, 0, -0.833, 0.045, 0x232a35);
    limbs.push(leg);
    person.add(leg);
    box(person, 0.085, 0.43, 0.092, side * 0.198, 1.15, 0, 0xdb8249).rotation.z = side * 0.13;
  }
  person.add(body, head);
  person.userData.limbs = limbs;
  return person;
}

function officerModel() {
  const officer = new THREE.Group();
  const uniform = 0x344950;
  const skin = 0xb98663;
  const reflective = 0xd0e7a0;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 10), material(skin));
  head.position.set(0, 1.67, 0);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.164, 0.085, 13), material(uniform));
  hat.position.y = 1.79;
  officer.add(head, hat);
  box(officer, 0.218, 0.032, 0.119, 0, 1.75, 0.137, 0x232d35);
  box(officer, 0.35, 0.54, 0.21, 0, 1.27, 0, uniform, true);
  box(officer, 0.34, 0.081, 0.22, 0, 1.30, 0, reflective);
  box(officer, 0.25, 0.074, 0.234, 0, 1.033, 0, 0x25282b);
  const arms = [];
  for (const sign of [-1, 1]) {
    box(officer, 0.123, 0.88, 0.14, sign * 0.101, 0.535, 0, uniform);
    box(officer, 0.143, 0.098, 0.249, sign * 0.10, 0.082, 0.041, 0x23282d);
    const arm = new THREE.Group();
    arm.position.set(sign * 0.196, 1.466, 0);
    box(arm, 0.11, 0.49, 0.115, 0, -0.228, 0, uniform);
    box(arm, 0.115, 0.08, 0.118, 0, -0.32, 0, reflective);
    box(arm, 0.086, 0.112, 0.085, 0, -0.497, 0, skin);
    if (sign < 0) {
      for (let index = 0; index < 6; index++) {
        box(arm, 0.041, 0.046, 0.04, 0, -0.554 - index * 0.044, 0.012, index % 2 ? 0x303535 : 0xf1ede2);
      }
    }
    arms.push(arm);
    officer.add(arm);
  }
  officer.userData.arms = arms;
  return officer;
}

function driverCabin() {
  const cabin = new THREE.Group();
  const trim = material(0x30383c);
  const interior = material(0x222a2d);
  box(cabin, 1.81, 0.26, 0.39, 0, 0.985, 0.68, interior);
  box(cabin, 1.76, 0.055, 0.35, 0, 1.12, 0.70, trim);
  box(cabin, 1.59, 0.019, 0.028, 0, 1.095, 0.47, 0x788684);
  for (const x of [-0.87, 0.87]) {
    const pillar = box(cabin, 0.076, 0.55, 0.091, x, 1.32, 0.65, 0x354145);
    pillar.rotation.x = -0.61;
    box(cabin, 0.14, 0.31, 1.21, x, 0.97, -0.07, interior);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.161, 0.023, 10, 38), interior);
  wheel.rotation.x = -0.38;
  wheel.position.set(0.34, 1.133, 0.58);
  cabin.add(wheel);
  box(cabin, 0.275, 0.046, 0.044, 0.34, 1.12, 0.56, trim);
  box(cabin, 0.102, 0.097, 0.055, 0.34, 1.12, 0.54, 0x505d61);
  box(cabin, 0.35, 0.142, 0.047, -0.16, 1.135, 0.72, 0x111f21);
  box(cabin, 0.23, 0.009, 0.032, -0.16, 1.156, 0.686, 0x85a99b);
  return cabin;
}

const trunk = new THREE.CylinderGeometry(0.18, 0.28, 3.1, 8);
const canopy = new THREE.IcosahedronGeometry(2.6, 1);

function tree(parent, x, z, random) {
  const bark = new THREE.Mesh(trunk, material(0x7e6753));
  bark.position.set(x, 1.65, z);
  const leaves = new THREE.Mesh(canopy, material(random() < 0.55 ? 0x536c4d : 0x6a7749));
  leaves.position.set(x, 4.3, z);
  leaves.rotation.y = random() * Math.PI;
  leaves.scale.set(0.8 + random() * 0.35, 1.16, 0.81);
  leaves.castShadow = true;
  parent.add(bark, leaves);
}

function groundMesh(parent, vertices, faces, surface) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function pavedArea(parent, polygons, height, surface) {
  const points = (ring) => ring.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, -z));
  const shapes = polygons.map(([outline, ...courtyards]) => {
    const shape = new THREE.Shape(points(outline));
    shape.holes = courtyards.map((hole) => new THREE.Path(points(hole)));
    return shape;
  });
  const geometry = new THREE.ShapeGeometry(shapes);
  const uvs = geometry.getAttribute('uv');
  for (let index = 0; index < uvs.count; index++) uvs.setXY(index, uvs.getX(index) / 11, uvs.getY(index) / 11);
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function curbFaces(parent, polygons, bottom, top, surface) {
  const vertices = [];
  const faces = [];
  for (const ring of polygons.flat()) {
    for (let index = 1; index < ring.length; index++) {
      const [x0, z0] = ring[index - 1];
      const [x1, z1] = ring[index];
      const start = vertices.length / 3;
      vertices.push(x0, bottom, z0, x1, bottom, z1, x1, top, z1, x0, top, z0);
      faces.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  groundMesh(parent, vertices, faces, surface);
}

function disk(parent, x, z, radius, height, surface) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), typeof surface === 'number' ? material(surface) : surface);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, height, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function roadway(parent, random) {
  const asphalt = canvasTexture(192, 192, (ctx, width, height) => {
    const image = ctx.createImageData(width, height);
    for (let i = 0; i < image.data.length; i += 4) {
      const aggregate = Math.round((random() - 0.5) * 12);
      image.data[i] = 72 + aggregate;
      image.data[i + 1] = 76 + aggregate;
      image.data[i + 2] = 78 + aggregate;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  const road = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.97 });
  const paving = material(0xb3ab9d);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa59b89, roughness: 0.93, side: THREE.DoubleSide });
  pavedArea(parent, roadPolygons.asphalt, roadHeight, road);
  pavedArea(parent, roadPolygons.sidewalks, sidewalkHeight, paving);
  curbFaces(parent, roadPolygons.sidewalks, roadHeight, sidewalkHeight, concrete);
  pavedArea(parent, [roadPolygons.island], 0.29, material(0x74875d));
  curbFaces(parent, [roadPolygons.island], roadHeight, 0.29, concrete);

  const vertices = [];
  const faces = [];
  for (const mark of roadMarkings) {
    markingStrip(mark).forEach((pair, index) => {
      const start = vertices.length / 3;
      for (const { x, z } of pair) vertices.push(x, roadHeight + 0.012, z);
      if (index) faces.push(start - 2, start - 1, start + 1, start - 2, start + 1, start);
    });
  }
  groundMesh(parent, vertices, faces, new THREE.MeshStandardMaterial({ color: 0xdeddd1, roughness: 0.94, side: THREE.DoubleSide }));
}

function polygon(parent, vertices, y, surface) {
  const shape = new THREE.Shape(vertices.map(({ x, z }) => new THREE.Vector2(x, -z)));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), surface);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function segment(parent, a, b, width, height, y, color, shadows = false) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const beam = box(parent, width, height, Math.hypot(dx, dz) + 0.05, (a.x + b.x) / 2, y, (a.z + b.z) / 2, color, shadows);
  beam.rotation.y = Math.atan2(dx, dz);
  return beam;
}

function rail(parent, a, b, postColor, wall = false) {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (wall) segment(parent, a, b, 0.32, 0.31, 0.16, 0x83796b);
  for (const y of (wall ? [0.55, 0.97] : [0.45, 0.96])) segment(parent, a, b, 0.065, 0.064, y, postColor);
  const posts = Math.max(1, Math.ceil(length / 3.7));
  for (let i = 0; i < posts; i++) {
    const t = i / posts;
    box(parent, 0.12, 1.02, 0.12, a.x + (b.x - a.x) * t, 0.55, a.z + (b.z - a.z) * t, postColor);
  }
}

function cityLabel(parent, title, x, y, z, yaw, width) {
  const map = canvasTexture(384, 94, (ctx, w, h) => {
    ctx.fillStyle = '#253c36';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e0d6bd';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#f2e6c6';
    ctx.font = '600 45px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, h / 2 + 1, w - 30);
  });
  const panel = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  panel.scale.set(width, width * 0.24, 1);
  panel.position.set(x, y, z);
  panel.rotation.y = yaw;
  parent.add(panel);
}

function cityBlock(parent, config, skin) {
  const { x, z, width: w, depth: d, height: h, yaw, type } = config;
  const house = new THREE.Group();
  house.position.set(x, 0.03, z);
  house.rotation.y = yaw;
  const wall = [skin, skin, material(0x6e655e), material(0x6e655e), skin, skin];
  box(house, w, h, d, 0, h / 2, 0, wall, true);
  box(house, w + 0.32, 0.2, d + 0.35, 0, h - 0.01, 0, 0xa59d91, true);
  if (type === 'house') {
    const roofGeo = new THREE.CylinderGeometry(0, 1, 1, 4, 1).rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, material(0x695755));
    roof.scale.set(w * 0.781, Math.min(2.8, w * 0.2), d * 0.761);
    roof.position.y = h + roof.scale.y * 0.5;
    roof.castShadow = true;
    house.add(roof);
    box(house, 0.7, 1.1, 0.62, w * 0.17, h + 1.14, -d * 0.22, 0x917563);
  } else if (type === 'tower' || type === 'brick') {
    box(house, w * 0.45, 0.86, d * 0.33, 1, h + 0.44, -0.6, 0x7c7f77, true);
    if (type === 'brick') {
      box(house, w + 0.12, 0.23, d + 0.14, 0, 3.1, 0, 0xb4a28d);
      if (h > 12) {
        for (const y of [5.9, 8.9]) {
          for (const z of [-d * 0.24, d * 0.23]) {
            box(house, 0.79, 0.17, 2.23, w / 2 + 0.35, y, z, 0xaf9d88, true);
            box(house, 0.07, 0.78, 2.26, w / 2 + 0.72, y + 0.47, z, 0x666a63);
          }
        }
      }
    }
  } else if (type !== 'depot') {
    const accent = type === 'market' ? 0x687e66 : 0x88908a;
    box(house, w + 0.36, 0.2, d + 0.55, 0, 2.97, 0, accent);
    box(house, w * 0.52, 0.2, 1.05, 0, 3.03, -d / 2 - 0.53, accent, true);
  }
  if (type === 'station') cityLabel(house, 'ВОКЗАЛ', w / 2 + 0.015, 3.75, 0, Math.PI / 2, 5);
  if (type === 'market' && x === 19) cityLabel(house, 'РЫНОК', -w / 2 - 0.012, 3.7, 0, -Math.PI / 2, 4.3);
  if (type === 'school') cityLabel(house, 'ШКОЛА', w / 2 + 0.012, 3.7, 0, Math.PI / 2, 5.5);
  parent.add(house);
}

function instanceCityMeshes(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const position = new THREE.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isMesh || ![cube, plane, trunk, canopy].includes(mesh.geometry)) return;
    position.setFromMatrixPosition(mesh.matrixWorld);
    const materialKey = Array.isArray(mesh.material) ? mesh.material.map(({ id }) => id).join(',') : mesh.material.id;
    const key = `${Math.floor(position.x / 58)}:${Math.floor(position.z / 58)}:${mesh.geometry.id}:${materialKey}:${mesh.castShadow}:${mesh.receiveShadow}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(mesh);
  });
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const [first] = meshes;
    const instances = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);
    instances.castShadow = first.castShadow;
    instances.receiveShadow = first.receiveShadow;
    meshes.forEach((mesh, index) => {
      instances.setMatrixAt(index, mesh.matrixWorld);
      mesh.removeFromParent();
    });
    instances.computeBoundingSphere();
    root.add(instances);
  }
}

function buildCity(scene) {
  const city = new THREE.Group();
  const random = seeded(2483);
  const skin = new Map();
  const colors = {
    brick: ['#aa8775', '#725342'], tower: ['#aeb2a5', '#858b80'], house: ['#ceba9e', '#9b836c'],
    market: ['#ccbc9e', '#606d61'], school: ['#bfab85', '#7e785d'], depot: ['#888f87', '#686c67'],
    station: ['#c5aa8e', '#786d61'], library: ['#b3a594', '#78675a'],
  };
  flat(city, 960, 900, -72, 0, -0.035, 0x71815b);
  polygon(city, [...waterfront, { x: 92, z: 326 }, { x: 348, z: 332 }, { x: 339, z: -195 }, { x: 173, z: -193 }],
    -0.021, new THREE.MeshStandardMaterial({ color: 0x4c899b, roughness: 0.29, metalness: 0.12, side: THREE.DoubleSide }));
  polygon(city, waterfront.map(({ x, z }) => ({ x: x - 5.5, z })).concat([...waterfront].reverse()),
    0.005, new THREE.MeshStandardMaterial({ color: 0xb8ab96, roughness: 0.91, side: THREE.DoubleSide }));
  perimeter.forEach((a, index) => {
    const b = perimeter[(index + 1) % perimeter.length];
    const atWater = waterfront.includes(a) && waterfront.includes(b);
    rail(city, a, b, atWater ? 0x3e5255 : 0x777267, atWater);
  });
  roadway(city, random);
  decorateRoundabout(city, roundaboutOrigin);
  for (const config of blocks) {
    const floors = Math.max(1, Math.round(config.height / 3.05));
    const key = `${config.type}-${floors}`;
    if (!skin.has(key)) skin.set(key, facade(colors[config.type], random, floors, ['market', 'school', 'station'].includes(config.type)));
    cityBlock(city, config, skin.get(key));
  }
  for (const park of parks) {
    const group = new THREE.Group();
    group.position.set(park.x, 0, park.z);
    group.rotation.y = park.yaw;
    flat(group, park.width, park.depth, 0, 0, 0.031, park.type === 'square' ? 0xb7ad94 : 0x82925d);
    flat(group, park.width - 4, 2.7, 0, 0, 0.035, 0xc4b6a1).rotateZ(0.1);
    flat(group, 2.6, park.depth - 5, 0, 0, 0.036, 0xc4b6a1).rotateZ(0.19);
    for (let i = 0; i < 10; i++) {
      const dx = (random() > 0.5 ? 1 : -1) * (5 + random() * (park.width * 0.37 - 4));
      const dz = (random() > 0.5 ? 1 : -1) * (5 + random() * (park.depth * 0.36 - 4));
      tree(group, dx, dz, random);
    }
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.3, 36), material(0xa89d8c));
    fountain.position.y = 0.12;
    group.add(fountain);
    disk(group, 0, 0, 3.1, 0.275, 0x5a9398);
    for (const x of [-8, 8]) {
      box(group, 2.1, 0.09, 0.55, x, 0.48, 2.6, 0x6e503d);
      box(group, 2.1, 0.32, 0.07, x, 0.73, 2.87, 0x785b45);
      for (const leg of [-0.75, 0.75]) box(group, 0.09, 0.48, 0.51, x + leg, 0.27, 2.62, 0x4b5150);
    }
    city.add(group);
  }
  for (const street of streets) {
    for (let d = 18; d < street.length - 14; d += (street.half >= 6 ? 24 : 31)) {
      const p = alongPath(street, d);
      const side = d % 3 < 1 ? -1 : 1;
      const outside = project(p, side * (street.half + 2.12), 0);
      const outer = project(p, side * (street.half + 5.0), 0);
      if (roadDistance(outside) < 0.5) continue;
      const height = street.half >= 6 ? 6.6 : 4.35;
      box(city, 0.105, height, 0.105, outside.x, height / 2 + 0.08, outside.z, 0x59635d);
      const inroad = project(p, side * (street.half + 0.34), 0);
      segment(city, outside, inroad, 0.075, 0.08, height, 0x59635d);
      box(city, 0.4, 0.12, 0.21, inroad.x, height - 0.03, inroad.z, 0x434c49);
      if (random() > 0.25 && roadDistance(outer) > 2.9) tree(city, outer.x, outer.z, random);
    }
  }
  for (let i = 0; i < 148; i++) {
    const x = -116 - random() * 258;
    const z = -269 + random() * 558;
    if (roadDistance({ x, z }) > 14) tree(city, x, z, random);
  }
  for (let i = 0; i < 24; i++) {
    const x = 260 + random() * 45;
    const z = -170 + random() * 365;
    tree(city, x, z, random);
  }
  cityLabel(city, 'НАБЕРЕЖНАЯ', 137, 2.24, 57, -Math.PI / 2, 5.7);
  box(city, 0.07, 2.2, 0.08, 137.05, 1.1, 55, 0x646d65);
  box(city, 0.07, 2.2, 0.08, 137.05, 1.1, 59, 0x646d65);
  instanceCityMeshes(city);
  scene.add(city);
}

function signMap(kind, limit) {
  const key = `${kind}-${limit ?? ''}`;
  if (signs.has(key)) return signs.get(key);
  const texture = canvasTexture(192, 192, (ctx, w) => {
    const center = w / 2;
    const round = (radius, color) => {
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    if (kind === 'stop') {
      for (const [radius, color] of [[91, '#f8f6ee'], [82, '#af2631']]) {
        ctx.beginPath();
        for (let corner = 0; corner < 8; corner++) {
          const angle = (corner + 0.5) * Math.PI / 4;
          ctx.lineTo(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
        }
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 53px sans-serif';
      ctx.fillText('STOP', 96, 98, 144);
    } else if (kind === 'roundabout') {
      round(90, '#f8f8ef'); round(84, '#245993');
      for (let index = 0; index < 3; index++) {
        const start = index * Math.PI * 2 / 3 - 0.23;
        const end = start - 1.33;
        const x = 96 + 43 * Math.cos(end);
        const y = 96 + 43 * Math.sin(end);
        const tx = Math.sin(end);
        const ty = -Math.cos(end);
        ctx.beginPath(); ctx.arc(96, 96, 43, start, end, true);
        ctx.strokeStyle = '#f9f8f2'; ctx.lineWidth = 13; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + tx * 20, y + ty * 20);
        ctx.lineTo(x - ty * 14 - tx * 4, y + tx * 14 - ty * 4);
        ctx.lineTo(x + ty * 14 - tx * 4, y - tx * 14 - ty * 4);
        ctx.fillStyle = '#f9f8f2'; ctx.fill();
      }
    } else if (kind === 'main' || kind === 'main-bend') {
      if (kind === 'main') {
        for (const [radius, color] of [[91, '#273135'], [87, '#fcf7e9'], [58, '#eab13f']]) {
          ctx.beginPath(); ctx.moveTo(96, 96 - radius); ctx.lineTo(96 + radius, 96);
          ctx.lineTo(96, 96 + radius); ctx.lineTo(96 - radius, 96);
          ctx.fillStyle = color; ctx.fill();
        }
      } else {
        ctx.fillStyle = '#fcf9ec'; ctx.fillRect(11, 24, 170, 144);
        ctx.strokeStyle = '#353a3a'; ctx.lineWidth = 3; ctx.strokeRect(13, 26, 166, 140);
        ctx.beginPath(); ctx.moveTo(35, 96); ctx.lineTo(96, 96); ctx.lineTo(96, 48);
        ctx.lineWidth = 7; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(96, 144); ctx.lineTo(96, 108); ctx.quadraticCurveTo(96, 96, 110, 96); ctx.lineTo(155, 96);
        ctx.lineWidth = 17; ctx.stroke();
      }
    } else if (kind === 'bus-stop') {
      ctx.fillStyle = '#f8f6ee'; ctx.fillRect(21, 6, 150, 180);
      ctx.fillStyle = '#245993'; ctx.fillRect(26, 11, 140, 170);
      ctx.fillStyle = '#f8f6ee'; ctx.fillRect(44, 28, 104, 100);
      ctx.fillStyle = '#283537'; ctx.fillRect(54, 55, 84, 40);
      for (const x of [70, 121]) {
        ctx.beginPath(); ctx.arc(x, 99, 8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#f8f6ee';
      for (const x of [60, 80, 101, 122]) ctx.fillRect(x, 61, 12, 16);
    } else if (kind === 'right') {
      round(90, '#f8f7ee');
      round(84, '#1e5a99');
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(45, 87); ctx.lineTo(107, 87); ctx.lineTo(107, 59); ctx.lineTo(151, 96);
      ctx.lineTo(107, 133); ctx.lineTo(107, 105); ctx.lineTo(45, 105);
      ctx.fill();
    } else if (kind === 'residential' || kind === 'residential-end') {
      ctx.fillStyle = '#fbfbf1'; ctx.fillRect(6, 24, 180, 144);
      ctx.fillStyle = '#265896'; ctx.fillRect(11, 29, 170, 134);
      ctx.fillStyle = '#f4f3e8';
      ctx.beginPath(); ctx.moveTo(122, 80); ctx.lineTo(146, 53); ctx.lineTo(171, 80); ctx.fill();
      ctx.fillRect(126, 79, 42, 54);
      ctx.fillRect(21, 113, 64, 18); ctx.fillRect(29, 97, 39, 17);
      ctx.beginPath(); ctx.arc(35, 133, 8, 0, 2 * Math.PI); ctx.arc(72, 133, 8, 0, 2 * Math.PI); ctx.fill();
      ctx.beginPath(); ctx.arc(103, 72, 7, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = '#f4f3e8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(103, 84); ctx.lineTo(100, 110); ctx.lineTo(114, 136);
      ctx.moveTo(100, 110); ctx.lineTo(91, 137); ctx.moveTo(111, 94); ctx.lineTo(90, 97); ctx.stroke();
      if (kind === 'residential-end') {
        ctx.strokeStyle = '#dd343f'; ctx.lineWidth = 12;
        ctx.beginPath(); ctx.moveTo(20, 155); ctx.lineTo(173, 36); ctx.stroke();
      }
    } else if (kind === 'yield') {
      for (const [inset, color] of [[0, '#b32631'], [20, '#fff9ea']]) {
        ctx.beginPath();
        ctx.moveTo(10 + inset, 25 + inset);
        ctx.lineTo(182 - inset, 25 + inset);
        ctx.lineTo(96, 178 - inset * 1.75);
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = 8;
        ctx.fillStyle = color;
        ctx.stroke();
        ctx.fill();
      }
    } else if (kind === 'crossing') {
      ctx.fillStyle = '#254d8e';
      ctx.fillRect(8, 8, 176, 176);
      ctx.fillStyle = '#fff7e9';
      ctx.beginPath();
      ctx.moveTo(96, 31);
      ctx.lineTo(164, 155);
      ctx.lineTo(28, 155);
      ctx.fill();
      ctx.fillStyle = '#202326';
      ctx.beginPath();
      ctx.arc(101, 72, 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#202326';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(101, 84);
      ctx.lineTo(92, 113);
      ctx.lineTo(109, 130);
      ctx.lineTo(119, 144);
      ctx.moveTo(92, 112);
      ctx.lineTo(81, 132);
      ctx.lineTo(70, 143);
      ctx.moveTo(101, 86);
      ctx.lineTo(84, 99);
      ctx.lineTo(73, 101);
      ctx.moveTo(100, 87);
      ctx.lineTo(113, 98);
      ctx.lineTo(122, 102);
      ctx.stroke();
      ctx.fillRect(59, 149, 73, 4);
    } else {
      round(90, '#c92d3a');
      round(72, kind === 'speed' || kind === 'end' ? '#fff7e8' : '#245197');
      if (kind === 'speed') {
        ctx.fillStyle = '#171c21';
        ctx.font = 'bold 88px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(limit), 96, 100);
      } else {
        if (kind === 'end') {
          round(90, '#303739');
          round(86, '#f4f2df');
          ctx.save();
          ctx.beginPath();
          ctx.arc(96, 96, 83, 0, Math.PI * 2);
          ctx.clip();
          ctx.lineWidth = 5;
          ctx.strokeStyle = '#444a4c';
          for (const offset of [-37, -18, 0, 18, 37]) {
            ctx.beginPath();
            ctx.moveTo(20 + offset, 173);
            ctx.lineTo(173 + offset, 20);
            ctx.stroke();
          }
          ctx.restore();
          return;
        }
        ctx.strokeStyle = '#d03742';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(45, 45);
        ctx.lineTo(147, 147);
        if (kind === '3.27') {
          ctx.moveTo(147, 45);
          ctx.lineTo(45, 147);
        }
        ctx.stroke();
      }
    }
  });
  const surface = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.35, toneMapped: false });
  signs.set(key, surface);
  return surface;
}

function roadSign(parent, origin, side, along, kind, limit, plate = null) {
  const { x, z } = project(origin, side, along);
  const frame = new THREE.Group();
  frame.position.set(x, surfaceAt({ x, z }).y, z);
  frame.rotation.y = origin.yaw + Math.PI;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.045, 2.85, 10), silver);
  pole.position.set(0, 1.42, -0.06);
  pole.castShadow = true;
  const backing = new THREE.Shape();
  if (kind === 'yield') {
    backing.moveTo(-0.472, 0.383);
    backing.lineTo(0.472, 0.383);
    backing.lineTo(0, -0.458);
    backing.closePath();
  } else if (kind === 'crossing' || kind === 'bus-stop' || kind.startsWith('residential')) {
    const h = kind.startsWith('residential') ? 0.382 : 0.467;
    const w = kind === 'bus-stop' ? 0.4 : 0.467;
    backing.moveTo(-w, -h);
    backing.lineTo(w, -h);
    backing.lineTo(w, h);
    backing.lineTo(-w, h);
    backing.closePath();
  } else if (kind === 'main') {
    backing.moveTo(0, 0.489); backing.lineTo(0.489, 0); backing.lineTo(0, -0.489); backing.lineTo(-0.489, 0); backing.closePath();
  } else if (kind === 'stop') {
    for (let corner = 0; corner < 8; corner++) {
      const angle = (corner + 0.5) * Math.PI / 4;
      backing.lineTo(Math.cos(angle) * 0.484, Math.sin(angle) * 0.484);
    }
    backing.closePath();
  } else backing.absarc(0, 0, 0.482, 0, Math.PI * 2, false);
  const panel = new THREE.Mesh(new THREE.ExtrudeGeometry(backing, { depth: 0.023, bevelEnabled: false, curveSegments: 20 }), material(0x949d9a));
  panel.position.set(0, 2.72, -0.021);
  panel.castShadow = true;
  const sign = new THREE.Mesh(plane, signMap(kind, limit));
  sign.position.set(0, 2.72, 0.003);
  sign.scale.setScalar(1.03);
  frame.add(pole, panel, sign);
  if (plate) {
    box(frame, 0.91, 0.76, 0.024, 0, 1.71, -0.012, 0x949d9a);
    const under = new THREE.Mesh(plane, signMap(plate));
    under.scale.set(1, 1, 1);
    under.position.set(0, 1.71, 0.005);
    frame.add(under);
  }
  for (const y of [2.54, 2.88]) box(frame, 0.48, 0.04, 0.045, 0, y, -0.038, 0x747c7b);
  parent.add(frame);
}

function crossing(parent, origin) {
  for (let i = -6; i <= 6; i++) {
    const { x, z } = project(origin, i * 1.07, 0);
    const stripe = flat(parent, 0.45, 3.4, x, z, 0.045, 0xf1e7cf);
    stripe.rotateZ(origin.yaw);
  }
}

function trafficSignal(parent, origin, along, overhead = false, withArrow = false) {
  const { x, z } = project(origin, 7.5, along);
  const frame = new THREE.Group();
  frame.position.set(x, 0, z);
  frame.rotation.y = origin.yaw;
  const height = overhead ? 5.65 : 3.34;
  const offset = overhead ? 5.3 : 0;
  box(frame, 0.13, height, 0.13, 0, height / 2, 0, 0x383e3f);
  if (overhead) box(frame, offset + 0.13, 0.11, 0.12, offset / 2, height - 0.02, 0, 0x383e3f);
  box(frame, 0.35, 1.03, 0.31, offset, height, 0, 0x22282d);
  const bulbs = [0xef3d32, 0xffbd51, 0x4ce89a].map((color, index) => {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.111, 12, 8), lamp(color, color, 0.02));
    bulb.scale.z = 0.31;
    bulb.position.set(offset, height + 0.29 - index * 0.29, -0.178);
    frame.add(bulb);
    return bulb.material;
  });
  if (withArrow) {
    box(frame, 0.35, 0.345, 0.31, offset - 0.348, height - 0.292, 0, 0x22282d);
    const arrowTexture = canvasTexture(96, 96, (ctx) => {
      ctx.beginPath(); ctx.arc(48, 48, 43, 0, 2 * Math.PI); ctx.fillStyle = '#1e3432'; ctx.fill();
      ctx.fillStyle = '#70ffc9'; ctx.beginPath();
      ctx.moveTo(16, 39); ctx.lineTo(49, 39); ctx.lineTo(49, 22); ctx.lineTo(81, 48);
      ctx.lineTo(49, 74); ctx.lineTo(49, 57); ctx.lineTo(16, 57); ctx.fill();
    });
    const arrow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: arrowTexture, alphaTest: 0.38, toneMapped: false }));
    arrow.scale.setScalar(0.258);
    arrow.rotation.y = Math.PI;
    arrow.position.set(offset - 0.35, height - 0.292, -0.179);
    frame.add(arrow);
  }
  parent.add(frame);
  return bulbs;
}

function markStop(parent, origin, along) {
  const line = project(origin, 3.6, along);
  flat(parent, 6.9, 0.38, line.x, line.z, 0.049, 0xf5eedc).rotateZ(origin.yaw);
}

function decorateRoundabout(parent, origin) {
  const { inner, outer } = roundaboutLayout;
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner + 0.3, inner + 0.45, 100), material(0xe6e5d9));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(origin.x, roadHeight + 0.013, origin.z);
  parent.add(ring);
  const random = seeded(118003);
  tree(parent, origin.x - 1.5, origin.z + 0.8, random);
  for (let index = 0; index < 10; index++) {
    const angle = index * Math.PI / 5;
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 1), material(index % 2 ? 0x708156 : 0x4a6955));
    plant.position.set(origin.x + Math.cos(angle) * 4.85, 0.75, origin.z + Math.sin(angle) * 4.85);
    plant.scale.y = 0.62;
    parent.add(plant);
  }
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const approach = { ...origin, yaw };
    const half = Math.sin(yaw) < -0.5 || Math.cos(yaw) > 0.5 ? 7.3 : 6.3;
    roadSign(parent, approach, half + 0.65, -outer - 2.8, 'roundabout');
    roadSign(parent, approach, half + 1.79, -outer - 2.25, 'yield');
    for (let i = 0; i < 4; i++) {
      const p = project(approach, 0.55 + i * (half - 1.12) / 3, -outer - 0.6);
      flat(parent, 0.9, 0.28, p.x, p.z, roadHeight + 0.018, 0xe8e5da).rotateZ(yaw);
    }
  }
}

function tramCrossing(parent, origin) {
  const frame = new THREE.Group();
  frame.position.set(origin.x, 0, origin.z);
  frame.rotation.y = origin.yaw;
  parent.add(frame);
  // Rails follow the centreline of the intersecting street, across the signal-controlled approach.
  for (const z of [-2.55, -1.05]) box(frame, 91, 0.055, 0.062, 0, 0.04, z, silver);
  for (const x of [-20.5, 19.5]) {
    box(frame, 0.14, 5.7, 0.13, x, 2.88, 1.1, 0x5d6665);
    box(frame, 0.10, 0.086, 2.85, x, 5.68, -0.35, 0x5d6665);
  }
  box(frame, 88, 0.031, 0.032, 0, 5.55, -1.8, 0x535e5c);
  const signal = new THREE.Group();
  signal.position.set(-8.35, 0, 3.67);
  signal.rotation.y = Math.PI / 2;
  box(signal, 0.087, 3.42, 0.085, 0, 1.7, 0, 0x5d6665);
  box(signal, 0.65, 0.51, 0.21, 0, 3.22, 0, 0x2d3336);
  for (const [x, y, on] of [[-0.2, 3.32, false], [0, 3.32, true], [0.2, 3.32, false], [0, 3.12, true]]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.063, 12, 8), lamp(on ? 0xece9dc : 0x4b5553, 0xfff9ed, on ? 1.25 : 0.01));
    bulb.scale.z = 0.5;
    bulb.position.set(x, y, -0.128);
    signal.add(bulb);
  }
  frame.add(signal);
}

function busStop(parent, origin) {
  roadSign(parent, origin, 7.6, 6.6, 'bus-stop');
  for (let index = 0; index < 14; index++) {
    const first = project(origin, index % 2 ? 6.88 : 5.17, -7.4 + index * 1.48);
    const second = project(origin, index % 2 ? 5.17 : 6.88, -7.4 + (index + 1) * 1.48);
    segment(parent, first, second, 0.12, 0.017, 0.061, 0xd9b04d);
  }
  const shelter = new THREE.Group();
  const point = project(origin, 8.71, 4.5);
  shelter.position.set(point.x, 0.12, point.z);
  shelter.rotation.y = origin.yaw;
  for (const z of [-1.5, 1.5]) box(shelter, 0.085, 2.21, 0.085, -0.42, 1.1, z, 0x565d5c);
  box(shelter, 1.38, 0.1, 3.32, 0, 2.21, 0, 0x4a6468);
  box(shelter, 0.35, 0.102, 2.34, -0.23, 0.48, 0, 0x9b7d55);
  parent.add(shelter);
}

function junctionBox(parent, origin) {
  for (const edge of [-6.05, 6.05]) {
    const row = project(origin, 0, edge);
    flat(parent, 12.1, 0.12, row.x, row.z, 0.053, 0xd8b151).rotateZ(origin.yaw);
    const column = project(origin, edge, 0);
    flat(parent, 0.12, 12.1, column.x, column.z, 0.053, 0xd8b151).rotateZ(origin.yaw);
  }
  for (let offset = -9; offset <= 9; offset += 2.25) {
    for (const direction of [-1, 1]) {
      const first = Math.max(-6, -6 - offset);
      const last = Math.min(6, 6 - offset);
      if (first < last) {
        segment(parent, project(origin, direction * (first + offset), first), project(origin, direction * (last + offset), last), 0.098, 0.016, 0.052, 0xd8b151);
      }
    }
  }
}

function railway(parent, origin) {
  const frame = new THREE.Group();
  frame.position.set(origin.x, 0.02, origin.z);
  frame.rotation.y = origin.yaw;
  parent.add(frame);
  box(frame, 126, 0.065, 3.9, 0, 0.01, 0, 0x766a62);
  for (let x = -62; x <= 62; x += 1.45) box(frame, 0.23, 0.067, 2.85, x, 0.063, 0, 0x55504a);
  for (const z of [-0.74, 0.74]) box(frame, 126, 0.085, 0.10, 0, 0.096, z, silver);
  flat(frame, 14.55, 3.3, 0, 0, 0.105, 0x5f625f);
  for (const z of [-0.74, 0.74]) box(frame, 14.55, 0.022, 0.085, 0, 0.118, z, silver);
  const gates = [];
  const controls = [];
  for (const direction of [-1, 1]) {
    const x = -direction * 7.65;
    const z = -direction * 5.35;
    box(frame, 0.33, 1.14, 0.34, x, 0.57, z, 0xb24d43);
    box(frame, 0.08, 2.67, 0.082, x, 1.37, z - direction * 1.02, silver);
    const cross = new THREE.Group();
    cross.position.set(x, 2.41, z - direction * 1.02);
    for (const rotation of [-0.54, 0.54]) {
      box(cross, 0.91, 0.172, 0.05, 0, 0, 0, 0xb93b40).rotation.z = rotation;
      box(cross, 0.84, 0.09, 0.054, 0, 0, 0.002 * direction, 0xf2efe4).rotation.z = rotation;
    }
    frame.add(cross);
    box(frame, 0.68, 0.41, 0.19, x, 1.82, z - direction * 1.04, 0x292824);
    for (const dx of [-0.16, 0.16]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.092, 11, 9), lamp(0xf45541, 0xff3e25, 2));
      lens.scale.z = 0.37;
      lens.position.set(x + dx, 1.85, z - direction * 1.14);
      frame.add(lens);
      controls.push(lens.material);
    }
    const gate = new THREE.Group();
    gate.position.set(x, 1.09, z);
    for (let index = 0; index < 9; index++) box(gate, 0.79, 0.102, 0.09, direction * (0.4 + index * 0.78), 0, 0, index % 2 ? 0xf1eee3 : 0xb9343b);
    frame.add(gate);
    gates.push({ gate, direction });
  }
  const train = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const x = -8.9 * i;
    box(train, 8.5, 2.75, 2.65, x, 1.57, 0, i ? 0xb69670 : 0x69767a, true);
    box(train, 8.27, 0.26, 2.59, x, 3.04, 0, 0x77796e);
    for (const side of [-1, 1]) {
      box(train, 8.47, 0.18, 0.038, x, 1.14, side * 1.34, 0xc84642);
      for (let j = -3; j <= 3; j++) box(train, 0.75, 0.53, 0.036, x + j * 1.12, 2.24, side * 1.34, 0x334b52);
    }
  }
  box(train, 0.23, 1.89, 2.54, 4.34, 1.46, 0, 0xb94442, true);
  frame.add(train);
  return { gates, controls, train };
}

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(devicePixelRatio, 1.25);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa0b9c8);
  scene.fog = new THREE.FogExp2(0xb6c4c7, 0.0067);
  scene.add(new THREE.HemisphereLight(0xf0f2ff, 0x9e997f, 2.15));
  const sun = new THREE.DirectionalLight(0xffead1, 2.65);
  sun.position.set(-34, 50, -28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -43, right: 43, top: 43, bottom: -43, near: 3, far: 130 });
  sun.shadow.normalBias = 0.045;
  sun.shadow.bias = -0.00025;
  scene.add(sun, sun.target);
  buildCity(scene);

  const car = vehicle(0x269487, 'sedan', true);
  const interior = driverCabin();
  const person = human();
  const markers = new Map();
  const fleet = createTraffic();
  const models = new Map();
  let practiceOnCircle = false;
  scene.add(car, interior, person);
  for (const actor of fleet) addModel(actor);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.11, 430);
  const aim = new THREE.Vector3();
  const destination = new THREE.Vector3();
  const riverside = alongPath(streets.find(({ id }) => id === 'embankment'), 50);
  const heroHeading = { ...riverside, yaw: riverside.yaw + Math.PI };
  const hero = { ...project(heroHeading, 1.85, 0), yaw: heroHeading.yaw, indicator: null };
  const heroLook = project(hero, -2.35, 14);
  let prevEpisode = null;
  let bulbs = [];
  let exitBulbs = [];
  let crossingEquipment = null;
  let officer = null;
  let fixedActor = null;
  let fixedModel = null;
  let scripted = null;
  let mergedEpisode = null;
  let lastCamera = null;
  let lastWidth = 0;
  let lastHeight = 0;
  let shadowTime = -Infinity;
  let frameSampleStart = 0;
  let frameSampleCount = 0;

  function decorate(episode) {
    bulbs = [];
    exitBulbs = [];
    if (crossingEquipment) {
      for (const { gate, direction } of crossingEquipment.gates) gate.rotation.z = direction * 1.36;
      for (const light of crossingEquipment.controls) light.emissiveIntensity = 0;
      crossingEquipment.train.visible = false;
      crossingEquipment = null;
    }
    if (!episode || episode.scenario.layout === 'roundabout') return;
    const { origin, scenario, variant } = episode;
    if (officer) {
      scene.remove(officer);
      officer = null;
    }
    const key = `${origin.x}:${origin.z}`;
    if (markers.has(key)) scene.remove(markers.get(key));
    const ephemeral = new THREE.Group();
    markers.set(key, ephemeral);
    scene.add(ephemeral);
    if (['signal', 'left', 'flashing-junction', 'blocked-junction', 'arrow-right', 'traffic-officer', 'tram-priority-drive', 'finishing-green', 'second-light'].includes(scenario.id)) {
      const arrow = scenario.id === 'arrow-right';
      bulbs = trafficSignal(ephemeral, origin, -8.6, false, arrow);
      if (scenario.id !== 'second-light') bulbs = [...bulbs, ...trafficSignal(ephemeral, origin, 9.7, true, arrow)];
      markStop(ephemeral, origin, -8.4);
    }
    if (scenario.id === 'second-light') {
      exitBulbs = trafficSignal(ephemeral, origin, 7.65, true);
      markStop(ephemeral, origin, 7.6);
    }
    if (scenario.id === 'traffic-officer') {
      officer = officerModel();
      const p = project(origin, -0.18, 1.18);
      officer.position.set(p.x, 0.04, p.z);
      scene.add(officer);
    }
    if (scenario.id === 'tram-priority-drive') tramCrossing(ephemeral, origin);
    if (scenario.id === 'bus-departure-drive') busStop(ephemeral, origin);
    if (scenario.id === 'main-road-bend-drive') roadSign(ephemeral, origin, 8.05, -9.55, 'main', null, 'main-bend');
    if (scenario.id === 'priority' || scenario.id === 'flashing-junction') roadSign(ephemeral, origin, 7.9, -12.9, 'yield');
    if (scenario.id === 'mandatory-stop') {
      roadSign(ephemeral, origin, 7.9, -8.45, 'stop');
      markStop(ephemeral, origin, -8.4);
    }
    if (scenario.id === 'mandatory-right') roadSign(ephemeral, origin, 7.9, -9.1, 'right');
    if (scenario.id === 'blocked-junction') junctionBox(ephemeral, origin);
    if (scenario.id === 'rail-crossing') {
      crossingEquipment = railway(ephemeral, origin);
      markStop(ephemeral, origin, -9);
    }
    if (scenario.id === 'speed') {
      roadSign(ephemeral, origin, 7.8, -18, 'speed', variant.speedLimit);
      roadSign(ephemeral, origin, 7.8, 18, 'end');
    }
    if (scenario.id === 'stop') {
      roadSign(ephemeral, origin, 7.8, -15, variant.stopSign);
      roadSign(ephemeral, origin, 7.8, 9, 'end');
    }
    if (scenario.id === 'residential-speed') {
      roadSign(ephemeral, origin, 7.8, -18, 'residential');
      roadSign(ephemeral, origin, 7.8, 18, 'residential-end');
    }
    if (scenario.id === 'pedestrian' || scenario.id === 'parking-crossing') {
      roadSign(ephemeral, origin, 7.8, -2.45, 'crossing');
      crossing(ephemeral, origin);
    }
    if (scenario.id === 'turning-pedestrian') {
      const turn = { ...project(origin, 10.1, 0), yaw: origin.yaw - Math.PI / 2 };
      roadSign(ephemeral, turn, 7.82, -2.08, 'crossing');
      crossing(ephemeral, turn);
    }
    if (scenario.id === 'lane' && variant.paint === 'solid') {
      const line = project(origin, 3.54, 0);
      flat(ephemeral, 0.15, 40, line.x, line.z, 0.046, 0xf5eedc).rotateZ(origin.yaw);
    }
  }

  function addModel(actor) {
    const mesh = vehicle(actor.color, actor.model);
    mesh.userData.spin = 0;
    models.set(actor.id, mesh);
    mesh.visible = isActiveVehicle(actor);
    scene.add(mesh);
  }

  function moveModel(mesh, pose, dt) {
    mesh.position.set(pose.x, (pose.y ?? surfaceAt(pose).y) + 0.02, pose.z);
    mesh.rotation.set(pose.pitch ?? 0, pose.yaw, 0, 'YXZ');
    mesh.userData.brakeLeft.material.emissiveIntensity = pose.brake ? 2.25 : 0.5;
    mesh.userData.brakeRight.material.emissiveIntensity = pose.brake ? 2.25 : 0.5;
    mesh.userData.spin = ((mesh.userData.spin ?? 0) + (pose.speed ?? 0) * dt / 0.34) % (Math.PI * 2);
    for (const { parts, front } of mesh.userData.wheels) parts.rotation.set(mesh.userData.spin, front ? (pose.steer ?? 0) * 0.45 : 0, 0, 'YXZ');
  }

  function release() {
    if (!scripted) return;
    fleet.push(mergeIntoTraffic(scripted));
    mergedEpisode = scripted.id;
    scripted = null;
  }

  function isActiveVehicle(actor) {
    return !practiceOnCircle || actor.route !== circleTrafficRoute;
  }

  function spawnIsClear(actor, player) {
    const at = footprint(actor, 0.08);
    return ![...fleet.filter(isActiveVehicle), player].some((other) => other && footprintsOverlap(at, footprint(other)));
  }

  function updateTraffic(episode, player, dt) {
    if (scripted && scripted.id !== episode?.id) release();
    const active = episode && episode.id !== mergedEpisode ? scriptedTraffic(episode) : null;
    if (active && (models.has(active.id) || spawnIsClear(active, player))) {
      if (!models.has(active.id)) addModel(active);
      scripted = active;
      if (active.readyToMerge) release();
    }
    const visibleFleet = practiceOnCircle ? fleet.filter(isActiveVehicle) : fleet;
    const occupants = [player, scripted, fixedActor].filter(Boolean);
    const kind = episode?.scenario.id;
    const mustStop = (kind === 'signal' || kind === 'finishing-green') && episodeSignal(episode) === 'red'
      || kind === 'traffic-officer' && officerPhase(episode.seconds) !== 'side';
    if (mustStop) {
      for (const lane of [1.83, 5.25]) {
        occupants.push({ ...project(episode.origin, lane, -6.8), yaw: episode.origin.yaw, speed: 0, length: 1.5 });
      }
    }
    if (kind === 'second-light' && episode.seconds < episode.variant.redSeconds) {
      for (const lane of [1.83, 5.25]) occupants.push({ ...project(episode.origin, lane, 9.1), yaw: episode.origin.yaw, speed: 0, length: 1.5 });
    }
    advanceTraffic(visibleFleet, occupants, dt);
    if (player && fleet.length > 32) {
      const outOfView = fleet.findIndex((actor) => {
        if (actor.id.startsWith('traffic-')) return false;
        const dx = actor.x - player.x;
        const dz = actor.z - player.z;
        const distance = Math.hypot(dx, dz);
        return distance > 105 && dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw) < -distance * 0.54;
      });
      if (outOfView >= 0) {
        const [actor] = fleet.splice(outOfView, 1);
        const mesh = models.get(actor.id);
        scene.remove(mesh);
        models.delete(actor.id);
      }
    }
    for (const actor of visibleFleet) moveModel(models.get(actor.id), actor, dt);
    if (scripted) moveModel(models.get(scripted.id), scripted, dt);
  }

  function setPracticeScenario(scenarioId) {
    if (officer) {
      scene.remove(officer);
      officer = null;
    }
    if (fixedModel) {
      scene.remove(fixedModel);
      fixedModel = null;
      fixedActor = null;
    }
    practiceOnCircle = scenarioId === 'roundabout-drive';
    for (const actor of fleet) models.get(actor.id).visible = isActiveVehicle(actor);
  }

  function lightBulbs(lights, signal, time) {
    lights.forEach((bulb, index) => {
      const i = index % 3;
      const on = (i === 0 && signal === 'red') || (i === 2 && signal === 'green')
        || (i === 1 && signal === 'flashing-yellow' && Math.floor(time * 2.35) % 2 === 0);
      bulb.emissiveIntensity = on ? 2.4 : 0.01;
      bulb.color.setHex(on ? [0xef483e, 0xffc354, 0x4be795][i] : 0x35403d);
    });
  }

  function draw(player, episode, view, time, braking = false, dt = 0) {
    if (prevEpisode !== episode) {
      decorate(episode);
      prevEpisode = episode;
    }
    const menu = !player;
    car.visible = menu || view === 'chase';
    interior.visible = !car.visible;
    const pose = player ?? hero;
    moveModel(car, { ...pose, brake: braking }, dt);
    interior.position.copy(car.position);
    interior.rotation.copy(car.rotation);
    const lamps = signalLights(pose, time);
    for (const side of ['left', 'right']) {
      for (const lamp of car.userData.blinkers[side]) lamp.emissiveIntensity = lamps[side] ? 2.55 : 0.05;
    }
    for (const light of car.userData.headlights) light.emissiveIntensity = pose.lowBeam === false ? 0 : 1.8;

    const actor = episode && episodeActor(episode);
    if (actor && (actor.kind === 'tram' || actor.kind === 'circle-car')) {
      const next = { ...episodeVehicle(episode, actor), brake: episode.actorBraking };
      if (!fixedModel && spawnIsClear(next, player)) {
        fixedModel = vehicle(0xb85448, actor.kind === 'tram' ? 'tram' : 'hatch');
        scene.add(fixedModel);
      }
      if (fixedModel) {
        fixedActor = next;
        moveModel(fixedModel, fixedActor, dt);
      }
    }
    if (officer && episode?.scenario.id === 'traffic-officer') {
      const phase = officerPhase(episode.seconds);
      officer.rotation.y = episode.origin.yaw + (phase === 'side' ? Math.PI / 2 : Math.PI);
      officer.userData.arms[0].rotation.z = phase === 'raised' ? -Math.PI : -Math.PI / 2;
      officer.userData.arms[1].rotation.z = phase === 'raised' ? 0 : Math.PI / 2;
    }
    person.visible = actor?.kind === 'person';
    if (person.visible) {
      const pos = project(episode.origin, actor.side, actor.along);
      person.position.set(pos.x, surfaceAt(pos).y, pos.z);
      person.rotation.y = actor.yaw;
      const walking = episode.seconds > 0.1 && actor.side > -8.79;
      person.userData.limbs.forEach((part, i) => { part.rotation.x = walking ? Math.sin(time * 10 + i * Math.PI) * 0.45 : 0; });
    }
    if (bulbs.length) lightBulbs(bulbs, episodeSignal(episode), time);
    if (exitBulbs.length) lightBulbs(exitBulbs, episode.seconds < episode.variant.redSeconds ? 'red' : 'green', time);
    if (crossingEquipment) {
      const { raised, red, trainSide } = railState(episode);
      const { gates, controls, train } = crossingEquipment;
      for (const { gate, direction } of gates) gate.rotation.z = 1.36 * direction * raised;
      controls.forEach((light, index) => { light.emissiveIntensity = red && (index + Math.floor(time * 3.6)) % 2 === 0 ? 2.2 : 0.04; });
      train.position.x = -trainSide;
      train.visible = trainSide > -62;
    }
    updateTraffic(episode, player, dt);
    if (scripted?.model === 'bus') {
      const indicators = signalLights(scripted, time);
      for (const side of ['left', 'right']) {
        for (const light of models.get(scripted.id).userData.blinkers[side]) light.emissiveIntensity = indicators[side] ? 2.3 : 0.04;
      }
    }

    if (menu) {
      const vantage = project(hero, -4.25 + Math.sin(time * 0.22) * 0.45, -9.4);
      destination.set(vantage.x, 4.4, vantage.z);
      aim.set(heroLook.x, 1.9, heroLook.z);
    } else if (view === 'driver' || view === 'left' || view === 'right') {
      const at = project(pose, -0.31, 0.06);
      const yaw = pose.yaw + (view === 'left' ? 1.15 : view === 'right' ? -1.15 : 0);
      const look = project({ ...at, yaw }, 0, 16);
      destination.set(at.x, car.position.y + 1.39, at.z);
      aim.set(look.x, car.position.y + 1.36, look.z);
    } else {
      const at = project(pose, 0, -8.5);
      const look = project(pose, 0, 11);
      destination.set(at.x, car.position.y + 4.77, at.z);
      aim.set(look.x, 0.98, look.z);
    }
    if (lastCamera !== (menu ? 'menu' : view)) camera.position.copy(destination);
    else camera.position.lerp(destination, 0.33);
    lastCamera = menu ? 'menu' : view;
    camera.lookAt(aim);
    if (time - shadowTime >= 0.055) {
      sun.target.position.set(pose.x, 0, pose.z + 8);
      sun.position.copy(sun.target.position);
      sun.position.x -= 34;
      sun.position.y = 50;
      sun.position.z -= 28;
      renderer.shadowMap.needsUpdate = true;
      shadowTime = time;
    }

    if (player && dt > 0 && document.visibilityState === 'visible') {
      if (!frameSampleStart) frameSampleStart = time;
      frameSampleCount += 1;
      if (time - frameSampleStart >= 2) {
        if (frameSampleCount / (time - frameSampleStart) < 42 && pixelRatio > 0.8) {
          pixelRatio = Math.max(0.8, pixelRatio - 0.15);
          renderer.setPixelRatio(pixelRatio);
        }
        frameSampleStart = time;
        frameSampleCount = 0;
      }
    } else {
      frameSampleStart = 0;
      frameSampleCount = 0;
    }

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setSize(width || 1, height || 1, false);
      camera.aspect = (width || 1) / (height || 1);
      camera.updateProjectionMatrix();
      lastWidth = width;
      lastHeight = height;
    }
    renderer.render(scene, camera);
  }

  return { draw, setPracticeScenario,
    vehicles: () => [...fleet.filter(isActiveVehicle), ...[scripted, fixedActor].filter(Boolean)] };
}
