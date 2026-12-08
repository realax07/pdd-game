import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { alongPath, bankSegments, blocks, bridgeDecks, districtBounds, landmarks, makePath, parks, perimeter, residentialAccesses, residentialRoutes, riverBanks, riverDistance, riverOutline,
  roadHeight, roundaboutOrigin, sidewalkHeight, sidewalkWidth, surfaceAt, tramRoute, tramStops, urbanBuildings } from '../game/district.mjs';
import { cityDressing } from './landscape-layout.mjs';
import { project } from '../game/simulation.mjs';
import { roundaboutLayout } from '../game/priority-driving.mjs';
import { controlledCrossingLine, tram, tramStopZone } from '../game/crossing-driving.mjs';
import { lessonJunctionSignals } from '../game/scene-layout.mjs';
import { controlledJunctions, junctionTemplate } from '../game/junction-control.mjs';
import { siteApproaches, siteTypes } from '../game/road-sites.mjs';
import { trafficPose } from '../game/traffic.mjs';
import { markingStrip, roadMarkings } from '../game/road-markings.mjs';
import { busLaneCenter, busLanes } from '../game/bus-lanes.mjs';
import { buildRoadPolygons } from '../server/road-geometry.mjs';

const roadPolygons = buildRoadPolygons();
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

export function makeUrbanBuildings() {
  const skyline = new THREE.Scene();
  for (const [index, [name, { floors, colors, shape }]] of Object.entries(urbanBuildings).entries()) {
    const glass = shape === 'office';
    const skin = facade(colors, seeded(8014 + index), floors, true);
    const ctx = skin.map.image.getContext('2d');
    ctx.fillStyle = glass ? '#53636a' : '#686763';
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = colors[1];
    ctx.fillRect(0, 10, 8, 10);
    ctx.fillStyle = colors[1];
    if (shape === 'panel') for (const x of [3, 80, 166, 249]) ctx.fillRect(x, 22, 6, 472);
    if (shape === 'masonry') for (const y of [42, 426]) ctx.fillRect(8, y, 248, 5);

    const parts = [];
    const add = (width, height, depth, y, { x = 0, z = 0, wall = false, accent = false } = {}) => {
      const piece = new THREE.BoxGeometry(width, height, depth).translate(x, y + height / 2, z);
      const uv = piece.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4);
        if (!wall || face === 2 || face === 3) uv.setXY(i, 0.015, accent ? 0.971 : 0.992);
        else uv.setY(i, y + uv.getY(i) * height);
      }
      parts.push(piece);
    };
    const stepped = shape === 'tower' || glass;
    const wallHeight = stepped ? 0.85 : 0.955;
    add(1, wallHeight, 1, 0, { wall: true });
    add(1, 0.012, 1, wallHeight, { accent: true });
    if (stepped) add(glass ? 0.65 : 0.78, 0.105, glass ? 0.82 : 0.72, wallHeight + 0.012, { x: 0.04, wall: true });
    add(glass ? 0.32 : 0.5, 0.033, 0.42, 0.967, { x: -0.07, z: 0.08 });
    const mesh = new THREE.Mesh(mergeGeometries(parts), skin);
    mesh.name = name;
    skyline.add(mesh);
  }
  return skyline;
}

const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 22).rotateZ(Math.PI / 2);
const rim = new THREE.CylinderGeometry(0.232, 0.232, 0.254, 18).rotateZ(Math.PI / 2);
const tire = material(0x222429);
const silver = new THREE.MeshStandardMaterial({ color: 0xbac2c6, metalness: 0.63, roughness: 0.31 });

function lamp(color, emissive = color, intensity = 0.55) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.32 });
}

function transitVehicle(type) {
  const school = type === 'schoolbus';
  const bus = type === 'bus' || school;
  const group = new THREE.Group();
  const length = bus ? 11.8 : 12.6;
  const width = bus ? 2.51 : 2.62;
  const accent = school ? 0xb7722b : bus ? 0x22727f : 0x9d333d;
  const shell = school ? 0xe9b238 : bus ? 0xc4d3ca : 0xd0cdc0;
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
        if (bus || z !== tramStopZone.door) {
          box(group, 0.044, 2.08, 1.13, x - 0.018, 1.52, z, 0x425257);
          for (const offset of [-0.26, 0.26]) box(group, 0.052, 1.31, 0.41, x - 0.025, 1.68, z + offset, dark);
        } else {
          box(group, 0.052, 2.16, 1.2, x - 0.061, 1.52, z, 0x233440);
          box(group, 0.31, 0.083, 1.18, x - 0.10, 0.51, z, 0x99938c);
          for (const [index, offset] of [-0.28, 0.28].entries()) {
            const door = new THREE.Group();
            door.name = `TramDoor${index}`;
            door.position.z = z + offset;
            box(door, 0.046, 2.08, 0.56, x - 0.113, 1.52, 0, 0x53646a);
            box(door, 0.048, 1.26, 0.42, x - 0.125, 1.68, 0, dark);
            group.add(door);
          }
        }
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
    ctx.fillText(school ? 'ШКОЛЬНЫЙ' : bus ? '24  РЫНОК' : '3  ВОКЗАЛ', w / 2, h / 2, w - 15);
  });
  const display = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: destination }));
  display.scale.set(1.62, 0.23, 1);
  display.position.set(0, 2.87, end + 0.048);
  if (!bus) {
    const warning = canvasTexture(360, 48, (ctx, w, h) => {
      ctx.fillStyle = '#211a12'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffcb68'; ctx.font = 'bold 37px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('ВНИМАНИЕ, ПАССАЖИР!', w / 2, h / 2, w - 14);
    });
    const indicator = new THREE.Group();
    indicator.name = 'PassengerDisplay';
    const sign = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: warning }));
    sign.scale.set(2.24, 0.30, 1);
    sign.position.set(0, 2.91, -end - 0.05);
    sign.rotation.y = Math.PI;
    const sideSign = sign.clone();
    sideSign.position.set(-width / 2 - 0.045, 2.92, tramStopZone.door);
    sideSign.rotation.y = -Math.PI / 2;
    indicator.add(sign, sideSign);
    group.add(indicator);
  }
  if (school) {
    const sign = canvasTexture(96, 96, (ctx, w, h) => {
      ctx.fillStyle = '#b92d32'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f9d843'; ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#212b32'; ctx.strokeStyle = '#212b32'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (const [x, y, height] of [[35, 29, 34], [62, 37, 25]]) {
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x, y + 9); ctx.lineTo(x - 3, y + height);
        ctx.lineTo(x + 7, y + height + 12); ctx.moveTo(x - 3, y + height);
        ctx.lineTo(x - 12, y + height + 9); ctx.moveTo(x, y + 13);
        ctx.lineTo(x + 12, y + 18); ctx.moveTo(x, y + 13); ctx.lineTo(x - 9, y + 20); ctx.stroke();
      }
    });
    const plate = new THREE.MeshBasicMaterial({ map: sign });
    for (const direction of [-1, 1]) {
      const plaque = new THREE.Mesh(plane, plate);
      plaque.scale.setScalar(direction === -1 ? 0.48 : 0.29);
      plaque.position.set(direction === -1 ? 0.71 : -0.83, 1.65, direction * (end + 0.048));
      plaque.rotation.y = direction === -1 ? Math.PI : 0;
      group.add(plaque);
    }
  }
  group.add(display);
  return group;
}

function human() {
  const person = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.129, 12, 10), material(0xba815d));
  head.position.y = 1.58;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.32, 5, 10), material(0xec9c52));
  body.name = 'Jacket';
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
    const arm = new THREE.Group();
    arm.name = 'Sleeve' + (side > 0 ? 1 : 0);
    arm.position.set(side * 0.189, 1.36, 0);
    arm.rotation.z = side * 0.13;
    box(arm, 0.085, 0.43, 0.092, 0, -0.21, 0, 0xdb8249).name = 'SleeveMesh';
    person.add(arm);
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
  return mesh;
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
  pavedArea(parent, roadPolygons.asphalt, roadHeight, road).name = 'Asphalt';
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
  for (const { parking } of residentialRoutes) {
    const addLine = (corners) => {
      const start = vertices.length / 3;
      for (const [side, along] of corners) {
        const { x, z } = project(parking, side, along);
        vertices.push(x, roadHeight + 0.012, z);
      }
      faces.push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    const width = 1.35;
    const length = 3.2;
    const stripe = 0.12;
    addLine([[width, -length], [width + stripe, -length], [width + stripe, length], [width, length]]);
    for (const end of [-length, length]) {
      addLine([[-width, end], [width, end], [width, end + stripe], [-width, end + stripe]]);
    }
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

function riverScenery(city) {
  const water = new THREE.MeshStandardMaterial({ color: 0x4e839a, roughness: 0.32, metalness: 0.12, side: THREE.DoubleSide });
  const stone = new THREE.MeshStandardMaterial({ color: 0xb8ab96, roughness: 0.91, side: THREE.DoubleSide });
  polygon(city, riverOutline, -0.022, water);
  riverBanks.forEach((bank, index) => {
    const inland = index ? 1 : -1;
    polygon(city, [...bank, ...bank.toReversed().map(({ x, z }) => ({ x: x + inland * 5.5, z }))], 0.005, stone);
  });
  const bankRuns = [];
  for (const [a, b] of bankSegments()) {
    const previous = bankRuns.at(-1)?.at(-1);
    if (previous && Math.hypot(a.x - previous.x, a.z - previous.z) < 0.001) bankRuns.at(-1).push(b);
    else bankRuns.push([a, b]);
  }
  for (const run of bankRuns) continuousRail(city, run, true);
  for (const { street, points } of bridgeDecks()) {
    for (const side of [-1, 1]) {
      const offset = side * (street.half + sidewalkWidth - 0.08);
      const edge = points.map((p) => project(p, offset, 0));
      continuousRail(city, edge, false);
    }
  }
}

function continuousRail(parent, points, onBank) {
  const path = makePath(points);
  function ribbon(width, bottom, top, color) {
    const rim = (side) => path.points.map((point, index) => {
      const before = path.spans[Math.max(0, index - 1)].yaw;
      const after = path.spans[Math.min(index, path.spans.length - 1)].yaw;
      const scale = side * width / (2 * (1 + Math.cos(after - before)));
      return { x: point.x - scale * (Math.cos(before) + Math.cos(after)),
        z: point.z + scale * (Math.sin(before) + Math.sin(after)) };
    });
    const outline = [...rim(1), ...rim(-1).reverse()];
    const ring = [...outline, outline[0]].map(({ x, z }) => [x, z]);
    const cladding = new THREE.MeshStandardMaterial({ color, roughness: 0.87, side: THREE.DoubleSide });
    polygon(parent, outline, top, cladding);
    curbFaces(parent, [[ring]], bottom, top, cladding);
  }
  ribbon(onBank ? 0.32 : 0.42, onBank ? 0.005 : -0.23, onBank ? 0.315 : 0.075, onBank ? 0x83796b : 0x7a807c);
  for (const y of [0.53, 0.95]) ribbon(0.065, y - 0.03, y + 0.03, 0x405758);
  for (let distance = 0.7; distance < path.length; distance += 3.7) {
    const { x, z } = alongPath(path, distance);
    box(parent, 0.113, 1, 0.113, x, 0.55, z, 0x405758);
  }
}

function segment(parent, a, b, width, height, y, color, shadows = false) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const beam = box(parent, width, height, Math.hypot(dx, dz) + 0.05, (a.x + b.x) / 2, y, (a.z + b.z) / 2, color, shadows);
  beam.rotation.y = Math.atan2(dx, dz);
  return beam;
}

function rail(parent, a, b, postColor) {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  for (const y of [0.45, 0.96]) segment(parent, a, b, 0.065, 0.064, y, postColor);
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

function batchCityMeshes(root) {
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
    if (Array.isArray(first.material)) continue;
    const pieces = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
    const geometry = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    const instances = new THREE.Mesh(geometry, first.material);
    instances.castShadow = first.castShadow;
    instances.receiveShadow = first.receiveShadow;
    meshes.forEach((mesh) => mesh.removeFromParent());
    root.add(instances);
  }
}

function pillar(parent, x, z, top, bottom, height, y, color, sides = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, sides), material(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = height > 2;
  parent.add(mesh);
}

function fountain(parent, z, radius, golden = false) {
  pillar(parent, 0, z, radius, radius, 0.26, 0.16, 0xa69c8b, 32);
  disk(parent, 0, z, radius - 0.32, 0.299, 0x538894);
  pillar(parent, 0, z, radius * 0.24, radius * 0.39, 0.82, 0.57, golden ? 0xc39443 : 0xb4a995);
  disk(parent, 0, z, radius * 0.24, 1.0, 0x82adb9);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const x = Math.sin(angle) * radius * 0.67;
    const dz = Math.cos(angle) * radius * 0.67;
    const spray = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.39, z + dz),
      new THREE.Vector3(x * 0.68, golden ? 3.5 : 2.25, z + dz * 0.68), new THREE.Vector3(x * 0.25, 0.95, z + dz * 0.25));
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(spray, 8, 0.035, 4, false), material(0xa0cad3)));
    if (golden) {
      pillar(parent, x, z + dz, 0.21, 0.46, 0.62, 0.6, 0xc39443, 10);
      const figure = human();
      figure.position.set(x, 0.91, z + dz);
      figure.rotation.y = angle + Math.PI;
      figure.traverse((node) => { if (node.isMesh) node.material = material(0xcd9e46); });
      parent.add(figure);
    }
  }
}

function garden(parent, width, depth) {
  const stone = 0xc2b39a;
  const clear = 8;
  flat(parent, width, depth, 0, 0, 0.036, 0x849661);
  flat(parent, clear, clear, 0, 0, 0.041, stone);
  for (const side of [-1, 1]) {
    const spanX = (width - clear) / 2 - 0.5;
    const spanZ = (depth - clear) / 2 - 0.5;
    flat(parent, spanX, 2.8, side * (clear / 2 + spanX / 2), 0, 0.041, stone);
    flat(parent, 2.8, spanZ, 0, side * (clear / 2 + spanZ / 2), 0.041, stone);
  }
}

function historicTower(parent, x, z, height, color) {
  box(parent, 2.75, height, 2.75, x, height / 2, z, color, true);
  box(parent, 3.1, 0.55, 3.1, x, height - 0.24, z, 0xba8c76);
  pillar(parent, x, z, 0, 2.18, height * 0.56, height * 1.28, 0x455f52, 4);
}

function cathedralDome(parent, x, y, z, color) {
  const form = new THREE.LatheGeometry([[0, 0], [0.72, 0], [1.17, 0.55], [1.24, 1.1], [0.76, 1.8],
    [0.30, 2.36], [0.055, 2.81]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
  const dome = new THREE.Mesh(form, material(color));
  dome.position.set(x, y, z);
  dome.castShadow = true;
  parent.add(dome);
  box(parent, 0.05, 0.65, 0.05, x, y + 3.08, z, 0xbd9e61);
  box(parent, 0.42, 0.06, 0.06, x, y + 3.17, z, 0xbd9e61);
}

function moscowLandmark(parent, site, props) {
  const { width, depth, id } = site;
  const frame = new THREE.Group();
  frame.position.set(site.x, 0, site.z);
  frame.rotation.y = site.yaw;
  const red = 0x913e36;
  const stone = 0xd7c6a1;
  flat(frame, width, depth, 0, 0, 0.036, 0xb7a793);
  switch (id) {
    case 'kremlin': {
      box(frame, 22, 3.3, 0.95, 0, 1.65, -6, red, true);
      for (const x of [-11, 0, 11]) historicTower(frame, x, -6, x === 0 ? 8.2 : 5.5, red);
      for (let x = -9; x < 10; x += 1.2) if (Math.abs(x) > 1.9) box(frame, 0.54, 0.53, 0.92, x, 3.56, -6, red);
      box(frame, 9.2, 4.7, 6.7, -3, 2.4, 4, red, true);
      box(frame, 9.4, 0.55, 6.9, -3, 4.65, 4, stone);
      pillar(frame, -3, 4, 0.94, 1.12, 2.4, 6.0, stone, 8);
      cathedralDome(frame, -3, 7.1, 4, 0x58775b);
      for (const [j, [x, z]] of [[-6, 1.8], [0, 1.8], [-6, 6.2], [0, 6.2]].entries()) {
        pillar(frame, x, z, 0.76, 0.85, 1.2, 5.4, stone, 8);
        cathedralDome(frame, x, 6.0, z, [0xc9974b, 0x537597, 0x9a5145, 0x66855e][j]);
      }
      break;
    }
    case 'city':
      for (const [x, z, w, d, h] of [[-10, -8, 9, 10, 41], [4, -9, 8, 11, 68], [12, 5, 7, 9, 49], [-7, 6, 11, 9, 32]]) {
        box(frame, w, h, d, x, h / 2, z, 0x527985, true);
        for (let y = 3; y < h - 0.8; y += 2.7) box(frame, w + 0.09, 0.12, d + 0.09, x, y, z, 0x9fbbbd);
        box(frame, w - 1, 3, d - 1, x, h + 1.5, z, 0x435d66);
      }
      break;
    case 'luzhniki': {
      pillar(frame, 0, 0, 1, 1, 3.5, 1.75, 0xadaba2, 44);
      frame.children.at(-1).scale.set(17, 1, 11.5);
      const rim = new THREE.Mesh(new THREE.RingGeometry(0.73, 1, 56), material(0xc1b8a6));
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = 4.05;
      rim.scale.set(17.3, 12.2, 1);
      frame.add(rim);
      flat(frame, 20, 13.5, 0, 0, 3.56, 0x617d52);
      flat(frame, 0.12, 12.8, 0, 0, 3.57, 0xe1dfcf);
      break;
    }
    case 'ostankino':
      pillar(frame, 0, 0, 1.39, 3.8, 15.5, 7.75, 0x9c9b92);
      pillar(frame, 0, 0, 0.62, 1.38, 57, 44, 0xb8b7b0);
      pillar(frame, 0, 0, 1.58, 1.45, 5.0, 52.5, 0x4f6977);
      for (let j = 0; j < 8; j++) pillar(frame, 0, 0, 0.26, 0.36, 3.9, 73.5 + j * 3.9, j % 2 ? 0xe4e1cf : 0xaf544f, 10);
      break;
    case 'vdnh':
      for (const x of [-5.5, -3.4, 3.4, 5.5]) pillar(frame, x, -13, 0.46, 0.58, 6.1, 3.05, stone, 10);
      box(frame, 13, 1.45, 3.1, 0, 6.55, -13, stone, true);
      pillar(frame, 0, -13, 0.03, 0.48, 3.5, 8.8, 0xbc9848, 10);
      fountain(frame, 7.5, 4.9, true);
      break;
    case 'tsaritsyno':
      box(frame, 15.2, 5.7, 7.0, 0, 2.85, -2.2, red, true);
      box(frame, 15, 0.27, 7.2, 0, 4.95, -2.2, stone);
      for (const x of [-7.5, 0, 7.5]) historicTower(frame, x, -2.2, x === 0 ? 8.4 : 6.8, red);
      break;
    case 'poklonnaya':
      props.push({ ...site, model: 'Obelisk', width: 5.5, depth: 5.5, height: 32, y: 0.75 });
      box(frame, 8, 0.72, 8, 0, 0.39, 0, stone);
      for (const x of [-11, 11]) {
        flat(frame, 5, 18, x, 3.5, 0.131, 0x708f99);
        box(frame, 5.6, 0.12, 18.6, x, 0.065, 3.5, stone);
      }
      break;
    default:
      garden(frame, width, depth);
      if (id === 'gorky') fountain(frame, 0, 4.5);
      break;
  }
  cityLabel(frame, site.title.toUpperCase(), 0, 1.5, depth * 0.42, 0, Math.min(12.5, width * 0.46));
  parent.add(frame);
}

export function buildCity(scene) {
  const city = new THREE.Group();
  const random = seeded(2483);
  const skin = new Map();
  const colors = {
    brick: ['#aa8775', '#725342'], tower: ['#aeb2a5', '#858b80'], house: ['#ceba9e', '#9b836c'],
    market: ['#ccbc9e', '#606d61'], school: ['#bfab85', '#7e785d'], depot: ['#888f87', '#686c67'],
    station: ['#c5aa8e', '#786d61'], library: ['#b3a594', '#78675a'],
  };
  const { minX, maxX, minZ, maxZ } = districtBounds;
  flat(city, maxX - minX + 460, maxZ - minZ + 460, (minX + maxX) / 2, (minZ + maxZ) / 2, -0.035, 0x71815b);
  riverScenery(city);
  perimeter.forEach((a, index) => {
    const b = perimeter[(index + 1) % perimeter.length];
    const count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 28);
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    for (let j = 0; j < count; j++) {
      if ([j, j + 0.5, j + 1].every((sample) => riverDistance(at(sample / count)) > 1)) rail(city, at(j / count), at((j + 1) / count), 0x777267);
    }
  });
  roadway(city, random);
  busLaneEquipment(city);
  tramway(city);
  for (const { origin, access, boundary } of residentialAccesses.filter(({ kind }) => kind === 'residentialExit')) {
    roadSign(city, origin, access.half + 0.8, boundary, 'residential-end');
    roadSign(city, { ...origin, yaw: origin.yaw + Math.PI }, access.half + 0.8, -boundary, 'residential');
  }
  decorateRoundabout(city, roundaboutOrigin);
  const { props, lamps, importedBuildings } = cityDressing(random);
  props.push({ x: roundaboutOrigin.x - 1.5, z: roundaboutOrigin.z + 0.8, yaw: 0.24, y: 0.32,
    model: 'BirchBroad', width: 5.2, depth: 5.1, height: 7.3 });
  for (const config of blocks) {
    if (importedBuildings.has(config)) continue;
    const floors = Math.max(1, Math.round(config.height / 3.05));
    const key = `${config.type}-${floors}`;
    if (!skin.has(key)) skin.set(key, facade(colors[config.type], random, floors, ['market', 'school', 'station'].includes(config.type)));
    cityBlock(city, config, skin.get(key));
  }
  for (const [index, park] of parks.entries()) {
    const group = new THREE.Group();
    group.position.set(park.x, 0, park.z);
    group.rotation.y = park.yaw;
    garden(group, park.width, park.depth);
    if (index % 3 === 0) fountain(group, 0, 2.9);
    if (index % 3 === 1) {
      box(group, 2.4, 0.64, 2.4, 0, 0.39, 0, 0xb2a392);
      props.push({ ...park, model: 'Obelisk', width: 1.65, depth: 1.65, height: 4, y: 0.72 });
    }
    for (const x of [-6.1, 6.1]) {
      box(group, 2.1, 0.09, 0.55, x, 0.48, 3.25, 0x6e503d);
      box(group, 2.1, 0.32, 0.07, x, 0.73, 3.52, 0x785b45);
      for (const leg of [-0.75, 0.75]) box(group, 0.09, 0.48, 0.51, x + leg, 0.27, 3.25, 0x4b5150);
    }
    city.add(group);
  }
  for (const site of landmarks) moscowLandmark(city, site, props);
  for (const { base, head, height } of lamps) {
    box(city, 0.105, height, 0.105, base.x, height / 2 + 0.08, base.z, 0x59635d);
    segment(city, base, head, 0.075, 0.08, height, 0x59635d);
    box(city, 0.4, 0.12, 0.21, head.x, height - 0.03, head.z, 0x434c49);
  }
  batchCityMeshes(city);
  scene.add(city);
  return props;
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
    } else if (kind === 'rail-distance') {
      ctx.fillStyle = '#fcf8ed'; ctx.fillRect(2, 2, 188, 188);
      ctx.strokeStyle = '#30302e'; ctx.lineWidth = 6; ctx.strokeRect(7, 9, 178, 174);
      ctx.fillStyle = '#282828'; ctx.font = 'bold 68px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('25 м', 96, 96);
    } else if (kind === 'rail-gated' || kind === 'rail-open') {
      for (const [top, bottom, left, color] of [[12, 164, 6, '#bd303a'], [38, 150, 30, '#fcf8ed']]) {
        ctx.beginPath(); ctx.moveTo(96, top); ctx.lineTo(192 - left, bottom); ctx.lineTo(left, bottom); ctx.closePath();
        ctx.fillStyle = color; ctx.fill();
      }
      ctx.fillStyle = '#30302e';
      if (kind === 'rail-gated') {
        for (const x of [70, 95, 120]) ctx.fillRect(x, 105, 5, 37);
        for (const y of [111, 130]) ctx.fillRect(61, y, 70, 5);
      } else {
        ctx.fillRect(72, 112, 53, 16); ctx.fillRect(100, 91, 20, 25); ctx.fillRect(75, 102, 9, 14);
        for (const x of [82, 105, 119]) { ctx.beginPath(); ctx.arc(x, 132, 6, 0, Math.PI * 2); ctx.fill(); }
      }
    } else if (kind === 'bus-lane') {
      ctx.fillStyle = '#f8f6ee'; ctx.fillRect(2, 2, 188, 188);
      ctx.fillStyle = '#245993'; ctx.fillRect(7, 7, 178, 178);
      ctx.fillStyle = '#f8f6ee';
      ctx.beginPath(); ctx.moveTo(96, 20); ctx.lineTo(67, 55); ctx.lineTo(87, 55); ctx.lineTo(87, 83);
      ctx.lineTo(105, 83); ctx.lineTo(105, 55); ctx.lineTo(125, 55); ctx.closePath(); ctx.fill();
      ctx.fillRect(36, 97, 119, 49);
      for (const x of [57, 134]) roundBusWheel(x, 148);
      ctx.fillStyle = '#245993';
      for (const x of [43, 69, 95, 121]) ctx.fillRect(x, 105, 22, 18);
      function roundBusWheel(x, y) {
        ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'bus-stop' || kind === 'tram-stop') {
      ctx.fillStyle = '#f8f6ee'; ctx.fillRect(21, 6, 150, 180);
      ctx.fillStyle = '#245993'; ctx.fillRect(26, 11, 140, 170);
      ctx.fillStyle = '#f8f6ee'; ctx.fillRect(44, 28, 104, 100);
      ctx.fillStyle = '#283537'; ctx.fillRect(54, 55, 84, 40);
      for (const x of [70, 121]) {
        ctx.beginPath(); ctx.arc(x, 99, 8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#f8f6ee';
      for (const x of [60, 80, 101, 122]) ctx.fillRect(x, 61, 12, 16);
      if (kind === 'tram-stop') {
        ctx.strokeStyle = '#283537'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(84, 55); ctx.lineTo(107, 39); ctx.lineTo(71, 37); ctx.stroke();
        ctx.fillStyle = '#f8f6ee'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('ТРАМВАЙ', 96, 155, 124);
      }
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
  } else if (kind === 'rail-gated' || kind === 'rail-open') {
    backing.moveTo(0, 0.438); backing.lineTo(0.468, -0.354); backing.lineTo(-0.468, -0.354); backing.closePath();
  } else if (kind === 'crossing' || kind === 'bus-lane' || kind.endsWith('-stop') || kind.startsWith('residential')) {
    const h = kind.startsWith('residential') ? 0.382 : 0.467;
    const w = kind.endsWith('-stop') ? 0.4 : 0.467;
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
    const distance = plate === 'rail-distance';
    box(frame, 0.91, distance ? 0.36 : 0.76, 0.024, 0, 1.71, -0.012, 0x949d9a);
    const under = new THREE.Mesh(plane, signMap(plate));
    under.scale.set(distance ? 0.91 : 1, distance ? 0.36 : 1, 1);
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

function trafficSignal(parent, origin, along, overhead = false, withArrow = false, side = 7.5) {
  const { x, z } = project(origin, side, along);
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
    return bulb;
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

function markStop(parent, origin, along, half = 7.3) {
  const line = project(origin, half / 2, along);
  flat(parent, half - 0.44, 0.38, line.x, line.z, 0.049, 0xf5eedc).rotateZ(origin.yaw);
}

function decorateRoundabout(parent, origin) {
  const { inner, outer } = roundaboutLayout;
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner + 0.3, inner + 0.45, 100), material(0xe6e5d9));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(origin.x, roadHeight + 0.013, origin.z);
  parent.add(ring);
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

function tramway(parent) {
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0xaaaeb0, roughness: 0.53, metalness: 0.39, side: THREE.DoubleSide });
  const track = [];
  const faces = [];
  const samples = Math.ceil(tramRoute.length / 1.2);
  for (const rail of [-0.76, 0.76]) {
    for (let i = 0; i <= samples; i++) {
      const pose = trafficPose(tramRoute, (i / samples) * tramRoute.length, 1, tram.lane);
      const next = track.length / 3;
      for (const side of [rail - 0.047, rail + 0.047]) {
        const { x, z } = project(pose, side, 0);
        track.push(x, roadHeight + 0.008, z);
      }
      if (i) faces.push(next - 2, next - 1, next + 1, next - 2, next + 1, next);
    }
  }
  groundMesh(parent, track, faces, railMaterial);

  for (const site of tramStops) {
    const [{ origin }] = siteApproaches(site);
    roadSign(parent, origin, site.street.half + 0.95, 4.5, 'tram-stop');
    if (site.platform) {
      const { near, far, halfLength } = site.platform;
      const height = sidewalkHeight - roadHeight + 0.006;
      const center = project(origin, (near + far) / 2, 0);
      box(parent, far - near, height, halfLength * 2, center.x, roadHeight + height / 2, center.z, 0xbeb9ac).rotation.y = origin.yaw;
      const strip = project(origin, near + 0.31, 0);
      box(parent, 0.23, 0.012, halfLength * 2 - 0.65, strip.x, sidewalkHeight + 0.009, strip.z, 0xc8a245).rotation.y = origin.yaw;
    }
    if (!site.marked) continue;
    for (const edge of [tramStopZone.start, tramStopZone.end]) {
      const nearRail = tram.lane + 0.76;
      const curb = site.street.half - 0.04;
      const segments = Math.ceil((curb - nearRail) / 0.57);
      const point = (index) => project(origin, nearRail + (curb - nearRail) * index / segments,
        edge + (index % 2 ? Math.sign(edge) * 0.26 : 0));
      for (let i = 0; i < segments; i++) segment(parent, point(i), point(i + 1), 0.14, 0.004, roadHeight + 0.013, 0xebbd48);
    }
  }
}

function busLaneEquipment(parent) {
  for (const { origin, street, start } of busLanes) {
    roadSign(parent, origin, street.half + 0.82, start, 'bus-lane');
    for (const at of [start + 8, start + 31]) {
      const peak = project(origin, busLaneCenter, at + 1.6);
      for (const side of [-0.77, 0.77]) {
        segment(parent, project(origin, busLaneCenter + side, at - 1.6), peak, 0.22, 0.004, roadHeight + 0.015, 0xe4e0d3);
      }
      segment(parent, project(origin, busLaneCenter - 0.46, at - 0.42), project(origin, busLaneCenter + 0.46, at - 0.42),
        0.21, 0.004, roadHeight + 0.016, 0xe4e0d3);
    }
  }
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

function railway(parent, origin, controlled) {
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
    box(frame, 0.08, 2.67, 0.082, x, 1.37, z - direction * 1.02, silver);
    const cross = new THREE.Group();
    cross.position.set(x, 2.41, z - direction * 1.02);
    for (const rotation of [-0.54, 0.54]) {
      box(cross, 0.91, 0.172, 0.05, 0, 0, 0, 0xb93b40).rotation.z = rotation;
      box(cross, 0.84, 0.09, 0.054, 0, 0, 0.002 * direction, 0xf2efe4).rotation.z = rotation;
    }
    if (!controlled) { frame.add(cross); continue; }
    box(frame, 0.33, 1.14, 0.34, x, 0.57, z, 0xb24d43);
    box(frame, 0.68, 0.41, 0.19, x, 1.82, z - direction * 1.04, 0x292824);
    for (const dx of [-0.16, 0.16]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.092, 11, 9), lamp(0xf45541, 0xff3e25, 2));
      lens.scale.z = 0.37;
      lens.position.set(x + dx, 1.85, z - direction * 1.14);
      frame.add(lens);
      controls.push(lens);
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
  gates.forEach(({ gate }, i) => { gate.name = 'RailGate' + i; });
  controls.forEach((light, i) => { light.name = 'RailSignal' + i; });
  train.name = 'Train';
}

export function makeTransit(model) {
  const root = transitVehicle(model);
  const { brakeLeft, brakeRight, blinkers, headlights, wheels } = root.userData;
  brakeLeft.name = 'BrakeLeft';
  brakeRight.name = 'BrakeRight';
  wheels.forEach(({ parts, front }, index) => { parts.name = (front ? 'FrontWheel' : 'Wheel') + index; });
  let index = 0;
  root.traverse((node) => {
    if (!node.isMesh) return;
    if (blinkers.left.includes(node.material)) node.name = 'LeftSignal' + index++;
    if (blinkers.right.includes(node.material)) node.name = 'RightSignal' + index++;
    if (headlights.includes(node.material)) node.name = 'Headlight' + index++;
  });
  return root;
}

export function makeActorTemplates() {
  const interior = driverCabin();
  interior.name = 'Interior';
  const pedestrian = human();
  pedestrian.name = 'Pedestrian';
  pedestrian.userData.limbs.forEach((limb, i) => { limb.name = 'Leg' + i; });
  const cane = new THREE.Group();
  cane.name = 'WhiteCane';
  cane.position.set(-0.226, 0.94, 0.045);
  cane.rotation.x = -0.71;
  box(cane, 0.042, 1.16, 0.042, 0, -0.58, 0, 0xf8f8f2);
  box(cane, 0.043, 0.119, 0.043, 0, -1.109, 0, 0xcb3b3d);
  pedestrian.add(cane);
  return [interior, pedestrian];
}

export function makeScenery(scenario, variant) {
  const origin = { x: 0, z: 0, yaw: 0 };
  const ephemeral = new THREE.Group();
  let bulbs = [];
  let exitBulbs = [];
  if (lessonJunctionSignals.has(scenario.id)) {
    const arrow = scenario.id === 'arrow-right';
    bulbs = trafficSignal(ephemeral, origin, -8.6, false, arrow);
    if (scenario.id !== 'second-light') bulbs = [...bulbs, ...trafficSignal(ephemeral, origin, 9.7, true, arrow)];
    markStop(ephemeral, origin, -8.4);
  }
  if (scenario.id === 'second-light') {
    exitBulbs = trafficSignal(ephemeral, origin, 7.65, true);
    markStop(ephemeral, origin, 7.6);
  }
  if (scenario.id === 'pedestrian-green') {
    bulbs = trafficSignal(ephemeral, origin, controlledCrossingLine);
    markStop(ephemeral, origin, controlledCrossingLine);
  }
  if (['traffic-officer', 'officer-raised'].includes(scenario.id)) {
    const officer = officerModel();
    officer.name = 'Officer';
    officer.userData.arms.forEach((arm, i) => { arm.name = 'Arm' + i; });
    const p = project(origin, -0.18, 1.18);
    officer.position.set(p.x, 0.04, p.z);
    ephemeral.add(officer);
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
  if (scenario.id === 'speed') {
    roadSign(ephemeral, origin, 7.8, -18, 'speed', variant.speedLimit);
    roadSign(ephemeral, origin, 7.8, 18, 'end');
  }
  if (scenario.id === 'smooth-slowdown') {
    roadSign(ephemeral, origin, 7.8, -3, 'speed', 20);
    roadSign(ephemeral, origin, 7.8, 14, 'end');
  }
  if (scenario.id === 'stop') {
    roadSign(ephemeral, origin, 7.8, -15, variant.stopSign);
    roadSign(ephemeral, origin, 7.8, 9, 'end');
  }
  if (['residential-speed', 'residential-pedestrian'].includes(scenario.id)) {
    roadSign(ephemeral, origin, 7.8, -18, 'residential');
    roadSign(ephemeral, origin, 7.8, 18, 'residential-end');
  }
  if (['pedestrian', 'crossing-occlusion', 'parking-crossing', 'pedestrian-green', 'crosswalk-queue'].includes(scenario.id)) {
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
  bulbs.forEach((bulb, i) => { bulb.name = 'MainSignal' + i; });
  exitBulbs.forEach((bulb, i) => { bulb.name = 'ExitSignal' + i; });
  return ephemeral;
}

export function makeSiteTemplates(limits) {
  const origin = { x: 0, z: 0, yaw: 0 };
  const reverse = { ...origin, yaw: Math.PI };
  const templates = Object.fromEntries(Object.keys(siteTypes).map((id) => [id, new THREE.Group()]));
  const { zebra, signalCrossing, gatedRail, openRail } = templates;
  for (const root of [zebra, signalCrossing]) {
    crossing(root, origin);
    for (const approach of [origin, reverse]) roadSign(root, approach, 7.83, -2.35, 'crossing');
  }
  for (const [direction, approach] of [origin, reverse].entries()) {
    const lights = trafficSignal(signalCrossing, approach, controlledCrossingLine);
    lights.forEach((mesh, index) => { mesh.name = 'MainSignal' + (direction * 3 + index); });
    markStop(signalCrossing, approach, controlledCrossingLine);
  }
  for (const [root, controlled] of [[gatedRail, true], [openRail, false]]) {
    railway(root, origin, controlled);
    for (const approach of [origin, reverse]) {
      roadSign(root, approach, 8.02, -27, controlled ? 'rail-gated' : 'rail-open', null, 'rail-distance');
      if (controlled) markStop(root, approach, -9);
    }
  }
  busStop(templates.busStop, origin);
  delete templates.speedZone;
  delete templates.signalJunction;
  const hatching = new THREE.Group();
  junctionBox(hatching, origin);
  hatching.scale.set(1.2, 1, 1.2);
  templates.junctionBox = hatching;
  for (const site of controlledJunctions) {
    for (const approach of site.approaches) {
      const { half, sign } = approach;
      const name = junctionTemplate(approach).slice('Site_'.length);
      if (templates[name]) continue;
      const equipment = new THREE.Group();
      const bulbs = trafficSignal(equipment, origin, 0, half >= 6.4, false, half + 0.7);
      bulbs.forEach((lamp, index) => { lamp.name = 'MainSignal' + index; });
      markStop(equipment, origin, 0, half);
      if (sign) roadSign(equipment, origin, half + 0.7, -1.65, sign);
      templates[name] = equipment;
    }
  }
  for (const limit of limits) {
    const group = new THREE.Group();
    roadSign(group, origin, 7.85, -18, 'speed', limit);
    roadSign(group, origin, 7.85, 18, 'end');
    templates['speedZone' + limit] = group;
  }
  return Object.entries(templates).map(([id, group]) => { group.name = 'Site_' + id; return group; });
}

export function makeObstacle() {
  const obstacle = new THREE.Group();
  obstacle.name = 'RoadBarrier';
  box(obstacle, 2.4, 0.32, 0.42, 0, 0.84, 0, 0xd35c32);
  for (const side of [-1, 1]) {
    box(obstacle, 0.105, 0.82, 0.14, side * 0.93, 0.45, 0, 0x3c4340);
    box(obstacle, 0.19, 0.095, 0.9, side * 0.93, 0.055, 0, 0x3c4340);
  }
  for (const offset of [-0.8, -0.27, 0.27, 0.8]) {
    for (const face of [-1, 1]) {
      box(obstacle, 0.25, 0.28, 0.013, offset, 0.84, face * 0.216, 0xf2ede0).rotation.z = -0.48;
    }
  }
  return obstacle;
}
