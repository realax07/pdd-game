import { alongPath, circleTrafficRoute, streets, surfaceAt } from './district.mjs';
import { episodeActor, episodeSignal, episodeVehicle, measure, project, railState, signalLights } from './simulation.mjs';
import { advanceTraffic, createTraffic, mergeIntoTraffic, scriptedTraffic, tramAvailable } from './traffic.mjs';
import { officerPhase, raisedHandPhase } from './priority-driving.mjs';
import { footprint, footprintsOverlap } from './vehicle-collision.mjs';
import { lessonJunctionSignals, sceneryTemplate, vehicleTemplate } from './scene-layout.mjs';
import { defaultVehicle, vehicles } from './vehicles.mjs';
import { controlledCrossingLine, schoolBus, tramBoarding, tramStopLine, unbarredRail, unbarredStop, zebraEdge } from './crossing-driving.mjs';
import { junctionLamp, junctionSignal, junctionTemplate } from './junction-control.mjs';
import { roadSites, siteApproaches } from './road-sites.mjs';

const tyreRadius = new Map(vehicles.map(({ model, tyreRadius }) => [model, tyreRadius]));
const permanentMarkers = roadSites.flatMap((site) => {
  if (site.kind === 'tramStop' || site.access) return [];
  if (site.approaches) {
    const equipment = site.approaches.map((approach) => ({ ...approach.lineOrigin, key: approach.id,
      template: junctionTemplate(approach), state: {}, site, axis: approach.axis, street: approach.street.id }));
    if (site.boxed) equipment.push({ ...site.origin, key: site.id, template: 'Site_junctionBox', state: {} });
    return equipment;
  }
  const { origin } = siteApproaches(site)[0];
  return [{ ...origin, key: site.id, template: 'Site_' + site.kind + (site.limit ?? ''), state: {} }];
});
const railRules = new Set(['rail-crossing', 'unbarred-rail']);

function trainState(episode) {
  return episode.scenario.id === 'rail-crossing' ? railState(episode) : unbarredRail(episode);
}

async function startGodot(canvas) {
  const configuration = await fetch(new URL('./godot/export.json', import.meta.url));
  if (!configuration.ok) throw new Error('Не найдена веб-сборка Godot. Выполните npm run build:godot.');
  const options = await configuration.json();
  const script = document.createElement('script');
  script.src = new URL('./godot/pdd.js', import.meta.url).href;
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error('Не удалось загрузить веб-движок Godot.'));
    document.head.append(script);
  });
  const bridge = { snapshot: '{}', read() { return this.snapshot; }, audioAllowed() { return !document.hidden; } };
  window.PddGame = bridge;
  let timeout;
  const ready = new Promise((resolve, reject) => {
    bridge.ready = resolve;
    timeout = setTimeout(() => reject(new Error('Godot не запустил город.')), 25_000);
  });
  const executable = new URL('./godot/pdd', import.meta.url).href;
  const engine = new Engine({ ...options, executable, canvas, canvasResizePolicy: 0, focusCanvas: false });
  try {
    await Promise.all([engine.startGame({ mainPack: executable + '.pck' }), ready]);
  } finally {
    clearTimeout(timeout);
  }
  return bridge;
}

export async function createWorld(canvas, citySignal = junctionSignal) {
  const bridge = await startGodot(canvas);
  let fleet = createTraffic();
  const cityFleetSize = fleet.length;
  const markers = new Map();
  const wheels = new Map();
  const centralBridge = streets.find(({ id }) => id === 'central-bridge');
  const heading = alongPath(centralBridge, centralBridge.length * 0.54);
  const hero = { ...project(heading, 1.85, 0), yaw: heading.yaw };
  const heroLook = project(hero, -2.35, 14);
  let circlePractice = false;
  let practice = false;
  let wet = false;
  let staticVehicle = null;
  let train = null;
  let transitPractice = false;
  let pedestrianObstacle = null;
  let scripted = null;
  let mergedEpisode = null;
  let previousEpisode;
  let previousWidth;
  let previousHeight;
  let vehicle = defaultVehicle;
  let paint = defaultVehicle.color;
  let renderScale = Math.min(devicePixelRatio, 1.25);
  let sampleStart = 0;
  let sampleFrames = 0;

  function isActive(actor) {
    return !circlePractice || actor.route !== circleTrafficRoute;
  }

  function spawnIsClear(actor, player) {
    const at = footprint(actor, 0.08);
    return ![...fleet.filter(isActive), player].some((other) => other && footprintsOverlap(at, footprint(other)));
  }

  function signalAt(site, axis, seconds) {
    if (practice && (site.node === 'market' || circlePractice && site.roundabout)) return null;
    return citySignal(site, axis, seconds);
  }

  function updateTraffic(episode, player, dt, junctionTime, boarding) {
    const release = () => {
      fleet.push(mergeIntoTraffic(scripted));
      mergedEpisode = scripted.id;
      scripted = null;
    };
    if (scripted && scripted.id !== episode?.id) release();
    const active = episode && episode.id !== mergedEpisode && scriptedTraffic(episode);
    const roomToStage = !episode?.site?.boxed || !player || measure(episode.origin, player).along < -14;
    if (active && (scripted || roomToStage && spawnIsClear(active, player))) {
      scripted = active;
      if (active.readyToMerge) release();
    }
    const visibleFleet = circlePractice ? fleet.filter(isActive) : fleet;
    const obstacles = [player ?? hero, scripted, staticVehicle, train, pedestrianObstacle].filter(Boolean);
    const kind = episode?.shown ? episode.scenario.id : null;
    const stoppage = ['signal', 'finishing-green', 'yellow-signal', 'green-flashing-signal', 'red-yellow-signal'].includes(kind) && ['red', 'yellow', 'red-yellow'].includes(episodeSignal(episode))
      || kind === 'traffic-officer' && officerPhase(episode.seconds) !== 'side'
      || kind === 'officer-raised' && raisedHandPhase(episode) === 'raised';
    let stopLine = stoppage ? -6.8 : kind === 'second-light' && episode.seconds < episode.variant.redSeconds ? 9.1 : null;
    const pedestrian = kind && episodeActor(episode);
    if (kind === 'pedestrian-green' && (episodeSignal(episode) !== 'green' || pedestrian.side > -0.85)) stopLine = controlledCrossingLine + 1.5;
    if (kind === 'pedestrian' && pedestrian.side > -0.85) stopLine = -zebraEdge + 1.5;
    if (kind === 'rail-crossing' && episode.seconds < episode.variant.redSeconds) stopLine = -7.5;
    if (kind === 'white-cane' && episodeActor(episode).side > -0.85) stopLine = -zebraEdge + 1.5;
    if (kind === 'school-bus-crossing' && episodeActor(episode).side > -0.85) stopLine = schoolBus.crossingAt;
    if (kind === 'unbarred-rail' && unbarredRail(episode).closed) stopLine = unbarredStop + 1.5;
    const addStop = (direction, line) => {
      for (const lane of [1.83, 5.25]) {
        obstacles.push({ ...project(episode.origin, direction * lane, direction * line), yaw: episode.origin.yaw, speed: 0, length: 1.5 });
      }
    };
    if (stopLine !== null) addStop(1, stopLine);
    if (episode?.site && ['rail-crossing', 'unbarred-rail'].includes(kind) && stopLine !== null) addStop(-1, stopLine);
    if (episode?.site && kind === 'pedestrian-green' && (episodeSignal(episode) !== 'green' || pedestrian.side > -7.6)) {
      addStop(-1, controlledCrossingLine + 1.5);
    }
    if (episode?.site && kind === 'pedestrian' && pedestrian.side > -7.6) addStop(-1, -zebraEdge + 1.5);
    if (boarding && (boarding.display || boarding.inRoad)) addStop(1, tramStopLine(episode.site) + 2.8);
    const holdTram = episode?.site?.kind === 'tramStop' && (!boarding || boarding.doors || boarding.display);
    advanceTraffic(visibleFleet, obstacles, dt, junctionTime, signalAt, holdTram ? episode.site.id : undefined);
    if (player && fleet.length > cityFleetSize + 7) {
      const outOfView = fleet.findIndex((actor) => {
        if (actor.id.startsWith('traffic-')) return false;
        const dx = actor.x - player.x;
        const dz = actor.z - player.z;
        const distance = Math.hypot(dx, dz);
        return distance > 105 && dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw) < -distance * 0.54;
      });
      if (outOfView >= 0) wheels.delete(fleet.splice(outOfView, 1)[0].id);
    }
  }

  function prepareScenery(episode, time) {
    if (episode !== previousEpisode) {
      if (previousEpisode && previousEpisode.scenario.id !== 'roundabout-drive') {
        const { origin } = previousEpisode;
        const previous = markers.get(`${origin.x}:${origin.z}`);
        if (previous) previous.state = previousEpisode.scenario.id === 'pedestrian-green' ? { signal: 2 } : {};
      }
      previousEpisode = episode;
    }
    if (!practice || !episode || episode.site || episode.scenario.layout === 'roundabout') return;
    const { origin, scenario, seconds, variant } = episode;
    const key = `${origin.x}:${origin.z}`;
    const template = sceneryTemplate(scenario.id, variant);
    const signal = episodeSignal(episode);
    const state = {
      signal: junctionLamp(signal, seconds),
      exit: seconds < variant.redSeconds ? 0 : 2,
    };
    if (scenario.id === 'traffic-officer') state.officer = officerPhase(seconds);
    if (scenario.id === 'officer-raised') {
      state.officer = raisedHandPhase(episode);
      state.officerFromSide = true;
    }
    if (scenario.id === 'rail-crossing') state.rail = { ...railState(episode), flash: Math.floor(time * 3.6) % 2 };
    if (scenario.id === 'unbarred-rail') state.rail = unbarredRail(episode);
    markers.set(key, { key, template, x: origin.x, z: origin.z, yaw: origin.yaw, state });
  }

  function setPracticeScenario(id, variant, site, busLane) {
    practice = Boolean(id);
    circlePractice = id === 'roundabout-drive';
    wet = Boolean(variant?.wet);
    staticVehicle = null;
    train = null;
    pedestrianObstacle = null;
    const needsTransitStart = site?.kind === 'tramStop' || Boolean(busLane);
    if (needsTransitStart || transitPractice) {
      fleet = createTraffic(site?.kind === 'tramStop' ? site : undefined, busLane, variant?.busLead);
      scripted = null;
      wheels.clear();
    }
    transitPractice = needsTransitStart;
    markers.clear();
    previousEpisode = null;
  }

  function vehicleRow(pose, time, dt, template, id = pose.id) {
    const lamp = signalLights(pose, time);
    const radius = pose.vehicle?.tyreRadius ?? tyreRadius.get(pose.model) ?? defaultVehicle.tyreRadius;
    const spin = ((wheels.get(id) ?? 0) + (pose.speed ?? 0) * dt / radius) % (2 * Math.PI);
    wheels.set(id, spin);
    return [id, template, pose.x, (pose.y ?? surfaceAt(pose).y) + 0.02, pose.z, pose.yaw,
      pose.pitch ?? 0, pose.wheelAngle ?? (pose.steer ?? 0) * 0.45, Number(Boolean(pose.brake)), Number(lamp.left), Number(lamp.right),
      Number(pose.lowBeam !== false), spin, pose.paint, pose.roll ?? 0, Boolean(pose.passengerDisplay), Boolean(pose.passengerDoors)];
  }

  function draw(player, episode, view, time, braking = false, dt = 0, driving = false, throttle = false, junctionTime = time) {
    prepareScenery(episode, time);
    const actor = episode && episodeActor(episode);
    const boarding = episode?.shown && episode.site?.kind === 'tramStop' ? tramBoarding(episode) : null;
    const atDriveway = episode?.site?.access && actor?.kind === 'person' && Math.abs(actor.side) < episode.site.access.half + 0.7;
    pedestrianObstacle = boarding?.inRoad || atDriveway ? { ...project(episode.origin, actor.side, actor.along), id: 'walking-actor',
      kind: 'pedestrian', yaw: actor.yaw, length: 0.43, width: 0.43, speed: 0 } : null;
    if (!practice && player && staticVehicle && staticVehicle.id !== episode?.id
        && (staticVehicle.x - player.x) ** 2 + (staticVehicle.z - player.z) ** 2 > 76 ** 2) {
      wheels.delete(staticVehicle.id);
      staticVehicle = null;
    }
    const rail = episode?.shown && railRules.has(episode.scenario.id) ? trainState(episode) : null;
    train = rail && rail.trainSide > -62 ? {
      ...project(episode.origin, rail.trainSide + 4.45, 0), yaw: episode.origin.yaw + Math.PI / 2,
      length: 17.4, width: 2.75, speed: episode.scenario.id === 'rail-crossing' ? 15 : episode.variant.trainSpeed,
    } : null;
    if (episode?.scenario.id === 'crossing-occlusion' && !staticVehicle) {
      const stopped = { id: 'crossing-vehicle', ...project(episode.origin, 5.23, -5.8), yaw: episode.origin.yaw,
        model: 'crossover', color: 0x58728a, length: 4.76, width: 1.99, brake: true };
      if (spawnIsClear(stopped, player)) staticVehicle = stopped;
    }
    if (episode?.scenario.id === 'school-bus-crossing' && !staticVehicle) {
      const stopped = { ...schoolBus, ...project(episode.origin, schoolBus.side, schoolBus.along), id: 'school-bus',
        yaw: episode.origin.yaw, speed: 0, hazards: true };
      if (spawnIsClear(stopped, player)) staticVehicle = stopped;
    }
    if (actor && ['tram', 'circle-car', 'barrier'].includes(actor.kind) && (practice || episode.shown)) {
      const model = actor.kind === 'tram' ? 'tram' : 'hatch';
      const next = { ...episodeVehicle(episode, actor), model, color: 0xb85448, brake: episode.actorBraking };
      if (staticVehicle || spawnIsClear(next, player)) staticVehicle = next;
    }
    updateTraffic(episode, player, dt, junctionTime, boarding);
    const pose = player ?? hero;
    const vehicles = [...fleet.filter(isActive), ...[scripted, staticVehicle].filter(Boolean)]
      .filter(({ x, z }) => (x - pose.x) ** 2 + (z - pose.z) ** 2 < 445 ** 2)
      .map((actor) => {
        const hasPassenger = boarding && actor.atStop === episode.site.id;
        const pose = hasPassenger ? { ...actor, passengerDisplay: boarding.display, passengerDoors: boarding.doors } : actor;
        return vehicleRow(pose, time, dt, actor.kind === 'barrier' ? 'RoadBarrier' : vehicleTemplate(actor.model, actor.color));
      });
    const menu = !player;
    const car = vehicleRow({ ...pose, paint: pose.paint ?? paint, brake: braking }, time, dt, pose.vehicle?.model ?? vehicle.model, 'player');
    const interior = !menu && view !== 'chase';
    let eye;
    let target;
    let eyeY;
    let targetY;
    if (menu) {
      eye = project(hero, -4.25 + Math.sin(time * 0.22) * 0.45, -9.4);
      target = heroLook;
      eyeY = 4.4;
      targetY = 1.9;
    } else if (interior) {
      eye = project(pose, -0.31, 0.06);
      const yaw = pose.yaw + (view === 'left' ? 1.15 : view === 'right' ? -1.15 : 0);
      target = project({ ...eye, yaw }, 0, 16);
      const height = car[1] === 'crossover' ? 1.59 : 1.39;
      eyeY = car[3] + height;
      targetY = car[3] + height - 0.03;
    } else {
      eye = project(pose, 0, -8.5);
      target = project(pose, 0, 11);
      eyeY = car[3] + 4.77;
      targetY = 0.98;
    }
    let pedestrian = null;
    if (actor?.kind === 'person' && actor.visible !== false && (practice || episode.shown)) {
      const point = project(episode.origin, actor.side, actor.along);
      pedestrian = { ...point, y: surfaceAt(point).y, yaw: actor.yaw, cane: Boolean(actor.cane), scale: actor.scale ?? 1,
        walking: actor.walking ?? (episode.seconds > 0.1 && actor.side > -8.79) };
    }
    if (player && dt > 0 && document.visibilityState === 'visible') {
      sampleStart ||= time;
      sampleFrames++;
      if (time - sampleStart >= 2) {
        if (sampleFrames / (time - sampleStart) < 44) renderScale = Math.max(0.8, renderScale - 0.15);
        sampleStart = time;
        sampleFrames = 0;
      }
    } else {
      sampleStart = 0;
      sampleFrames = 0;
    }
    const width = Math.round(canvas.clientWidth * renderScale);
    const height = Math.round(canvas.clientHeight * renderScale);
    if (width > 1 && height > 1 && (width !== previousWidth || height !== previousHeight)) {
      canvas.width = previousWidth = width;
      canvas.height = previousHeight = height;
    }
    const visibleMarkers = permanentMarkers.flatMap(({ site, axis, street, ...marker }) => {
      const radius = site ? 330 : 475;
      if ((marker.x - pose.x) ** 2 + (marker.z - pose.z) ** 2 > radius ** 2) return [];
      if (site?.kind === 'signalJunction') {
        const trainingSignal = practice && site.node === 'market' && street === 'boulevard' && lessonJunctionSignals.has(episode?.scenario.id);
        const signal = signalAt(site, axis, junctionTime);
        return trainingSignal ? [] : [{ ...marker, state: { signal: junctionLamp(signal, junctionTime) } }];
      }
      if (marker.key !== episode?.site?.id || !episode.shown) {
        return [marker.template === 'Site_signalCrossing' ? { ...marker, state: { signal: 2 } } : marker];
      }
      const state = {};
      if (episode.site.kind === 'signalCrossing') state.signal = junctionLamp(episodeSignal(episode), episode.seconds);
      if (rail) state.rail = { ...rail, flash: Math.floor(time * 3.6) % 2, direction: episode.direction };
      return [{ ...marker, state }];
    });
    bridge.snapshot = JSON.stringify({
      car, vehicles, interior, pedestrian, markers: [...visibleMarkers, ...markers.values()], wet, time,
      crowdActive: driving || menu, audio: { active: driving, engineRunning: pose.engineRunning !== false, speed: pose.speed ?? 0, throttle,
        signaling: Boolean(player?.hazards || player?.indicator) },
      skidFront: Boolean(player?.skidFront), skidRear: Boolean(player?.skidRear),
      camera: [eye.x, eyeY, eye.z, target.x, targetY, target.z, menu ? 'menu' : view],
    });
  }

  return {
    draw, setPracticeScenario,
    tramReady: (site) => tramAvailable(fleet, site),
    setVehicle(next, color) { vehicle = next; paint = color; },
    motion(state) {
      bridge.motion(JSON.stringify(state));
      return JSON.parse(bridge.motionResult);
    },
    vehicles: () => [...fleet.filter(isActive), ...[scripted, staticVehicle, train, pedestrianObstacle].filter(Boolean)],
  };
}
