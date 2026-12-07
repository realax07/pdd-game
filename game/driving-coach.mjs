import { streetAt } from './district.mjs';
import { roadMarkings } from './road-markings.mjs';
import { followingGap } from './safety-rules.mjs';
import { roadSites, siteApproaches } from './road-sites.mjs';
import { createJunctionObserver } from './junction-control.mjs';
import { createBusLaneObserver } from './bus-lanes.mjs';
import { createResidentialObserver, createResidentialParkingObserver, createResidentialRouteObserver } from './residential-driving.mjs';
import { measure } from './simulation.mjs';

const centerMarkings = Map.groupBy(roadMarkings.filter(({ type, offset }) => type === 'center' && offset >= 0), ({ street }) => street);
const speedZones = roadSites.filter(({ kind }) => kind === 'speedZone').map((site) => ({
  ...site, origin: siteApproaches(site)[0].origin,
}));
const signalPrompt = {
  left: { code: 'left', text: 'Включите левый поворотник перед перестроением.', rules: 'ПДД 8.1 и 8.2' },
  right: { code: 'right', text: 'Включите правый поворотник перед перестроением.', rules: 'ПДД 8.1 и 8.2' },
};
const solidPrompt = { code: 'solid', text: 'Останьтесь в своей полосе. Встречный поток отделён сплошной.', rules: 'ПДД 9.1(1)' };
const lineFailure = { code: 'line-crossed', text: 'Вы пересекли сплошную, отделяющую встречные полосы.', rules: 'ПДД 9.1(1)' };
const speedFailure = { code: 'posted-speed', text: 'Вы превысили ограничение скорости под знаком.', rules: 'ПДД 10.1 · знак 3.24' };
const junctionPrompts = {
  'drive-red-signal': { code: 'red-signal', text: 'Остановитесь перед стоп-линией до зелёного сигнала.', rules: 'ПДД 6.2 и 6.13' },
  'drive-yellow-signal': { code: 'yellow-signal', text: 'На жёлтый можно продолжить, если обычного торможения для остановки уже недостаточно.', rules: 'ПДД 6.2 и 6.14' },
  'drive-stop-sign': { code: 'stop-sign', text: 'У знака STOP нужна полная остановка перед линией.', rules: 'Знак 2.5' },
  'drive-junction-yield': { code: 'junction-yield', text: 'На въезде уступите транспорту на главной дороге.', rules: 'ПДД 13.9' },
};
const gapPrompt = { code: 'distance', text: 'Увеличьте дистанцию до автомобиля впереди.', rules: 'ПДД 9.10' };
const lightsPrompt = { code: 'lights', text: 'Включите ближний свет.', rules: 'ПДД 19.5' };
const busLanePrompts = {
  solid: { id: 'drive-bus-lane', code: 'bus-lane', text: 'Выделенная полоса. Для поворота перестройтесь через прерывистую.', rules: 'ПДД 18.2' },
  through: { id: 'drive-bus-lane-through', code: 'bus-lane-through', text: 'Для проезда прямо оставайтесь в общей полосе.', rules: 'ПДД 18.2' },
  traffic: { id: 'drive-bus-lane-yield', code: 'bus-lane-yield', text: 'При перестроении уступите автобусу в выделенной полосе.', rules: 'ПДД 8.4' },
  'turn-lane': { id: 'drive-bus-lane-turn', code: 'bus-lane-turn', text: 'Перед правым поворотом перестройтесь через прерывистую.', rules: 'ПДД 18.2' },
};
const residentialPrompts = {
  speed: { id: 'drive-residential-speed', code: 'residential-speed', text: 'В жилой зоне действует ограничение 20 км/ч.', rules: 'ПДД 10.2' },
  vehicle: { id: 'drive-residential-exit', code: 'residential-exit', text: 'При выезде из жилой зоны уступите транспорту на улице.', rules: 'ПДД 17.3' },
  pedestrian: { id: 'drive-residential-walker', code: 'residential-walker', text: 'На выезде уступите пешеходу.', rules: 'ПДД 17.3' },
  'courtyard-speed': { id: 'drive-courtyard-speed', code: 'courtyard-speed', text: 'Во дворе действует ограничение 20 км/ч.', rules: 'ПДД 10.2 и 17.4' },
  'courtyard-vehicle': { id: 'drive-courtyard-yield', code: 'courtyard-yield', text: 'На выезде из двора уступите транспорту на улице.', rules: 'ПДД 8.3 и 17.4' },
  'courtyard-pedestrian': { id: 'drive-courtyard-walker', code: 'courtyard-walker', text: 'На выезде из двора уступите пешеходу.', rules: 'ПДД 8.3 и 17.4' },
  through: { id: 'drive-residential-through', code: 'residential-through', text: 'Сквозной проезд через жилую зону запрещён.', rules: 'ПДД 17.2' },
  'courtyard-through': { id: 'drive-courtyard-through', code: 'courtyard-through', text: 'Сквозной проезд через двор запрещён.', rules: 'ПДД 17.2 и 17.4' },
  'idle-parking': { id: 'drive-residential-idle-parking', code: 'idle-parking', text: 'Заглушите двигатель на стоянке в жилой зоне.', rules: 'ПДД 17.2' },
  'courtyard-idle-parking': { id: 'drive-courtyard-idle-parking', code: 'courtyard-idle-parking', text: 'Заглушите двигатель на стоянке во дворе.', rules: 'ПДД 17.2 и 17.4' },
};

export function createDrivingCoach(observe = () => {}, signalAt) {
  const observeJunction = createJunctionObserver(signalAt);
  const observeBusLane = createBusLaneObserver();
  const observeResidential = createResidentialObserver();
  const observeResidentialRoutes = createResidentialRouteObserver();
  const observeParking = createResidentialParkingObserver();
  let previous;
  let previousPaint;
  let armed = false;
  let lane;
  let speedZone;
  let speeding = false;
  let caution;
  let signal;
  let signalAge = 0;
  let warningTime = 0;
  let closeTime = 0;
  let unlitTime = 0;
  let unlitRecorded = false;

  return function coach(car, vehicles, dt, seconds = 0, { gradedApproach, gradedZone } = {}) {
    const moving = Math.abs(car.speed) > 0.05 && car.surface === 'road';
    const current = moving ? streetAt(car, previous) : null;
    const painted = current && centerMarkings.get(current.street)?.find(({ from, to }) => current.along > from && current.along < to);
    const activeIndicator = !car.hazards ? car.indicator : null;
    signalAge = activeIndicator && activeIndicator === signal ? signalAge + dt : 0;
    signal = activeIndicator;
    let next;
    const emit = (id, prompt) => {
      observe(id, car);
      next = prompt;
    };

    const sameApproach = current && previous?.street === current.street && previous.direction === current.direction;
    if (painted) {
      // The left wheel centres must reach the far side of the stripe.
      const track = car.vehicle?.track ?? 1.55;
      const yaw = car.yaw - current.yaw;
      const wheelbase = car.vehicle?.wheelbase ?? 2.7;
      const wheel = current.side - track / 2 * Math.abs(Math.cos(yaw)) - wheelbase / 2 * Math.abs(Math.sin(yaw));
      if (painted !== previousPaint || !sameApproach) armed = false;
      if (wheel > painted.offset + painted.width / 2 + 0.12) armed = true;
      if (armed && wheel < -painted.offset - painted.width / 2 - 0.04) {
        armed = false;
        emit(current.street.center === 'double' ? 'drive-double-line' : 'drive-solid-line', lineFailure);
      } else if (armed && sameApproach && Math.abs(car.speed) > 2.1 && current.side < 1.05
        && previous.side > 0.14 && (previous.side - current.side) / dt > 0.52) next = solidPrompt;
    } else if (moving) armed = false;

    if (painted && current.street.half >= 7 && current.side > 0.3 && current.side < current.street.half - 0.22) {
      const boundary = 3.54;
      const settled = current.side < boundary - 0.18 ? 'inner' : current.side > boundary + 0.18 ? 'outer' : null;
      if (!sameApproach || painted !== previousPaint) lane = settled;
      if (lane && settled && lane !== settled) {
        const needed = settled === 'outer' ? 'right' : 'left';
        if (signal !== needed || signalAge < 0.18) emit('drive-lane-indicator', signalPrompt[needed]);
      }
      lane = settled ?? lane;
      if (!next && sameApproach && Math.abs(car.speed) > 2.1) {
        const drift = (current.side - previous.side) / dt;
        const needed = drift > 0 ? 'right' : 'left';
        const approaching = drift > 0.52 && previous.side < boundary && current.side >= boundary - 1.18
          || drift < -0.52 && previous.side > boundary && current.side <= boundary + 1.18;
        if (approaching && (signal !== needed || signalAge < 0.18)) next = signalPrompt[needed];
      }
    } else if (moving) lane = null;
    if (moving || car.surface !== 'road') {
      previous = current;
      previousPaint = painted;
    }

    const zone = speedZones.find(({ origin }) => {
      if ((car.x - origin.x) ** 2 + (car.z - origin.z) ** 2 > 21 ** 2 || Math.cos(origin.yaw - car.yaw) < 0.86) return false;
      const { along, side } = measure(origin, car);
      return along >= -18 && along < 18 && side > 0 && side < 7.3;
    });
    if (zone !== speedZone) speeding = false;
    speedZone = zone;
    if (zone && !speeding && Math.abs(car.speed) * 3.6 > zone.limit + 0.5) {
      speeding = true;
      emit('drive-posted-speed', speedFailure);
    }

    const junctionError = observeJunction(car, vehicles, dt, seconds, gradedApproach);
    if (junctionError) emit(junctionError, junctionPrompts[junctionError]);
    for (const error of observeBusLane(car, vehicles, dt)) {
      const prompt = busLanePrompts[error];
      emit(prompt.id, prompt);
    }
    const parking = observeParking(car, vehicles, dt);
    for (const error of [...observeResidential(car, vehicles, gradedZone), ...observeResidentialRoutes(car, dt, gradedZone), ...(parking ? [parking] : [])]) {
      const prompt = residentialPrompts[error];
      emit(prompt.id, prompt);
    }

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
    if (car.lowBeam) {
      unlitTime = 0;
      unlitRecorded = false;
    } else if (Math.abs(car.speed) > 1 / 3.6) {
      unlitTime += dt;
      if (unlitTime >= 0.6 && !unlitRecorded) {
        unlitRecorded = true;
        observe('drive-unlit', car);
      }
      next ??= lightsPrompt;
    }
    if (next) {
      caution = next;
      warningTime = 2.7;
    } else warningTime -= dt;
    return warningTime > 0 ? caution : null;
  };
}
