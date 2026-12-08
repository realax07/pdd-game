export const crossingDriving = [
  {
    id: 'pedestrian-green', title: 'Пешеход заканчивает переход на ваш зелёный', category: 'Пешеходы', location: 'street',
    rules: ['6.2', '14.3'],
    instruction: 'Остановитесь на красный. Когда включится зелёный, дайте пешеходу закончить переход и только затем продолжайте.',
    pass: 'Вы дождались разрешающего сигнала и дали пешеходу закончить переход на вашей стороне дороги.',
    failures: {
      signal: ['Вы пересекли стоп-линию на запрещающий сигнал.', ['6.2']],
      pedestrian: ['Зелёный для машин уже включился, но пешеход ещё не закончил переход на вашей стороне дороги.', ['14.3']],
    },
  },
  {
    id: 'crosswalk-queue', title: 'Затор сразу за «зеброй»', category: 'Пешеходы', location: 'street',
    rules: ['14.4'],
    instruction: 'Оставайтесь в левой попутной полосе. Подождите перед «зеброй», пока за ней освободится место для всей машины.',
    pass: 'Вы дождались места за переходом и проехали «зебру» целиком.',
    fail: 'За переходом не хватало места для всей машины. Такой въезд перекрывает «зебру».',
  },
  {
    id: 'white-cane', title: 'Пешеход с белой тростью', category: 'Пешеходы', location: 'street',
    rules: ['14.5'],
    instruction: 'Пешеход подаёт сигнал белой тростью. Пропустите его, даже если в этом месте нет «зебры».',
    pass: 'Вы пропустили пешехода с белой тростью вне обозначенного перехода.',
    fail: 'Пешеход с белой тростью имеет преимущество и вне обозначенного перехода.',
  },
  {
    id: 'tram-boarding', title: 'Посадка и высадка у трамвая', category: 'Пешеходы', location: 'street',
    rules: ['14.6', 'sign:5.17', 'marking:1.17.2'], startDistance: 34, startSide: 5.25,
    instruction: 'Пропустите людей между трамваем и тротуаром. Следите за табло на вагоне.',
    pass: 'Вы дали пассажиру пройти и въехали в зону остановки, когда проезд был разрешён.',
    failures: {
      display: ['При включённом табло «Внимание, пассажир!» нужно остановиться перед жёлтой разметкой и дождаться выключения табло.', ['14.6', 'marking:1.17.2']],
      passenger: ['Уступите человеку, который идёт по проезжей части к дверям трамвая или от них.', ['14.6']],
    },
  },
  {
    id: 'tram-unmarked', title: 'Трамвайная остановка без разметки', category: 'Пешеходы', location: 'street',
    rules: ['14.6', 'sign:5.17'], startDistance: 34, startSide: 5.25,
    instruction: 'На остановке нет жёлтой разметки. При включённом табло остановитесь перед трамваем. Продолжайте, когда табло погаснет и проезжая часть освободится.',
    pass: 'Вы дождались, пока пассажир освободит дорогу и табло погаснет.',
    failures: {
      display: ['На остановке без разметки 1.17.2 при включённом табло нужно остановиться перед трамваем.', ['14.6']],
      passenger: ['Уступите человеку, который идёт по проезжей части к дверям трамвая или от них.', ['14.6']],
    },
  },
  {
    id: 'tram-platform', title: 'Пассажиры на посадочной площадке', category: 'Пешеходы', location: 'street',
    rules: ['14.6', 'sign:5.17', 'marking:1.17.2'], startDistance: 34, startSide: 5.25,
    instruction: 'Уступите пассажиру на пути между посадочной площадкой и трамваем. При включённом табло остановитесь перед жёлтой разметкой.',
    pass: 'Вы уступили пассажиру между площадкой и трамваем и проехали остановку, когда проезд был разрешён.',
    failures: {
      display: ['При включённом табло нужно остановиться перед жёлтой разметкой. Дождитесь выключения табло и освобождения дороги.', ['14.6', 'marking:1.17.2']],
      passenger: ['Уступите человеку, который идёт от площадки к трамваю или от дверей трамвая к площадке.', ['14.6']],
    },
  },
  {
    id: 'school-bus-crossing', title: 'Ребёнок выходит из-за школьного автобуса', category: 'Пешеходы',
    location: 'street', startDistance: 27, rules: ['14.7'],
    instruction: 'Впереди школьный автобус с аварийкой. Снизьте скорость и уступите ребёнку, выходящему из-за автобуса.',
    pass: 'Вы замедлились у школьного автобуса и позволили ребёнку безопасно пройти.',
    failures: {
      approach: ['При приближении к остановившемуся школьному автобусу с аварийкой нужно снизить скорость.', ['14.7']],
      pedestrian: ['При необходимости остановитесь и пропустите детей перед продолжением движения.', ['14.7']],
    },
  },
  {
    id: 'residential-exit', title: 'Выезд из жилой зоны', category: 'Жилые зоны', location: 'street', startDistance: 36,
    rules: ['17.3', '10.2', 'sign:5.21', 'sign:5.22'],
    instruction: 'Держите до 20 км/ч до знака выезда. Пропустите участников движения на тротуаре и улице, затем выезжайте.',
    pass: 'Вы соблюли ограничение жилой зоны и выехали, когда путь освободился.',
    failures: {
      speed: ['В жилой зоне действует ограничение 20 км/ч до знака выезда.', ['10.2']],
      vehicle: ['При выезде из жилой зоны нужно уступить транспорту на улице.', ['17.3']],
      pedestrian: ['При выезде из жилой зоны нужно уступить пешеходу, проходящему у выезда.', ['17.3']],
    },
  },
  {
    id: 'courtyard-exit-drive', title: 'Выезд из двора без знаков', category: 'Жилые зоны', location: 'street', startDistance: 36,
    rules: ['17.3', '17.4', '8.3', '10.2'],
    instruction: 'Держите до 20 км/ч во дворе. Перед выездом пропустите пешеходов на тротуаре и транспорт на улице.',
    pass: 'Вы соблюли дворовое ограничение скорости и выехали, когда путь освободился.',
    failures: {
      speed: ['Во дворе действует ограничение 20 км/ч.', ['10.2', '17.4']],
      vehicle: ['При выезде из двора нужно уступить транспорту на улице.', ['8.3', '17.3', '17.4']],
      pedestrian: ['При выезде из двора нужно уступить пешеходу, проходящему у выезда.', ['8.3', '17.3', '17.4']],
    },
  },
  {
    id: 'residential-shortcut-drive', title: 'Маршрут мимо жилой зоны', category: 'Жилые зоны', location: 'street',
    startDistance: 24, startSide: 5.25, rules: ['17.2'],
    instruction: 'Цель на боковой улице. Проезжайте мимо въезда во двор и поверните направо на светофоре. Маршрут отмечен на мини-карте.',
    pass: 'Вы доехали до цели по улицам общего пользования.',
    fail: 'Вы въехали в жилую зону через один въезд и выехали через другой по пути к цели за пределами двора.',
  },
  {
    id: 'residential-idle-parking', title: 'Стоянка во дворе', category: 'Жилые зоны', location: 'street',
    startDistance: 0, startSide: 0, rules: ['17.2'],
    instruction: 'Вы ждёте во дворе дольше пяти минут. Заглушите двигатель кнопкой «Двигатель» или клавишей I. Пять минут в упражнении проходят за 15 секунд.',
    pass: 'Во время стоянки двигатель был выключен.',
    fail: 'На стоянке в жилой зоне двигатель остался включён.',
  },
  {
    id: 'residential-pedestrian', title: 'Пешеход на проезжей части в жилой зоне', category: 'Пешеходы', location: 'street',
    rules: ['10.2', '17.1'],
    instruction: 'В жилой зоне снизьте скорость до 20 км/ч. Уступите пешеходу, идущему по проезжей части.',
    pass: 'Вы соблюдали ограничение жилой зоны и дали пешеходу освободить вашу траекторию.',
    failures: {
      speed: ['В жилой зоне допустимая скорость — 20 км/ч.', ['10.2']],
      pedestrian: ['Пешеходы в жилой зоне имеют преимущество и на проезжей части.', ['17.1']],
    },
  },
  {
    id: 'rail-queue', title: 'Затор за железнодорожным переездом', category: 'Железнодорожные переезды',
    location: 'street', rules: ['15.3'],
    instruction: 'Дождитесь, пока за рельсами будет достаточно места для всей машины. Проедьте переезд, когда очередь тронется.',
    pass: 'Вы дождались свободного места за путями и проехали переезд целиком.',
    fail: 'Вы въехали на переезд, когда за путями не хватало места для всей машины.',
  },
  {
    id: 'unbarred-rail', title: 'Поезд на переезде без шлагбаума', category: 'Железнодорожные переезды', location: 'street',
    rules: ['15.3', '15.4', 'sign:1.3.1'],
    instruction: 'К переезду приближается поезд. Здесь нет шлагбаума, светофора, знака STOP и стоп-линии. Остановитесь не ближе 10 м до ближайшего рельса.',
    pass: 'Вы проехали, когда путь был свободен. Пока проезд запрещён, нужно остановиться не ближе 10 м до ближайшего рельса.',
    failures: {
      approach: ['При запрете проезда и отсутствии стоп-линии, знака STOP, светофора и шлагбаума остановитесь не ближе 10 м до ближайшего рельса.', ['15.4']],
      tracks: ['При приближении поезда выезд на переезд запрещён.', ['15.3']],
    },
  },
];

export const zebraEdge = 1.7;
export const controlledCrossingLine = -5.6;
export const unbarredStop = -10.74;
export const schoolBus = { side: 5.72, along: -7.1, crossingAt: 0.9, length: 11.8, width: 2.51, model: 'schoolbus', color: 0xe9b238 };
export const tram = { lane: 1.83, length: 12.6, width: 2.62, model: 'tram', color: 0xb85448 };
export const tramStopZone = { start: -9.5, end: 9.5, door: -2.58 };

export function tramStopLine(site) {
  return site?.marked === false ? -tram.length / 2 : tramStopZone.start;
}

export function tramBoarding(episode, time = episode.boardingTime ?? 0) {
  const { variant, origin } = episode;
  const roadHalf = episode.site?.street.half ?? 7.3;
  const platform = episode.site?.platform;
  const curb = platform ? platform.near + 0.43 : roadHalf + 1.05;
  const door = tram.lane + tram.width / 2;
  const motion = Math.max(0, time - 0.7);
  const travel = (curb - door) / variant.walkingSpeed;
  const done = motion >= travel;
  const fraction = Math.min(1, motion / travel);
  const alight = variant.tramAlight;
  const side = alight ? door + (curb - door) * fraction : curb - (curb - door) * fraction;
  const passenger = {
    side, along: tramStopZone.door + (alight ? Math.min(15, Math.max(0, motion - travel) * 1.25) : 0),
    yaw: alight && done ? origin.yaw : origin.yaw + (alight ? -Math.PI / 2 : Math.PI / 2),
    kind: 'person', walking: motion > 0 && (!done || alight && motion - travel < 12), visible: alight || !done,
  };
  return { passenger, display: variant.tramDisplay && time < 0.7 + travel + 1.4,
    inRoad: !done && side <= (platform?.near ?? roadHalf) + 0.15, doors: !done, done };
}

export function crossingSignal(episode) {
  if (episode.site && episode.seconds < 2.2) return 'yellow';
  return episode.seconds < episode.variant.crossingGreenAt + (episode.site ? 2.2 : 0) ? 'red' : 'green';
}

export function unbarredRail(episode) {
  const trainSide = 43 - Math.max(0, episode.seconds - 0.5) * episode.variant.trainSpeed;
  return { trainSide, closed: trainSide > -23 };
}

export function crossingActor(episode, time) {
  const { id } = episode.scenario;
  const yaw = episode.origin.yaw;
  if (episode.site?.kind === 'tramStop') return episode.shown ? tramBoarding(episode).passenger : null;
  if (id === 'school-bus-crossing') {
    const walking = Math.max(0, time - (episode.schoolArrival ?? Infinity) - episode.variant.childDelay);
    const side = Math.max(-8.8, 8.5 - walking * episode.variant.walkingSpeed);
    return { side, along: schoolBus.crossingAt, yaw: yaw + Math.PI / 2, kind: 'person',
      scale: 0.74, walking: walking > 0 && side > -8.8 };
  }
  if (id === 'crosswalk-queue' || id === 'rail-queue') {
    const afterRelease = Math.max(0, time - episode.variant.queueRelease);
    const speed = Math.min(6.4, afterRelease * 2.4);
    const distance = afterRelease <= 2.67 ? 1.2 * afterRelease ** 2 : 1.2 * 2.67 ** 2 + 6.4 * (afterRelease - 2.67);
    const position = id === 'rail-queue' ? 6.1 : 5.7;
    return { side: 1.83, along: position + distance, yaw, kind: 'car', speed, length: 4.76, width: 1.99 };
  }
  if (id === 'residential-pedestrian') {
    const walking = Math.max(0, time - 0.25);
    const side = Math.min(8.8, 1.8 + Math.max(0, walking - 3.6) * 1.45);
    return { side, along: -1.8 + Math.min(3.6, walking) * 1.25, yaw: walking < 3.6 ? yaw : yaw - Math.PI / 2,
      kind: 'person', walking: walking > 0 && side < 8.8 };
  }
  if (id === 'pedestrian-green' || id === 'white-cane') {
    const cane = id === 'white-cane';
    const walking = Math.max(0, time - (cane ? 1.45 : 0.7 + (episode.site ? 2.2 : 0)));
    const curb = (episode.roadHalf ?? 7.3) + 1.1;
    const side = Math.max(-curb - 0.4, curb - walking * episode.variant.walkingSpeed);
    return { side, along: 0, yaw: yaw + Math.PI / 2, kind: 'person', cane, walking: walking > 0 && side > -curb - 0.4 };
  }
  return null;
}

export function queueBlocksCrossing(actor, vehicleLength = 4.64, edge = zebraEdge) {
  return actor.along - actor.length / 2 - edge < vehicleLength + 0.3;
}

export function evaluateCrossing(episode, { along, side, front, kph, car, actor, forward, fail, finish }) {
  const id = episode.scenario.id;
  const inLane = side > 0 && side < 7.3;
  const rear = along - (car.length ?? 4.4) / 2;
  const approachingPedestrian = (halfLength) => forward && front >= actor.along - halfLength && rear < actor.along + halfLength;
  switch (id) {
    case 'tram-boarding':
    case 'tram-unmarked':
    case 'tram-platform': {
      const { inRoad, display, done } = tramBoarding(episode);
      const half = episode.site?.street.half ?? 7.3;
      const width = (car.width ?? 1.9) / 2;
      const inStopApproach = side > 0.15 && side < half && Math.cos(car.yaw - episode.origin.yaw) > 0.75;
      const passedLine = front > tramStopLine(episode.site) + 0.04 && rear < tramStopZone.end;
      if (inStopApproach && display && passedLine) fail('display');
      if (inRoad && front >= actor.along - 1.1 && rear <= actor.along + 0.5
        && Math.abs(actor.side - side) <= width + 0.64 && (Math.abs(car.speed) > 0.08 || car.bump === 'traffic')) fail('passenger');
      if (inStopApproach && rear > tramStopZone.end) return finish(done || episode.violations.size ? 'passed' : 'aborted');
      break;
    }
    case 'pedestrian-green':
      if (inLane && !episode.committed && front >= controlledCrossingLine && forward) {
        episode.committed = true;
        const signal = crossingSignal(episode);
        if (signal === 'red' || signal === 'yellow' && !episode.canContinueOnYellow) fail('signal');
      }
      if (inLane && approachingPedestrian(zebraEdge) && actor.side <= 7.55 && actor.side > -0.85) fail('pedestrian');
      if (episode.committed && inLane && rear >= zebraEdge) return finish();
      break;
    case 'rail-queue':
    case 'crosswalk-queue': {
      const edge = id === 'rail-queue' ? 1.95 : zebraEdge;
      if (side > 0 && side < 3.54) {
        if (front >= -edge && forward && !episode.committed) {
          episode.committed = true;
          if (queueBlocksCrossing(actor, car.length, edge)) fail();
        }
      } else if (side >= 3.54) {
        // The parallel lane is open. Going around safely is a valid choice.
        if (front >= -edge && forward) episode.committed = true;
      }
      if (episode.committed && inLane && rear >= edge) return finish();
      break;
    }
    case 'white-cane':
      if (inLane && approachingPedestrian(1.2) && actor.side > side - 1.45) fail();
      if (inLane && rear >= 2) return finish();
      break;
    case 'school-bus-crossing': {
      const passingLane = side > 0 && side < 3.55;
      if (inLane && front >= -16) episode.schoolArrival ??= episode.seconds;
      if (passingLane && !episode.committed) {
        episode.approachSpeed = Math.max(episode.approachSpeed ?? 0, kph);
        if (front >= schoolBus.crossingAt - 3.2 && forward) {
          if (kph > 14 && episode.approachSpeed - kph < 2.5) fail('approach');
          episode.committed = true;
        }
      }
      if (passingLane && approachingPedestrian(1.25) && actor.side > side - 1.55) fail('pedestrian');
      if (episode.committed && passingLane && rear >= schoolBus.crossingAt + 2.4) return finish();
      break;
    }
    case 'residential-pedestrian':
      if (front >= -18 && rear < 18 && kph > 20.5) fail('speed');
      if (inLane && approachingPedestrian(1.8) && Math.abs(actor.side - side) < 1.62) fail('pedestrian');
      if (inLane && rear >= 18) return finish();
      break;
    case 'unbarred-rail':
      if (inLane && unbarredRail(episode).closed) {
        if (front > unbarredStop + 1e-6) fail('approach');
        if (front >= -1.65) fail('tracks');
      }
      if (inLane && rear >= 3) return finish();
      break;
  }
  return null;
}
