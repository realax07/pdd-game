const defaultLength = 4.7;
const defaultWidth = 1.95;

export function footprint(vehicle, padding = 0) {
  return {
    x: vehicle.x, z: vehicle.z, sin: Math.sin(vehicle.yaw), cos: Math.cos(vehicle.yaw),
    halfLength: (vehicle.length ?? defaultLength) / 2 + padding,
    halfWidth: (vehicle.width ?? defaultWidth) / 2 + padding,
  };
}

export function footprintsOverlap(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const reach = a.halfLength + a.halfWidth + b.halfLength + b.halfWidth;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  const parallel = Math.abs(a.cos * b.cos + a.sin * b.sin);
  const across = Math.abs(a.cos * b.sin - a.sin * b.cos);
  return Math.abs(dx * a.sin + dz * a.cos) < a.halfLength + b.halfLength * parallel + b.halfWidth * across
    && Math.abs(dx * a.cos - dz * a.sin) < a.halfWidth + b.halfLength * across + b.halfWidth * parallel
    && Math.abs(dx * b.sin + dz * b.cos) < b.halfLength + a.halfLength * parallel + a.halfWidth * across
    && Math.abs(dx * b.cos - dz * b.sin) < b.halfWidth + a.halfLength * across + a.halfWidth * parallel;
}

export function movingFootprintsOverlap(from, to, obstacles) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  const travel = Math.hypot(dx, dz) + Math.abs(turn) * (from.length ?? defaultLength) / 2;
  const steps = Math.max(1, Math.ceil(travel / 0.6));
  for (let step = 1; step <= steps; step++) {
    const fraction = step / steps;
    const sample = footprint({ ...from, x: from.x + dx * fraction, z: from.z + dz * fraction, yaw: from.yaw + turn * fraction }, 0.06);
    if (obstacles.some((other) => footprintsOverlap(sample, other))) return true;
  }
  return false;
}
