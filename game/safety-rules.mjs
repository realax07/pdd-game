export const safetyDriving = [
  {
    id: 'emergency-stop', title: 'Торможение перед препятствием', category: 'Скорость', location: 'street',
    practiceOnly: true, startDistance: 43, rules: ['10.1', '10.5'],
    instruction: 'В вашей полосе препятствие. Остановитесь перед ним. При угрозе столкновения удерживайте B для экстренного торможения.',
    pass: 'Вы остановились до препятствия. Если иначе столкновения не избежать, резкое торможение допустимо.',
    fail: 'Вы подошли к препятствию слишком быстро. При обнаружении опасности снижайте скорость вплоть до остановки.',
  },
  {
    id: 'yellow-signal', title: 'Жёлтый перед стоп-линией', category: 'Светофоры', location: 'junction',
    practiceOnly: true, startDistance: 35, rules: ['6.2', '6.14'],
    instruction: 'Продолжайте по своей полосе. На жёлтый оцените, хватит ли места для плавной остановки перед линией.',
    pass: 'Вы учли, хватало ли места для остановки в момент включения жёлтого.',
    failures: {
      yellow: ['При включении жёлтого вы ещё могли остановиться перед линией без экстренного торможения.', ['6.2', '6.14']],
      red: ['Вы пересекли стоп-линию после включения красного.', ['6.2']],
    },
  },
  {
    id: 'following-gap', title: 'Безопасная дистанция в потоке', category: 'Расположение на дороге', location: 'street',
    practiceOnly: true, rules: ['9.10'],
    instruction: 'Держитесь за автомобилем в своей полосе. Оставляйте место для торможения и не обгоняйте в этом упражнении.',
    pass: 'Вы оставили запас для торможения и сохранили дистанцию до машины впереди.',
    fail: 'Дистанции до автомобиля впереди не хватало для безопасного торможения в условиях задачи.',
  },
];

export const barrierAt = 2.5;
export const followingGap = (speed, leaderSpeed) => 2.4 + speed * 0.8 + Math.max(0, speed ** 2 - leaderSpeed ** 2) / 11.2;

export function yellowSignal(episode) {
  if (episode.yellowAt === undefined) return 'green';
  const elapsed = episode.seconds - episode.yellowAt;
  return elapsed < 3 ? 'yellow' : elapsed < 7.5 ? 'red' : 'green';
}

export function evaluateSafety(episode, { along, side, front, kph, car, actor, forward, dt, fail, finish }) {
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
    case 'yellow-signal': {
      const inLane = side > 0 && side < 7.3;
      if (episode.yellowAt === undefined && inLane && along >= -20.5) {
        episode.yellowAt = episode.seconds;
        episode.canContinueOnYellow = car.speed ** 2 / 11.2 > Math.max(0, -8.4 - front) + 0.15;
      }
      if (!episode.committed && inLane && front >= -8.4 && forward) {
        const signal = yellowSignal(episode);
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
  }
  return null;
}
