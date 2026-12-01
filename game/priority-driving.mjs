import { normalStoppingDistance, roadGrip } from './braking.mjs';

export const roundaboutLayout = { inner: 8.1, outer: 17.9, lane: 13.5, entry: -18.3 };

export const priorityDriving = [
  {
    id: 'roundabout-drive', title: 'Въезд на круг и первый съезд', category: 'Перекрёстки', location: 'junction', layout: 'roundabout', startSide: 4.9,
    rules: ['13.11(1)', 'sign:4.3'],
    instruction: 'Уступите автомобилю на круге, въезжайте в направлении стрелок и сверните на первом съезде.',
    pass: 'Вы выбрали свободный интервал, въехали на круг в указанном направлении и воспользовались первым съездом.',
    failures: {
      traffic: ['Автомобиль уже двигался по кругу. Въезжая с неглавной дороги, вы обязаны ему уступить.', ['13.11(1)']],
      direction: ['На обозначенном круговом перекрёстке нужно двигаться в направлении, указанном знаком.', ['sign:4.3']],
    },
  },
  {
    id: 'traffic-officer', title: 'Регулировщик при зелёном светофоре', category: 'Светофоры', location: 'junction',
    rules: ['6.10', '6.15'],
    instruction: 'Проедьте прямо. Ориентируйтесь на положение и жест регулировщика, даже когда светофор разрешает движение.',
    pass: 'Вы дождались разрешающего положения регулировщика и только затем проехали прямо.',
    fail: 'Со стороны груди или спины при опущенных либо разведённых руках проезд запрещён. Поднятая рука также запрещает движение в условиях этой попытки. Приоритет имеет сигнал регулировщика.',
  },
  {
    id: 'officer-raised', title: 'Регулировщик поднимает руку на подъезде', category: 'Светофоры', location: 'junction',
    startDistance: 34, rules: ['6.10', '6.13', '6.14'],
    instruction: 'Следите за жестом регулировщика. Когда он поднимет руку, остановитесь перед стоп-линией, если для этого достаточно обычного торможения.',
    pass: 'Вы учли жест регулировщика и возможность остановиться без экстренного торможения.',
    fail: 'При поднятой руке нужно остановиться перед линией, когда это возможно без экстренного торможения.',
  },
  {
    id: 'tram-priority-drive', title: 'Трамвай на регулируемом перекрёстке', category: 'Маршрутный транспорт', location: 'junction',
    rules: ['13.6'],
    instruction: 'Езжайте прямо на зелёный. Прежде чем выехать на пересечение, пропустите трамвай с разрешающим сигналом.',
    pass: 'Вы пропустили трамвай, которому одновременно с вами разрешено движение.',
    fail: 'При одновременном разрешении проезда трамвай в этих условиях имеет преимущество. Въезд создал конфликт траекторий.',
  },
  {
    id: 'bus-departure-drive', title: 'Автобус отъезжает от остановки', category: 'Маршрутный транспорт', location: 'street',
    rules: ['18.3', 'sign:5.16', 'marking:1.17.1'],
    instruction: 'Автобус у обозначенной остановки включит левый поворотник. Освободите ему место для выезда в вашу полосу.',
    pass: 'Автобус смог начать движение от обозначенной остановки без помех с вашей стороны.',
    fail: 'Вы помешали автобусу начать движение от обозначенной остановки в населённом пункте.',
  },
  {
    id: 'main-road-bend-drive', title: 'Главная дорога поворачивает направо', category: 'Перекрёстки', location: 'junction',
    rules: ['13.10', '13.11', 'sign:8.13'],
    instruction: 'Проедьте прямо. Сверьтесь с табличкой направления главной дороги и пропустите автомобиль справа.',
    pass: 'Вы учли, что обе машины на главной, и пропустили автомобиль справа.',
    fail: 'У обеих машин знак главной дороги. Между собой они применяют правила равнозначного перекрёстка, поэтому нужно уступить автомобилю справа.',
  },
  {
    id: 'finishing-green', title: 'Кто завершает проезд на вашем зелёном', category: 'Перекрёстки', location: 'junction',
    rules: ['6.2', '13.8'],
    instruction: 'Дождитесь зелёного и дайте машине закончить пересечение перекрёстка. Затем проедьте прямо.',
    pass: 'Вы въехали на разрешающий сигнал и пропустили машину, заканчивавшую предыдущую фазу.',
    failures: {
      signal: ['Вы пересекли стоп-линию на запрещающий сигнал.', ['6.2']],
      traffic: ['Даже после включения зелёного завершать проезд первыми должны участники, уже находящиеся на перекрёстке.', ['13.8']],
    },
  },
  {
    id: 'second-light', title: 'Вторая стоп-линия на перекрёстке', category: 'Светофоры', location: 'junction',
    rules: ['13.7', 'marking:1.12'],
    instruction: 'Въезжайте по первому зелёному. На выходе следуйте второму светофору перед его стоп-линией.',
    pass: 'Вы проехали первый светофор по зелёному и соблюли сигнал второго, у которого есть своя стоп-линия.',
    fail: 'Второй светофор регулирует движение у отдельной стоп-линии. Первый зелёный не разрешает пересечь её на красный.',
  },
  {
    id: 'uncontrolled-left', title: 'Левый поворот на равнозначном перекрёстке', category: 'Перекрёстки', location: 'junction',
    rules: ['13.12'],
    instruction: 'На перекрёстке без светофора и знаков приоритета поверните налево после проезда встречного автомобиля.',
    pass: 'Вы пропустили встречный автомобиль, ехавший прямо по равнозначной дороге, и выполнили поворот.',
    fail: 'При левом повороте на равнозначных дорогах нужно уступить встречному транспорту, который едет прямо или направо.',
  },
  {
    id: 'turning-pedestrian', title: 'Пешеход на улице, куда вы поворачиваете', category: 'Пешеходы', location: 'junction', startSide: 5.15,
    rules: ['13.1'],
    instruction: 'Поверните направо и уступите пешеходу на дороге, на которую вы въезжаете.',
    pass: 'Вы повернули направо, уступив человеку, пересекавшему дорогу по вашему новому направлению.',
    fail: 'При повороте направо нужно уступить пешеходу на дороге, на которую вы поворачиваете.',
  },
];

export const officerPhase = (seconds) => seconds < 7.75 ? 'front' : seconds < 9.15 ? 'raised' : 'side';
export function raisedHandPhase(episode) {
  return episode.handRaisedAt !== undefined && episode.seconds - episode.handRaisedAt < 5.4 ? 'raised' : 'side';
}

export const finishingGreenAt = 5.5;

export function circleActor(seconds) {
  const angularSpeed = 0.45;
  const angle = -1.37 + seconds * angularSpeed;
  const gap = Math.atan2(Math.sin(angle), Math.cos(angle));
  return { side: roundaboutLayout.lane * Math.sin(angle), along: -roundaboutLayout.lane * Math.cos(angle),
    relativeYaw: -Math.PI / 2 + angle, kind: 'circle-car', speed: angularSpeed * roundaboutLayout.lane,
    entryConflict: gap >= -1.15 && gap <= 0.56 };
}

export function busActor(episode) {
  const seconds = episode.busSeconds ?? 0;
  const fraction = Math.min(1, seconds / 3.15);
  const eased = fraction * fraction * (3 - 2 * fraction);
  return {
    side: 5.62 - 3.78 * eased, along: 5.2 + Math.max(0, seconds * 4.1 - 0.35),
    yaw: episode.origin.yaw + Math.sin(fraction * Math.PI) * 0.40,
    kind: 'bus', speed: seconds > 0 ? 4.1 : 0,
    indicator: episode.seconds > 2.1 && fraction < 1 ? 'left' : null,
  };
}

export function progressPriority(episode, state) {
  const { along, side, front, forward, car, actor, dt, fail, finish } = state;
  const straightLane = side > 0 && side < 7.55;
  switch (episode.scenario.id) {
    case 'roundabout-drive': {
      const radius = Math.hypot(side, along);
      const angle = Math.atan2(side, -along);
      if (!episode.committed && forward && straightLane && front >= roundaboutLayout.entry && along < -8) {
        if (actor.entryConflict) fail('traffic');
        episode.committed = true;
      }
      if (episode.committed && radius >= roundaboutLayout.inner && radius <= roundaboutLayout.outer + 1.25) {
        if (Math.sin(car.yaw - episode.origin.yaw) > 0.48 && angle < -0.12 && along < -5) fail('direction');
        if (angle > 0.72 && angle < 1.79) episode.onCircle = true;
      }
      if (episode.onCircle && side > roundaboutLayout.outer + 2.7 && along > -7.4 && along < -0.15
          && Math.sin(car.yaw - episode.origin.yaw) < -0.58) return finish();
      if (episode.seconds > 110 || radius > 49 && along > -30) return finish('aborted');
      return null;
    }
    case 'traffic-officer':
      if (!episode.committed && straightLane && front >= -8.4 && forward) {
        if (officerPhase(episode.seconds) !== 'side') fail();
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 11) return finish();
      break;
    case 'officer-raised':
      if (episode.handRaisedAt === undefined && straightLane && along >= episode.variant.raiseAlong) {
        episode.handRaisedAt = episode.seconds;
        episode.canContinueRaised = normalStoppingDistance(car.speed, car.vehicle?.brake, roadGrip(car.surface ?? 'road', false))
          > Math.max(0, -8.4 - front) + 0.15;
      }
      if (!episode.committed && straightLane && front >= -8.4 && forward) {
        if (raisedHandPhase(episode) === 'raised' && !episode.canContinueRaised) fail();
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 11) return finish();
      break;
    case 'tram-priority-drive':
      if (!episode.committed && straightLane && front >= -6.2 && forward) {
        const closing = actor.side - side;
        if (closing > -7.4 && closing < 18.5) fail();
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 12) return finish();
      break;
    case 'bus-departure-drive': {
      const inBusLane = side > 0.3 && side < 4.2;
      const gap = actor.along - front;
      const waiting = episode.seconds >= 2.1 && !episode.busSeconds;
      const canLeave = waiting && (gap > 15.5 || (gap > 7 && car.speed < 0.25));
      if (canLeave || episode.busSeconds) {
        const busSeconds = (episode.busSeconds ?? 0) + dt;
        episode.actorBraking = Boolean(state.vehicleBlocked?.(busActor({ ...episode, busSeconds })));
        if (!episode.actorBraking) episode.busSeconds = busSeconds;
      }
      if (inBusLane && forward && along > -11 && along < 8 && (waiting || episode.busSeconds < 2.05) && gap < 12) fail();
      if ((episode.busSeconds > 4.5 && along > 10) || along > 22) return finish();
      break;
    }
    case 'main-road-bend-drive':
      if (!episode.committed && straightLane && front >= -5.5 && forward) {
        if (actor.side > side - 5 && actor.side < side + episode.variant.otherSpeed * 2.6) fail();
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 11) return finish();
      break;
    case 'finishing-green':
      if (!episode.committed && straightLane && front >= -8.4 && forward) {
        if (episode.seconds < finishingGreenAt) fail('signal');
        else if (actor.side > side - 5 && actor.side < side + episode.variant.otherSpeed * 1.7) fail('traffic');
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 11) return finish();
      break;
    case 'second-light':
      if (!episode.committed && straightLane && front >= 7.6 && forward) {
        if (episode.seconds < episode.variant.redSeconds) fail();
        episode.committed = true;
      }
      if (episode.committed && straightLane && along >= 16.5) return finish();
      break;
    case 'turning-pedestrian':
      if (Math.sin(car.yaw - episode.origin.yaw) < -0.5 && forward && side >= 7.9 && side < 10.9 && Math.abs(along) < 7.5) {
        if (Math.abs(actor.along - along) < 2.1) fail();
        episode.committed = true;
      }
      if (episode.committed && side > 12.4 && along <= -0.15) return finish();
      break;
  }
  return null;
}
