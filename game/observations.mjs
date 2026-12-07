export const observations = Object.fromEntries([
  {
    id: 'drive-double-line', title: 'Пересечение двойной сплошной', outcome: 'failed',
    rules: ['9.1(1)', 'marking:1.3'], reason: 'Левые колёса пересекли двойную сплошную, которая отделяет встречные полосы.',
  },
  {
    id: 'drive-solid-line', title: 'Пересечение сплошной', outcome: 'failed',
    rules: ['9.1(1)', 'marking:1.1'], reason: 'Левые колёса пересекли сплошную, которая отделяет встречные полосы.',
  },
  {
    id: 'drive-lane-indicator', title: 'Перестроение без поворотника', outcome: 'warning',
    rules: ['8.1', '8.2'], reason: 'Перед перестроением нужно заранее включить указатель нужного направления. Аварийная сигнализация его не заменяет.',
  },
  {
    id: 'drive-posted-speed', title: 'Превышение скорости под знаком', outcome: 'failed',
    rules: ['10.1', '3.24'], reason: 'Скорость на участке превысила ограничение, указанное на знаке.',
  },
  {
    id: 'drive-red-signal', title: 'Проезд на запрещающий сигнал', outcome: 'failed',
    rules: ['6.2', '6.13', 'marking:1.12'], reason: 'Автомобиль пересёк стоп-линию на красный или на сочетание красного и жёлтого.',
  },
  {
    id: 'drive-yellow-signal', title: 'Проезд на жёлтый при возможности остановиться', outcome: 'failed',
    rules: ['6.2', '6.14'], reason: 'При включении жёлтого у автомобиля оставалось место для остановки без экстренного торможения.',
  },
  {
    id: 'drive-stop-sign', title: 'Проезд знака STOP без остановки', outcome: 'failed',
    rules: ['sign:2.5', 'marking:1.12'], reason: 'Автомобиль пересёк стоп-линию без полной остановки перед ней.',
  },
  {
    id: 'drive-junction-yield', title: 'Выезд перед автомобилем на главной дороге', outcome: 'failed',
    rules: ['13.9'], reason: 'Вы въехали на перекрёсток со второстепенной дороги, когда по главной приближался автомобиль.',
  },
  {
    id: 'drive-bus-lane', title: 'Движение в выделенной полосе у сплошной', outcome: 'failed', practice: 'bus-lane-turn',
    rules: ['18.2', 'sign:5.14.1'], reason: 'Легковой автомобиль занял выделенную полосу на участке со сплошной линией.',
  },
  {
    id: 'drive-bus-lane-through', title: 'Проезд по выделенной полосе без поворота', outcome: 'failed', practice: 'bus-lane-turn',
    rules: ['18.2', 'sign:5.14.1'], reason: 'После въезда через прерывистую линию автомобиль использовал выделенную полосу для проезда без поворота.',
  },
  {
    id: 'drive-bus-lane-yield', title: 'Помеха автобусу при перестроении', outcome: 'failed', practice: 'bus-lane-turn',
    rules: ['8.4'], reason: 'При перестроении автобусу в соседней полосе пришлось бы снизить скорость.',
  },
  {
    id: 'drive-bus-lane-turn', title: 'Поворот из общей полосы через выделенную', outcome: 'failed', practice: 'bus-lane-turn',
    rules: ['18.2'], reason: 'Автомобиль повернул направо из общей полосы. Перед поворотом нужно перестроиться через прерывистую линию.',
  },
  {
    id: 'drive-residential-speed', title: 'Превышение скорости в жилой зоне', outcome: 'failed', practice: 'residential-exit',
    rules: ['10.2', 'sign:5.21'], reason: 'Автомобиль ехал быстрее 20 км/ч на участке внутри жилой зоны.',
  },
  {
    id: 'drive-residential-exit', title: 'Помеха транспорту при выезде из жилой зоны', outcome: 'failed', practice: 'residential-exit',
    rules: ['17.3'], reason: 'Автомобиль выехал на траекторию транспорта, которому нужно было уступить.',
  },
  {
    id: 'drive-residential-walker', title: 'Помеха пешеходу при выезде из жилой зоны', outcome: 'failed', practice: 'residential-exit',
    rules: ['17.3'], reason: 'Автомобиль пересёк путь пешехода, проходившего у выезда из жилой зоны.',
  },
  {
    id: 'drive-courtyard-speed', title: 'Превышение скорости во дворе', outcome: 'failed', practice: 'courtyard-exit-drive',
    rules: ['10.2', '17.4'], reason: 'Автомобиль ехал по дворовому проезду быстрее 20 км/ч.',
  },
  {
    id: 'drive-courtyard-yield', title: 'Помеха транспорту при выезде из двора', outcome: 'failed', practice: 'courtyard-exit-drive',
    rules: ['8.3', '17.3', '17.4'], reason: 'При выезде из двора автомобиль заставил бы транспорт на улице изменить движение.',
  },
  {
    id: 'drive-courtyard-walker', title: 'Помеха пешеходу при выезде из двора', outcome: 'failed', practice: 'courtyard-exit-drive',
    rules: ['8.3', '17.3', '17.4'], reason: 'Автомобиль пересёк путь пешехода, проходившего у выезда из двора.',
  },
  {
    id: 'drive-residential-through', title: 'Сквозной проезд через жилую зону', outcome: 'failed', practice: 'residential-shortcut-drive',
    rules: ['17.2'], reason: 'Автомобиль проехал через жилую зону от одного въезда к другому без заезда к месту назначения во дворе.',
  },
  {
    id: 'drive-courtyard-through', title: 'Сквозной проезд через двор', outcome: 'failed', practice: 'residential-shortcut-drive',
    rules: ['17.2', '17.4'], reason: 'Запрет сквозного проезда действует и на дворовой территории без знаков жилой зоны.',
  },
  {
    id: 'drive-residential-idle-parking', title: 'Стоянка с работающим двигателем в жилой зоне', outcome: 'failed', practice: 'residential-idle-parking',
    rules: ['17.2'], reason: 'Автомобиль стоял в жилой зоне дольше пяти минут с работающим двигателем.',
  },
  {
    id: 'drive-courtyard-idle-parking', title: 'Стоянка с работающим двигателем во дворе', outcome: 'failed', practice: 'residential-idle-parking',
    rules: ['17.2', '17.4'], reason: 'Во дворах действуют те же требования к стоянке, что и в жилых зонах.',
  },
  {
    id: 'drive-unlit', title: 'Движение днём без света', outcome: 'failed', practice: 'running-lights',
    rules: ['19.5'], reason: 'Вы ехали с выключенным ближним светом. Днём автомобиль обозначают ближним светом или дневными ходовыми огнями.',
  },
].map((definition) => [definition.id, definition]));

export function observationRules(definition) {
  return definition.rules.map((rule) => ({ rule, outcome: definition.outcome, reason: definition.reason }));
}
