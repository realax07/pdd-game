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
].map((definition) => [definition.id, definition]));

export function observationRules(definition) {
  return definition.rules.map((rule) => ({ rule, outcome: definition.outcome, reason: definition.reason }));
}
