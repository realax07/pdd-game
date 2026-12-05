import { chooseScenario } from './catalog.mjs';
import { alongPath, streetAt, surfaceAt } from './district.mjs';
import { approachEvents, roadSites, siteApproaches, unboundEvents } from './road-sites.mjs';
import { measure, project } from './simulation.mjs';

const chance = { failed: 0.68, seen: 0.36, passed: 0.25 };
const lookAhead = 43;
const approaches = roadSites.flatMap((site) => siteApproaches(site).flatMap((approach) => {
  const events = approachEvents(site, approach);
  return events.length ? [{ ...approach, site, events }] : [];
}));

export function createEventPlanner(random = Math.random) {
  const visited = new Map();
  let nextDistance = 105;

  return function plan(car, distance, attempts, recent, available = true, tramReady = () => false) {
    for (const [id, { x, z }] of visited) {
      if ((car.x - x) ** 2 + (car.z - z) ** 2 > 85 ** 2) visited.delete(id);
    }
    let street;
    const nearby = approaches.filter(({ origin, half, range = [32, 48], flashingExercise, street: approachStreet, site }) => {
      if (flashingExercise) {
        if ((car.x - origin.x) ** 2 + (car.z - origin.z) ** 2 > 58 ** 2) return false;
        street ??= streetAt(car) ?? false;
        if (street?.street !== approachStreet) return false;
        const inbound = approachStreet.to === site.node;
        const remaining = inbound ? approachStreet.length - street.along : street.along;
        return street.direction === (inbound ? 1 : -1) && street.side > 0.3 && remaining >= 24 && remaining <= 51;
      }
      if ((car.x - origin.x) ** 2 + (car.z - origin.z) ** 2 > 49 ** 2 || Math.cos(origin.yaw - car.yaw) < 0.93) return false;
      const { along, side } = measure(origin, car);
      return along >= -range[1] && along <= -range[0] && side > 0.3 && side < (half ?? 7.1) - 0.4;
    });
    for (const { site, origin, direction, events } of nearby) {
      if (visited.has(site.id)) continue;
      if (site.kind === 'tramStop' && (!tramReady(site) || measure(origin, car).side < 3.8)) continue;
      visited.set(site.id, site.origin);
      if (!available) continue;
      const lane = measure(origin, car).side;
      const candidates = events.filter((id) =>
        !['crosswalk-queue', 'rail-queue', 'blocked-junction'].includes(id) || lane < 3.5);
      if (!candidates.length) continue;
      const id = chooseScenario(candidates, attempts, recent, random);
      if (random() < (chance[attempts[id]] ?? 0.52)) return { id, origin, site, direction };
    }

    if (!available || distance < nextDistance || car.speed < 3 || surfaceAt(car).type !== 'road') return null;
    const match = streetAt(car);
    if (!match || match.street.residential || match.side < 0.5 || match.side > 3.35) return null;
    const future = match.along + match.direction * lookAhead;
    const span = match.street.spans.find(({ start, span }) =>
      Math.min(match.along, future + match.direction * 15) >= start + 5
      && Math.max(match.along, future + match.direction * 15) <= start + span - 5);
    if (!span) return null;
    const point = alongPath(match.street, future);
    const origin = { ...point, yaw: point.yaw + (match.direction < 0 ? Math.PI : 0) };
    if (roadSites.some(({ origin: fixed }) => Math.hypot(fixed.x - point.x, fixed.z - point.z) < 68)
      || [-1, 1].some((sign) => surfaceAt(project(origin, sign * (match.street.half + 1.05), 0)).type !== 'sidewalk')) return null;
    nextDistance = distance + 120 + random() * 100;
    const id = chooseScenario(unboundEvents, attempts, recent, random);
    return random() < (chance[attempts[id]] ?? 0.52) ? { id, origin, roadHalf: match.street.half } : null;
  };
}
