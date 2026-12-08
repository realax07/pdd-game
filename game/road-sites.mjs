import { alongPath, obstructionAt, railwayCorridor, railwaySites, residentialAccesses, riverDistance, streets, surfaceAt, tramStops } from './district.mjs';
import { controlledJunctions } from './junction-control.mjs';
import { project } from './simulation.mjs';

export const siteTypes = {
  zebra: { events: ['pedestrian', 'crosswalk-queue'], twoWay: true, gap: 1.8 },
  signalCrossing: { events: ['pedestrian-green'], twoWay: true, gap: 1.8 },
  gatedRail: { events: ['rail-crossing', 'rail-queue'], twoWay: true, gap: 2 },
  openRail: { events: ['unbarred-rail', 'rail-queue'], twoWay: true, gap: 2 },
  busStop: { events: ['bus-departure-drive'] },
  tramStop: { events: ['tram-boarding', 'tram-unmarked', 'tram-platform'] },
  residentialExit: { events: ['residential-exit'], gap: 4.3 },
  courtyardExit: { events: ['courtyard-exit-drive'], gap: 3.5 },
  speedZone: { events: [] },
  signalJunction: { events: ['blocked-junction', 'flashing-junction', 'flashing-stop'] },
};

const streetById = new Map(streets.map((street) => [street.id, street]));
const sites = [];

function place(street, along, kind, options = {}) {
  const origin = alongPath(street, along);
  sites.push({ id: `${kind}:${street.id}:${Math.round(along)}`, street, along, kind, origin, ...options });
}

place(streetById.get('boulevard'), 45, 'zebra');
place(streetById.get('market-street'), 53, 'signalCrossing');
place(streetById.get('station'), 35, 'speedZone', { limit: 40 });
sites.push(...railwaySites);

// The placements are derived from the street plan only and are identical in every drive.
const types = ['zebra', 'busStop', 'zebra', 'speedZone', 'signalCrossing', 'busStop'];
let index = 0;
for (const street of streets) {
  if (street.half !== 7.3 || street.id.includes('bridge') || street.id.startsWith('circle')) continue;
  const span = street.spans.reduce((longest, candidate) => candidate.span > longest.span ? candidate : longest);
  if (span.span < 73) continue;
  const along = span.start + span.span / 2;
  const point = alongPath(street, along);
  if (sites.some(({ origin }) => Math.hypot(origin.x - point.x, origin.z - point.z) < 112)) continue;
  const kind = types[index % types.length];
  const direction = index % 4 < 2 ? 1 : -1;
  const origin = { ...point, yaw: point.yaw + (direction === -1 ? Math.PI : 0) };
  const clear = [-1, 1].every((side) => [-22, -9, 0, 9, 22].every((distance) => {
    const pole = project(origin, side * 8.25, distance);
    return surfaceAt(pole).type === 'sidewalk' && !obstructionAt(pole, 0.6) && riverDistance(pole) > 3;
  }));
  if (!clear) continue;
  place(street, along, kind, { direction, ...(kind === 'speedZone' ? { limit: index % 2 ? 30 : 40 } : {}) });
  index++;
}

export const roadSites = [...sites, ...tramStops, ...residentialAccesses, ...controlledJunctions];

export function siteApproaches(site) {
  if (site.approaches) return site.approaches;
  const direction = site.direction ?? 1;
  const directions = siteTypes[site.kind].twoWay ? [1, -1] : [direction];
  return directions.map((heading) => ({
    direction: heading, ...(site.access ? { half: site.access.half } : {}),
    ...(site.route ? { range: [17, 23] } : {}),
    origin: { ...site.origin, yaw: site.origin.yaw + (heading < 0 ? Math.PI : 0) },
  }));
}

export function approachEvents(site, approach) {
  const { events } = siteTypes[site.kind];
  if (site.kind === 'tramStop') return [site.exercise];
  if (site.kind !== 'signalJunction') return events;
  return events.filter((id) => id === 'blocked-junction' ? approach.queue : id === approach.flashingExercise);
}

export const unboundEvents = ['white-cane', 'emergency-stop'];
export const freeEvents = new Set([...Object.values(siteTypes).flatMap(({ events }) => events), ...unboundEvents]);

export function supportsFreeEvent(id, position) {
  if (!freeEvents.has(id)) return false;
  if (unboundEvents.includes(id)) return true;
  return roadSites.some((site) => siteApproaches(site).some((approach) => approachEvents(site, approach).includes(id)
    && Math.hypot(approach.origin.x - position.x, approach.origin.z - position.z) < 0.01
    && Math.cos(approach.origin.yaw - position.yaw) > 0.999));
}

export function siteClearance(site) {
  if (site.kind === 'residentialExit') {
    return [-1, 1].map((side) => ({ ...project(site.origin, side * (site.access.half + 0.8), site.boundary),
      yaw: site.origin.yaw, width: 1.45, depth: 1.4 }));
  }
  if (site.kind === 'courtyardExit') return [];
  if (site.approaches) return site.approaches.map(({ origin, half, line }) => ({
    ...project(origin, half + 0.7, line - 0.75), yaw: origin.yaw, width: 1.55, depth: 3.2,
  }));
  if (site.kind.endsWith('Rail')) return [
    railwayCorridor(site),
    ...siteApproaches(site).flatMap(({ origin }) => [-27, -5.35].map((distance) => ({
      ...project(origin, 8.02, distance), yaw: origin.yaw, width: 1.6, depth: 2,
    }))),
  ];
  if (site.kind === 'tramStop') {
    const [{ origin }] = siteApproaches(site);
    const sign = { ...project(origin, site.street.half + 0.95, 4.5), yaw: origin.yaw, width: 1.4, depth: 2 };
    if (!site.platform) return [sign];
    const { near, far, halfLength } = site.platform;
    return [sign, { ...project(origin, (near + far) / 2, 0), yaw: origin.yaw, width: far - near, depth: halfLength * 2 }];
  }
  return siteApproaches(site).flatMap(({ origin }) => {
    const along = site.kind === 'busStop' ? [4.5] : site.kind === 'speedZone' ? [-18, 18] : [-2.35, -5.6];
    return along.map((distance) => ({ ...project(origin, site.kind === 'busStop' ? 8.71 : 7.85, distance),
      yaw: origin.yaw, width: site.kind === 'busStop' ? 2 : 1.3, depth: site.kind === 'busStop' ? 4.2 : 1.3 }));
  });
}
