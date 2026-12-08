import { advancedDriving } from './advanced-driving.mjs';
import { priorityDriving } from './priority-driving.mjs';
import { safetyDriving } from './safety-rules.mjs';
import { crossingDriving } from './crossing-driving.mjs';
import { decisionScenarios } from './decisions.mjs';
import { defaultVehicle } from './vehicles.mjs';

export const CITY = 'first-city';
export const VEHICLE = defaultVehicle.id;
export const MODES = ['free_drive', 'scenario_practice'];
export const CATALOG_VERSION = 18;
export const SOURCE_REVISION = '4e9cb985dfe035a589e41c60d6af93359561849f';

const originalDriving = [
  {
    id: 'speed', title: 'Ограничение скорости', category: 'Скорость', location: 'street', rules: ['10.1', '3.24'],
    instruction: 'Проедьте участок с ограничением скорости, указанным на знаке.',
    pass: 'Скорость на участке осталась в пределах ограничения.', fail: 'На участке за знаком вы превысили установленную скорость.',
  },
  {
    id: 'signal', title: 'Красный и стоп-линия', category: 'Светофоры', location: 'junction', rules: ['6.2', '6.13', 'marking:1.12'],
    instruction: 'Остановитесь у стоп-линии на красный. Продолжайте после зелёного.',
    pass: 'Вы проехали стоп-линию на разрешающий сигнал.', fail: 'Вы пересекли стоп-линию на запрещающий сигнал.',
  },
  {
    id: 'priority', title: 'Выезд на главную', category: 'Перекрёстки', location: 'junction', rules: ['13.9', '2.4'],
    instruction: 'Уступите автомобилю на главной дороге и проедьте прямо.',
    pass: 'Вы выбрали безопасный интервал и уступили автомобилю на главной.', fail: 'Вы выехали, когда автомобилю на главной пришлось бы изменить движение.',
  },
  {
    id: 'equal', title: 'Помеха справа', category: 'Перекрёстки', location: 'junction', rules: ['13.11'],
    instruction: 'Пропустите автомобиль, который приближается справа.',
    pass: 'Вы пропустили автомобиль справа и проехали перекрёсток.', fail: 'Вы выехали перед автомобилем, приближавшимся справа на равнозначном перекрёстке.',
  },
  {
    id: 'pedestrian', title: 'Пешеходный переход', category: 'Пешеходы', location: 'street', rules: ['14.1', 'marking:1.14.1'],
    instruction: 'Уступите пешеходу на переходе и продолжайте после освобождения вашей полосы.',
    pass: 'Вы проехали переход после того, как пешеход освободил вашу траекторию.', fail: 'Вы продолжили движение, когда пешеход пересекал вашу траекторию.',
  },
  {
    id: 'left', title: 'Левый поворот', category: 'Перекрёстки', location: 'junction', rules: ['13.4'],
    instruction: 'На зелёный поверните налево, предварительно пропустив встречную машину.',
    pass: 'Вы повернули налево, пропустив встречный автомобиль.', fail: 'Вы начали поворот, когда встречному автомобилю пришлось бы уступить вам.',
  },
  {
    id: 'lane', title: 'Перестроение вправо', category: 'Манёвры', location: 'street', rules: ['8.1', '8.2', '8.4', '9.7'],
    instruction: 'Включите правый поворотник, уступите машине в соседней полосе и перестройтесь.',
    pass: 'Вы предупредили о манёвре и перестроились в безопасном интервале.',
    failures: {
      indicator: ['Не был включён правый указатель поворота до начала перестроения.', ['8.1', '8.2']],
      traffic: ['При перестроении вы создали помеху машине в соседней полосе.', ['8.4']],
      marking: ['Вы пересекли сплошную разметку между полосами.', ['9.7']],
    },
  },
  {
    id: 'stop', title: 'Место для остановки', category: 'Знаки', location: 'street', rules: ['12.1', '3.27', '3.28'],
    instruction: 'Выберите разрешённое место у правого края и остановитесь для посадки пассажира.',
    pass: 'Вы остановились у правого края в разрешённом месте.', fail: 'Вы остановились для посадки в зоне действия запрета остановки.',
  },
];

export const drivingScenarios = [...originalDriving, ...advancedDriving, ...priorityDriving, ...safetyDriving, ...crossingDriving];
export const scenarios = [...drivingScenarios, ...decisionScenarios];
const catalog = new Map(scenarios.map((scenario) => [scenario.id, scenario]));

export function getScenario(id) {
  return catalog.get(id);
}

export function chooseScenario(candidates, attempts, recent, random = Math.random) {
  const fresh = candidates.filter((id) => !recent.includes(id));
  const pool = fresh.length ? fresh : candidates;
  const unseen = pool.filter((id) => !attempts[id]);
  if (recent.length >= 3 && unseen.length && recent.every((id) => attempts[id])) {
    return unseen[Math.floor(random() * unseen.length)];
  }
  const weights = pool.map((id) => ({ failed: 4, seen: 2, passed: 1 })[attempts[id]] ?? 3);
  let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
  return pool.find((id, index) => (draw -= weights[index]) < 0) ?? pool.at(-1);
}

export function variantOf(id, seed) {
  const preset = (seed >>> 0) % 4;
  return {
    speedLimit: id === 'residential-speed' ? 20 : preset % 2 ? 40 : 30,
    redSeconds: 11 + preset * 2,
    otherSpeed: 6.5 + preset * 0.7,
    stopSign: preset % 2 ? '3.28' : '3.27',
    paint: id === 'lane' && preset === 3 ? 'solid' : 'dashed',
    ...(id === 'bus-lane-turn' ? { busLead: preset % 2 === 0 } : {}),
    ...(id === 'emergency-stop' ? { wet: Boolean(preset % 2), startSpeed: 12.5 } : {}),
    ...(id === 'officer-raised' ? { startSpeed: preset % 2 ? 12.8 : 8.5, raiseAlong: preset % 2 ? -16.3 : -24 } : {}),
    ...(id === 'yellow-signal' ? { startSpeed: preset % 2 ? 13.1 : 8.9 } : {}),
    ...(id === 'smooth-slowdown' ? { startSpeed: 11.1 } : {}),
    ...(id === 'pedestrian-green' ? { crossingGreenAt: 4.3 + preset * 0.19, walkingSpeed: 1.23 + preset * 0.06 } : {}),
    ...(id === 'white-cane' ? { walkingSpeed: 1.25 + preset * 0.075 } : {}),
    ...(['tram-boarding', 'tram-unmarked', 'tram-platform'].includes(id) ? {
      walkingSpeed: 1.42 + preset * 0.055, tramAlight: Boolean(preset % 2), tramDisplay: id === 'tram-unmarked' || preset < 2,
    } : {}),
    ...(['residential-exit', 'courtyard-exit-drive'].includes(id) ? { residentialWalker: Boolean(preset % 2), walkingSpeed: 1.42 + preset * 0.045 } : {}),
    ...(id === 'school-bus-crossing' ? { startSpeed: 7.3 + preset * 0.2, walkingSpeed: 1.48 + preset * 0.08, childDelay: 0.3 + preset * 0.1 } : {}),
    ...(['crosswalk-queue', 'rail-queue'].includes(id) ? { queueRelease: 7.5 + preset * 0.65 } : {}),
    ...(id === 'unbarred-rail' ? { trainSpeed: 9 + preset * 0.65 } : {}),
  };
}

export function describeResult(scenario, outcome, violations = [], variant = {}) {
  let rules = scenario.id === 'stop' ? ['12.1', variant.stopSign ?? '3.27'] : scenario.rules;
  if (scenario.id === 'lane' && variant.paint === 'solid') {
    if (outcome === 'passed') return [{ rule: '9.7', outcome, reason: 'Вы остались в своей полосе и соблюли сплошную разметку.' }];
    rules = [...new Set(['9.7', ...violations.flatMap((code) => scenario.failures[code][1])])];
  }
  if (outcome === 'passed') return rules.map((rule) => ({ rule, outcome, reason: scenario.pass }));
  if (outcome === 'failed') {
    if (!scenario.failures) return rules.map((rule) => ({ rule, outcome, reason: scenario.fail }));
    const reasons = Map.groupBy(violations.flatMap((code) => {
      const [reason, affected] = scenario.failures[code];
      return affected.map((rule) => ({ rule, reason }));
    }), ({ rule }) => rule);
    const failed = new Map([...reasons].map(([rule, rows]) =>
      [rule, [...new Set(rows.map(({ reason }) => reason))].join(' ')]));
    if (scenario.id !== 'lane') return [...failed].map(([rule, reason]) => ({ rule, outcome: 'failed', reason }));
    return rules.map((rule) => failed.has(rule)
      ? { rule, outcome: 'failed', reason: failed.get(rule) }
      : { rule, outcome: 'passed', reason: scenario.pass });
  }
  return [];
}

const legacySigns = new Set(['2.4', '3.24', '3.27', '3.28']);

export function ruleId(rule) {
  if (rule.includes(':')) return rule;
  return `${legacySigns.has(rule) ? 'sign' : 'rule'}:${rule}`;
}

export function ruleCaption(rule) {
  const [type, number] = ruleId(rule).split(':');
  return `${type === 'sign' ? 'Знак' : type === 'marking' ? 'Разметка' : 'ПДД'} ${number}`;
}
