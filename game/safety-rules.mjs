import { normalDeceleration, normalStoppingDistance, roadGrip } from './braking.mjs';

export const safetyDriving = [
  {
    id: 'emergency-stop', title: 'Торможение перед препятствием', category: 'Скорость', location: 'street',
    startDistance: 43, rules: ['10.1', '10.5'],
    instruction: 'В вашей полосе препятствие. Остановитесь перед ним. При угрозе столкновения удерживайте B для экстренного торможения.',
    pass: 'Вы остановились до препятствия. Если иначе столкновения не избежать, резкое торможение допустимо.',
    fail: 'Вы подошли к препятствию слишком быстро. При обнаружении опасности снижайте скорость вплоть до остановки.',
  },
  {
    id: 'yellow-signal', title: 'Жёлтый перед стоп-линией', category: 'Светофоры', location: 'junction',
    startDistance: 35, rules: ['6.2', '6.14'],
    instruction: 'Продолжайте по своей полосе. На жёлтый оцените, хватит ли места для плавной остановки перед линией.',
    pass: 'Вы учли, хватало ли места для остановки в момент включения жёлтого.',
    failures: {
      yellow: ['При включении жёлтого вы ещё могли остановиться перед линией без экстренного торможения.', ['6.2', '6.14']],
      red: ['Вы пересекли стоп-линию после включения красного.', ['6.2']],
    },
  },
  {
    id: 'green-flashing-signal', title: 'Мигающий зелёный перед сменой сигнала', category: 'Светофоры', location: 'junction',
    startDistance: 28, rules: ['6.2', '6.14'],
    instruction: 'Следите за сменой сигнала. Мигающий зелёный ещё разрешает проезд. Если загорится жёлтый, оцените, успеваете ли остановиться обычным торможением.',
    pass: 'Вы учли момент смены сигнала и возможность остановиться перед линией.',
    failures: {
      yellow: ['Когда загорелся жёлтый, места для остановки перед линией без экстренного торможения ещё хватало.', ['6.2', '6.14']],
      red: ['Вы пересекли стоп-линию после включения красного.', ['6.2']],
    },
  },
  {
    id: 'red-yellow-signal', title: 'Красный и жёлтый одновременно', category: 'Светофоры', location: 'junction',
    rules: ['6.2', '6.13', 'marking:1.12'],
    instruction: 'Остановитесь перед стоп-линией. Дождитесь зелёного, даже если на светофоре уже горят красный и жёлтый одновременно.',
    pass: 'Вы остались перед стоп-линией до включения зелёного и затем проехали перекрёсток.',
    failures: {
      red: ['Вы пересекли стоп-линию на красный сигнал.', ['6.2', '6.13', 'marking:1.12']],
      'red-yellow': ['Красный и жёлтый одновременно предупреждают о скором включении зелёного. Движение ещё запрещено.', ['6.2', '6.13', 'marking:1.12']],
    },
  },
  {
    id: 'following-gap', title: 'Безопасная дистанция в потоке', category: 'Расположение на дороге', location: 'street',
    rules: ['9.10'],
    instruction: 'Держитесь за автомобилем в своей полосе. Оставляйте место для торможения и не обгоняйте в этом упражнении.',
    pass: 'Вы оставили запас для торможения и сохранили дистанцию до машины впереди.',
    fail: 'Дистанции до автомобиля впереди не хватало для безопасного торможения в условиях задачи.',
  },
  {
    id: 'smooth-slowdown', title: 'Плавное замедление перед знаком', category: 'Скорость', location: 'street',
    startDistance: 37, rules: ['10.5', 'sign:3.24'],
    instruction: 'Впереди ограничение 20 км/ч. Снизьте скорость к знаку рабочим тормозом. Резко тормозите только при угрозе столкновения.',
    pass: 'Вы плавно снизили скорость к знаку и соблюдали ограничение.',
    failures: {
      harsh: ['На свободной полосе не было угрозы столкновения, которая требовала бы резкого торможения.', ['10.5']],
      speed: ['В зоне знака скорость превысила установленное ограничение.', ['sign:3.24']],
    },
  },
  {
    id: 'crossing-occlusion', title: 'У перехода остановилась соседняя машина', category: 'Пешеходы', location: 'street',
    rules: ['14.2', '14.1', 'marking:1.14.1'],
    instruction: 'Машина в соседней полосе остановилась перед переходом. Снизьте скорость и уступите пешеходу, если он выходит на вашу полосу.',
    pass: 'Вы снизили скорость рядом с остановившейся машиной и проехали после освобождения перехода.',
    failures: {
      approach: ['Если попутная машина снизила скорость или остановилась перед переходом, тоже снизьте скорость или остановитесь.', ['14.2']],
      pedestrian: ['Пешеход ещё пересекал вашу траекторию. Нужно уступить ему дорогу.', ['14.1']],
    },
  },
];

export const barrierAt = 2.5;
export const followingGap = (speed, leaderSpeed) => 2.4 + speed * 0.8 + Math.max(0, speed ** 2 - leaderSpeed ** 2) / (2 * normalDeceleration);

export function yellowSignal(episode) {
  if (episode.scenario.id === 'green-flashing-signal') {
    if (!episode.shown) return 'green';
    if (episode.seconds < 3) return 'flashing-green';
    return episode.seconds < 6 ? 'yellow' : episode.seconds < 10.5 ? 'red' : 'green';
  }
  if (episode.yellowAt === undefined) return 'green';
  const elapsed = episode.seconds - episode.yellowAt;
  return elapsed < 3 ? 'yellow' : elapsed < 7.5 ? 'red' : 'green';
}

export function redYellowSignal(episode) {
  const change = episode.variant.redSeconds - 2;
  return episode.seconds < change ? 'red' : episode.seconds < change + 2 ? 'red-yellow' : 'green';
}

export function evaluateSafety(episode, { along, side, front, kph, car, actor, forward, emergencyNeeded, dt, fail, finish }) {
  switch (episode.scenario.id) {
    case 'emergency-stop':
      if (along > -7 && along < barrierAt && car.bump === 'traffic' && Math.abs(side - actor.side) < 1.85) {
        fail();
        return finish();
      }
      if (along >= -37 && front <= barrierAt - 0.7 && Math.abs(side - actor.side) < 1.35 && kph < 0.38) {
        episode.stopped += dt;
        if (episode.stopped > 0.42) return finish();
      } else episode.stopped = 0;
      if (along > barrierAt + 4) return finish('aborted');
      break;
    case 'red-yellow-signal': {
      const inLane = side > 0 && side < 7.3;
      if (!episode.committed && inLane && front >= -8.4 && forward) {
        const signal = redYellowSignal(episode);
        if (signal !== 'green') fail(signal);
        episode.committed = true;
      }
      if (episode.committed && inLane && along >= 11) return finish();
      break;
    }
    case 'green-flashing-signal':
    case 'yellow-signal': {
      const inLane = side > 0 && side < 7.3;
      const flashing = episode.scenario.id === 'green-flashing-signal';
      if (!flashing && episode.yellowAt === undefined && inLane && along >= -20.5) {
        episode.yellowAt = episode.seconds;
        episode.canContinueOnYellow = normalStoppingDistance(car.speed, car.vehicle?.brake, roadGrip(car.surface ?? 'road', episode.variant.wet))
          > Math.max(0, -8.4 - front) + 0.15;
      }
      const signal = yellowSignal(episode);
      if (flashing && signal === 'yellow' && episode.canContinueOnYellow === undefined) {
        const { speed, position } = episode.signalApproach ?? { speed: car.speed, position: front };
        episode.canContinueOnYellow = normalStoppingDistance(speed, car.vehicle?.brake, roadGrip(car.surface ?? 'road', episode.variant.wet))
          > Math.max(0, -8.4 - position) + 0.15;
      }
      if (flashing) episode.signalApproach = { speed: car.speed, position: front };
      if (!episode.committed && inLane && front >= -8.4 && forward) {
        if (signal === 'red') fail('red');
        if (signal === 'yellow' && !episode.canContinueOnYellow) fail('yellow');
        episode.committed = true;
      }
      if (episode.committed && inLane && along >= 11) return finish();
      break;
    }
    case 'following-gap': {
      if (Math.abs(side - actor.side) > 1.55) {
        if (along > 18) return finish('aborted');
        break;
      }
      const gap = actor.along - along - 4.7;
      episode.safelyFollowed ??= 0;
      if (gap >= 0 && gap < 25 && car.speed > 2.4) {
        if (gap < followingGap(car.speed, episode.actorBraking ? 0 : actor.speed) || car.bump === 'traffic') {
          episode.closeTime = (episode.closeTime ?? 0) + dt;
          if (episode.closeTime > 0.65 || car.bump === 'traffic') fail();
        } else {
          episode.closeTime = 0;
          episode.safelyFollowed += dt;
        }
      } else episode.closeTime = 0;
      if (along > 18) return finish(episode.safelyFollowed > 1.25 ? 'passed' : 'aborted');
      break;
    }
    case 'smooth-slowdown':
      if (car.emergency && car.deceleration > 6.15 && kph > 2 && !emergencyNeeded) fail('harsh');
      if (front >= -3 && along < 14 && kph > 20.5) fail('speed');
      if (along >= 14 && side > 0 && side < 7.3) return finish();
      break;
    case 'crossing-occlusion':
      if (front >= -18 && front < -2.8 && side > 0 && side < 3.54) {
        episode.approachSpeed = Math.max(episode.approachSpeed ?? 0, kph);
        episode.slowedByCrossing ||= kph <= 15 || episode.approachSpeed - kph >= 2.5;
      }
      if (!episode.committed && front >= -2.8 && side > 0 && side < 3.54 && forward) {
        if (!episode.slowedByCrossing && kph > 15) fail('approach');
        episode.committed = true;
      }
      if (front >= -1.1 && along < 2 && forward && Math.abs(actor.side - side) < 1.9) fail('pedestrian');
      if (episode.committed && along >= 6 && side > 0 && side < 3.54) return finish();
      break;
  }
  return null;
}
