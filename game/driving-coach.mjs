import { markedStreetAt } from './district.mjs';
import { roadMarkings } from './road-markings.mjs';
import { followingGap } from './safety-rules.mjs';

const centerMarkings = new Map(roadMarkings.filter(({ type }) => type === 'center').map((line) => [line.street, line]));
const signalPrompt = {
  left: { code: 'left', text: 'Включите левый поворотник перед перестроением.', rules: 'ПДД 8.1 и 8.2' },
  right: { code: 'right', text: 'Включите правый поворотник перед перестроением.', rules: 'ПДД 8.1 и 8.2' },
};
const solidPrompt = { code: 'solid', text: 'Останьтесь в своей полосе. Встречный поток отделён сплошной.', rules: 'ПДД 9.1(1)' };
const gapPrompt = { code: 'distance', text: 'Увеличьте дистанцию до автомобиля впереди.', rules: 'ПДД 9.10' };
const lightsPrompt = { code: 'lights', text: 'Включите ближний свет.', rules: 'ПДД 19.5' };

export function createDrivingCoach() {
  let previous;
  let caution;
  let signal;
  let signalAge = 0;
  let warningTime = 0;
  let closeTime = 0;

  return function coach(car, vehicles, dt) {
    const current = car.speed > 2.1 && car.surface === 'road' ? markedStreetAt(car) : null;
    const painted = current && centerMarkings.get(current.street);
    const activeIndicator = !car.hazards ? car.indicator : null;
    signalAge = activeIndicator && activeIndicator === signal ? signalAge + dt : 0;
    signal = activeIndicator;
    let next;

    if (painted && current.along > painted.from && current.along < painted.to
        && previous?.street === current.street && previous.direction === current.direction) {
      const drift = (current.side - previous.side) / dt;
      const sideways = Math.abs(drift) > 0.52;
      const boundary = 3.54;
      if (sideways && drift < 0 && previous.side > 0.14 && current.side < 1.05) next = solidPrompt;
      if (!next && current.street.half >= 7 && current.side > 0.3 && current.side < current.street.half - 0.22 && sideways) {
        const towardRight = drift > 0;
        const approaching = towardRight ? previous.side < boundary && current.side >= boundary - 1.18
          : previous.side > boundary && current.side <= boundary + 1.18;
        const needed = towardRight ? 'right' : 'left';
        if (approaching && (signal !== needed || signalAge < 0.18)) next = signalPrompt[needed];
      }
    }
    previous = current;

    if (!next && car.surface === 'road' && car.speed >= 3.2) {
      const sin = Math.sin(car.yaw);
      const cos = Math.cos(car.yaw);
      const close = vehicles.some((vehicle) => {
        const dx = vehicle.x - car.x;
        const dz = vehicle.z - car.z;
        if (dx * dx + dz * dz > 34 ** 2 || Math.cos(vehicle.yaw - car.yaw) < 0.86 || vehicle.speed < 0.8) return false;
        const bumperGap = dx * sin + dz * cos - (4.7 + (vehicle.length ?? 4.7)) / 2;
        return bumperGap > 0 && Math.abs(dx * cos - dz * sin) < 1.25 && bumperGap < followingGap(car.speed, vehicle.speed);
      });
      closeTime = close ? closeTime + dt : 0;
      if (closeTime > 0.8) next = gapPrompt;
    } else closeTime = 0;
    if (!next && car.speed > 2.15 && !car.lowBeam) next = lightsPrompt;
    if (next) {
      caution = next;
      warningTime = 2.7;
    } else warningTime -= dt;
    return warningTime > 0 ? caution : null;
  };
}
