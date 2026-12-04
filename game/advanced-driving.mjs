export const advancedDriving = [
  {
    id: 'bus-lane-turn', title: 'Правый поворот через выделенную полосу', category: 'Маршрутный транспорт', location: 'junction', startDistance: 81,
    rules: ['18.2', '8.4', '6.2', 'sign:5.14.1', 'marking:1.23.1'],
    instruction: 'Поверните направо на ближайшем перекрёстке. Перестройтесь через прерывистую, уступите автобусу и дождитесь разрешающего сигнала.',
    pass: 'Вы въехали через прерывистую разметку и повернули с правой полосы. Автобус мог продолжать движение.',
    failures: {
      solid: ['Заезжайте на выделенную полосу для поворота там, где начинается прерывистая линия.', ['18.2', 'sign:5.14.1']],
      traffic: ['При перестроении уступите автобусу, который уже движется по выделенной полосе.', ['8.4']],
      through: ['Проезд прямо по выделенной полосе запрещён для обычного легкового автомобиля.', ['18.2', 'sign:5.14.1']],
      'turn-lane': ['Перед правым поворотом перестройтесь на выделенную полосу через прерывистую линию.', ['18.2']],
      signal: ['Вы пересекли стоп-линию на запрещающий сигнал.', ['6.2']],
    },
  },
  {
    id: 'mandatory-stop', title: 'Проезд под знак STOP', category: 'Перекрёстки', location: 'junction', rules: ['sign:2.5', 'marking:1.12'],
    instruction: 'Полностью остановитесь перед стоп-линией, проверьте дорогу и продолжите движение прямо.',
    pass: 'Вы полностью остановились перед линией. После проверки свободной дороги можно продолжить.',
    fail: 'Перед знаком 2.5 и стоп-линией нужно полностью остановиться. Медленный проезд считается движением.',
  },
  {
    id: 'flashing-junction', title: 'Жёлтый мигающий светофор', category: 'Светофоры', location: 'junction', rules: ['6.2', '13.3', '13.9', 'sign:2.4'],
    instruction: 'Светофор мигает жёлтым. Уступите транспорту на главной дороге и проедьте перекрёсток.',
    pass: 'Вы учли мигающий жёлтый и проехали со второстепенной дороги, уступив при необходимости.',
    failures: {
      decision: ['На мигающем жёлтом действует знак приоритета. Уступите автомобилю на главной дороге.', ['13.3', '13.9', 'sign:2.4']],
    },
  },
  {
    id: 'flashing-stop', title: 'Знак STOP при мигающем жёлтом', category: 'Светофоры', location: 'junction',
    rules: ['6.2', '13.3', '13.9', 'sign:2.5', 'marking:1.12'],
    instruction: 'На мигающем жёлтом остановитесь перед стоп-линией. Уступите транспорту на главной дороге и продолжайте.',
    pass: 'Вы полностью остановились перед линией и выехали, когда главная дорога была свободна.',
    failures: {
      stop: ['На мигающем жёлтом действует знак STOP. Перед стоп-линией нужна полная остановка.', ['13.3', 'sign:2.5', 'marking:1.12']],
      traffic: ['После остановки нужно уступить транспорту на главной дороге.', ['13.9']],
    },
  },
  {
    id: 'blocked-junction', title: 'Затор за перекрёстком', category: 'Перекрёстки', location: 'junction', rules: ['13.2', 'marking:1.26'],
    instruction: 'Езжайте прямо. Дождитесь, когда за перекрёстком освободится место для вашей машины.',
    pass: 'Вы дождались свободного места за перекрёстком и проехали без остановки поперёк движения.',
    fail: 'Вы въехали при заторе. За перекрёстком не хватало места, и остановка помешала бы поперечному движению.',
  },
  {
    id: 'arrow-right', title: 'Стрелка направо при красном', category: 'Светофоры', location: 'junction', rules: ['6.3', '13.5'],
    instruction: 'Займите правую полосу и поверните по стрелке. Уступите транспорту, который едет с других направлений.',
    pass: 'Вы повернули по дополнительной секции, пропустив автомобиль с другого направления.',
    failures: {
      direction: ['Разрешение дополнительной секции действует только в направлении стрелки.', ['6.3']],
      traffic: ['При основном красном и включённой стрелке нужно уступать транспорту с других направлений.', ['13.5']],
    },
  },
  {
    id: 'mandatory-right', title: 'Предписывающий знак «Направо»', category: 'Манёвры', location: 'junction', rules: ['sign:4.1.2', '8.1', '8.5', '8.6'],
    instruction: 'Заблаговременно займите правую полосу, включите поворотник и поверните направо в правую полосу новой дороги.',
    pass: 'Вы заняли крайнее положение, подали сигнал и завершили правый поворот по своей стороне дороги.',
    failures: {
      direction: ['На этом перекрёстке знак разрешает движение только направо.', ['sign:4.1.2']],
      lane: ['Заблаговременно займите крайнее правое положение перед поворотом.', ['8.5']],
      indicator: ['Перед поворотом нужно предупредить участников указателем направления.', ['8.1']],
      exit: ['Заканчивайте правый поворот на своей стороне дороги по возможности ближе к правому краю.', ['8.6']],
    },
  },
  {
    id: 'rail-crossing', title: 'Закрытый железнодорожный переезд', category: 'Железнодорожные переезды', location: 'street', rules: ['15.3', '15.4'],
    instruction: 'Дождитесь полного открытия шлагбаума и погасших красных сигналов. При запрете остановитесь перед стоп-линией.',
    pass: 'Вы остались за стоп-линией при запрете и пересекли рельсы после открытия переезда.',
    fail: 'Открывающийся шлагбаум или запрещающий сигнал требует дождаться разрешения перед стоп-линией.',
  },
  {
    id: 'parking-crossing', title: 'Остановка рядом с «зеброй»', category: 'Остановка и стоянка', location: 'street', rules: ['12.4'],
    instruction: 'Остановитесь для посадки у правого края рядом с переходом. Учтите, с какой стороны действует запрет.',
    pass: 'Машина остановилась вне перехода и вне пяти метров перед ним по направлению движения.',
    fail: 'На переходе и ближе пяти метров перед ним остановка запрещена.',
  },
  {
    id: 'residential-speed', title: 'Скорость в жилой зоне', category: 'Скорость', location: 'street', rules: ['10.2', 'sign:5.21', 'sign:5.22'],
    instruction: 'Въезжайте под знак жилой зоны. Соблюдайте её ограничение до знака выезда.',
    pass: 'На участке в жилой зоне скорость не превысила 20 км/ч.',
    fail: 'В жилой зоне допустимая скорость — 20 км/ч, в том числе при свободной дороге.',
  },
  {
    id: 'start-from-curb', title: 'Начало движения от тротуара', category: 'Манёвры', location: 'street', rules: ['8.1', '8.2'], startSide: 5.85, startDistance: 24,
    instruction: 'Подайте левый указатель, пропустите машину в полосе и плавно начните движение от края дороги.',
    pass: 'Вы предупредили о начале движения и заняли полосу, не помешав попутной машине.',
    failures: {
      indicator: ['Левый указатель нужно включить до начала движения и манёвра.', ['8.1', '8.2']],
      traffic: ['Начало движения должно быть безопасным. Дождитесь, пока машина в полосе проедет.', ['8.1']],
    },
  },
  {
    id: 'running-lights', title: 'Свет при движении днём', category: 'Световые приборы', location: 'street', rules: ['19.5'], startDistance: 24,
    instruction: 'Используйте ближний свет (L) и проедьте прямо по улице.',
    pass: 'Перед выездом вы включили ближний свет и оставили его включённым во время движения.',
    fail: 'Во время дневного движения автомобиль должен обозначаться ближним светом или дневными ходовыми огнями.',
  },
  {
    id: 'breakdown-hazard', title: 'Вынужденная остановка и аварийка', category: 'Аварийная сигнализация', location: 'street', rules: ['7.1'],
    instruction: 'Вы почувствовали неисправность. Остановитесь у правого края и предупредите других водителей.',
    pass: 'При вынужденной остановке вы обозначили машину аварийной сигнализацией.',
    fail: 'Вы остановились из-за неисправности, но не обозначили машину аварийной сигнализацией.',
  },
];

export function evaluateAdvanced(episode, state) {
  const { id } = episode.scenario;
  const { along, side, front, kph, actor, forward, followsLane, car, dt, fail, finish } = state;
  const onApproach = side > 0 && side < 7.5;
  const turn = Math.sin(car.yaw - episode.origin.yaw);

  switch (id) {
    case 'mandatory-stop':
      if (onApproach && front >= -13.5 && front <= -8.4 && kph < 0.28) episode.stopped += dt;
      if (onApproach && front > -8.4 && forward && !episode.committed) {
        if (episode.stopped < 0.26) fail();
        episode.committed = true;
      }
      if (episode.committed && onApproach && along >= 11) return finish();
      break;
    case 'blocked-junction':
      if (episode.site?.boxed) {
        if (onApproach && front >= -7.25 && !episode.committed && forward) {
          if (episode.queueVisible === false) return finish('invalid');
          if (Math.abs(actor.side - side) < 1.45 && actor.along - 2.35 - 7.25 < (car.length ?? 4.7) + 0.25) fail();
          episode.committed = true;
        }
        if (episode.committed && along >= 11 && onApproach) return finish();
        break;
      }
      if (onApproach && front >= -7.1 && forward && !episode.committed) {
        if (actor.along < 14.2 && Math.abs(actor.side - side) < 2.3) fail();
        episode.committed = true;
      }
      if (episode.committed && onApproach && along >= 12) return finish();
      break;
    case 'arrow-right':
    case 'mandatory-right': {
      const arrow = id === 'arrow-right';
      const crossing = front >= -7.8 && along < 8 && onApproach && forward;
      if (!episode.committed && crossing) {
        episode.committed = true;
        episode.conflictAtEntry = arrow && actor.side > -episode.variant.otherSpeed * 2.75 && actor.side < 10.5;
        if (!arrow && side < 3.7) fail('lane');
        if (!arrow && (car.indicator !== 'right' || car.hazards)) fail('indicator');
      }
      if (episode.committed && (along > 11 || side < -9)) {
        fail('direction');
        return finish();
      }
      if (episode.committed && turn < -0.56 && side > 9.5 && Math.abs(along) < 7.5) {
        if (arrow && episode.conflictAtEntry) fail('traffic');
        if (!arrow && along > -3.55) fail('exit');
        return finish();
      }
      break;
    }
    case 'rail-crossing':
      if (onApproach && front >= -9 && forward && !episode.committed) {
        if (episode.seconds < episode.variant.redSeconds) fail();
        episode.committed = true;
      }
      if (episode.committed && onApproach && along >= 11) return finish();
      break;
    case 'parking-crossing':
    case 'breakdown-hazard': {
      const atCurb = followsLane && side > 4.45 && side < 6.7 && along >= -14 && along < 20;
      episode.stopped = kph < 0.7 && atCurb ? episode.stopped + dt : 0;
      if (episode.stopped > 1.45) {
        if (id === 'parking-crossing' && front > -6.7 && along - 2.28 < 1.7) fail();
        if (id === 'breakdown-hazard' && !car.hazards) fail();
        return finish();
      }
      break;
    }
    case 'start-from-curb':
      if (kph > 0.7 && !episode.startedMoving) {
        episode.startedMoving = true;
        if (car.indicator !== 'left' || car.hazards) fail('indicator');
      }
      if (episode.startedMoving && side < 4.25 && onApproach && forward && !episode.committed) {
        episode.committed = true;
        if (actor.along > along - 12 && actor.along < along + 4) fail('traffic');
      }
      if (episode.committed && side < 3.25 && side > 0 && followsLane && forward) return finish();
      break;
    case 'running-lights':
      if (kph > 1 && !car.lowBeam) fail();
      if (onApproach && along >= 16 && forward) return finish();
      break;
  }
  return null;
}
