import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { SOURCE_REVISION, ruleId, scenarios } from '../game/catalog.mjs';
import { observations } from '../game/observations.mjs';
import { markingReferences } from '../game/markings.mjs';

const [checkout, destination = 'content/coverage.json'] = process.argv.slice(2);
if (!checkout) throw new Error('Укажите путь к checkout auto-school с папкой content/pdd.');
const revision = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const corpus = join(checkout, 'content/pdd');
const entries = [];
const mapped = new Map();
if (revision === SOURCE_REVISION) {
  for (const scenario of [...scenarios, ...Object.values(observations).map((definition) => ({ ...definition, format: 'observation' }))]) {
    for (const rule of scenario.rules) {
      const id = ruleId(rule);
      const current = mapped.get(id) ?? [];
      current.push({ id: scenario.id, format: scenario.format ?? 'driving' });
      mapped.set(id, current);
    }
  }
  mapped.set('ticket:abm-01-03', [{ id: 'stop', format: 'driving' }]);
}
const byChapter = [
  17, 16, 12, 12, 16, 10, 13, 10, 11, 11, 11, 13, 10, 12, 13, 11, 12, 12, 13, 15, 15, 15, 15, 15, 15, 15,
];
// These numbers introduce the driver duties listed in the following subpoints.
const ruleHeadings = new Set(['2.1', '2.3']);
const fileList = (directory) => readdirSync(join(corpus, directory)).filter((name) => name.endsWith('.md')).sort();
const counts = {};

function add(kind, id, source, task, status) {
  const linked = mapped.get(`${kind}:${id}`);
  entries.push({
    id: `${kind}:${id}`, ...source,
    status: linked ? 'partial' : status,
    ...(linked ? { scenarios: linked.map((scenario) => scenario.id), formats: [...new Set(linked.map(({ format }) => format))] } : {}),
    task: `PDD-${String(task).padStart(3, '0')}`,
  });
  counts[kind] = (counts[kind] ?? 0) + 1;
}

const fileLines = (path) => readFileSync(join(corpus, path), 'utf8').split(/\r?\n/);
const location = (path, line, endLine) => ({ path: `content/pdd/${path}`, line, endLine });

function markers(lines, pattern) {
  const matches = [];
  lines.forEach((text, index) => {
    const match = text.match(pattern);
    if (match) matches.push({ id: match[1], line: index + 1, status: /^(?:\d+[.0-9()]*\s+)(?:утратила? силу|утратило силу|исключен[ао]?)(?:\s|[.]|$)/i.test(text) ? 'reference' : 'review' });
  });
  return matches.map((entry, index) => ({ ...entry, end: (matches[index + 1]?.line ?? lines.length + 1) - 1 }));
}

for (const name of fileList('pravila').sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))) {
  const chapter = Number(name.match(/^r(\d+)_/)[1]);
  const path = `pravila/${name}`;
  const lines = fileLines(path);
  const parts = markers(lines, /^(\d+(?:\.\d+)+(?:\(\d+\))?)\.?[ \t]+/);
  if (!parts.length || parts.some(({ id }) => Number(id.split('.')[0]) !== chapter)) throw new Error(`Проверьте нумерацию в ${path}`);
  for (const { id, line, end, status } of parts) {
    const task = byChapter[chapter - 1] ?? 2;
    const reference = status === 'reference' || ruleHeadings.has(id);
    add('rule', id, location(path, line, end), task, reference ? 'reference' : status);
    if (reference) continue;
    for (let number = line; number <= end; number++) {
      const text = lines[number - 1].trim();
      if (text.startsWith('(') || text.startsWith('<') || text.startsWith('>') || /^(?:\[|Популярные|Подробнее)/.test(text)) continue;
      const priorityUnderFlashing = id === '13.3' && /^При желтом мигающем сигнале/u.test(text);
      if (priorityUnderFlashing || /^[-–—]\s+\S/.test(text) || /(?:^|[\s,])(если|кроме|исключени\S*|допускается)(?=[\s,.:;]|$)/iu.test(text)) {
        const caseId = `${id}:${number - line + 1}`;
        if (revision === SOURCE_REVISION && id === '15.3' && /^- если за переездом образовался затор/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, [{ id: 'rail-queue', format: 'driving' }]);
        }
        if (revision === SOURCE_REVISION && id === '6.2' && /^- Сочетание красного и желтого/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, [{ id: 'red-yellow-signal', format: 'driving' }]);
        }
        if (revision === SOURCE_REVISION && id === '6.2' && /^- ЗЕЛЕНЫЙ МИГАЮЩИЙ СИГНАЛ/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, [{ id: 'green-flashing-signal', format: 'driving' }]);
        }
        if (revision === SOURCE_REVISION && (priorityUnderFlashing || id === '6.2' && /^- ЖЕЛТЫЙ МИГАЮЩИЙ СИГНАЛ/u.test(text))) {
          mapped.set(`rule-case:${caseId}`, ['flashing-junction', 'flashing-stop'].map((id) => ({ id, format: 'driving' })));
        }
        if (revision === SOURCE_REVISION && id === '6.10' && /движение всех транспортных средств.*случаев.*6\.14/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, [{ id: 'officer-raised', format: 'driving' }]);
        }
        if (revision === SOURCE_REVISION && id === '14.6' && /посадк[ау] и высадк[ау]/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, ['tram-boarding', 'tram-unmarked', 'tram-platform'].map((id) => ({ id, format: 'driving' })));
        }
        if (revision === SOURCE_REVISION && id === '18.2' && /^Если эта полоса отделена/u.test(text)) {
          mapped.set(`rule-case:${caseId}`, [{ id: 'bus-lane-turn', format: 'driving' }]);
        }
        add('rule-case', caseId, location(path, number, number), task, 'review');
      }
    }
  }
}

for (const name of fileList('znaki')) {
  const path = `znaki/${name}`;
  for (const { id, line, end } of markers(fileLines(path), /^##\s+(?:\|\s*)?(\d+(?:\.\d+)+\p{L}?)\s*$/u)) {
    add('sign', id, location(path, line, end), 17, 'review');
  }
}

for (const category of ['abm', 'cd']) {
  for (const name of fileList(`bilety/${category}`)) {
    const ticket = name.match(/^bilet-(\d+)\.md$/)?.[1];
    if (!ticket) continue;
    const path = `bilety/${category}/${name}`;
    const questions = markers(fileLines(path), /^##\s+Вопрос\s+(\d+)\s*$/i);
    if (questions.length !== 20) throw new Error(`Ожидалось 20 вопросов в ${path}`);
    for (const { id, line, end } of questions) add('ticket', `${category}-${ticket}-${id.padStart(2, '0')}`, location(path, line, end), 17, 'review');
  }
}

for (const [id, url] of Object.entries(markingReferences)) add('marking', id.slice('marking:'.length), { url }, 17, 'review');

const ids = new Set(entries.map(({ id }) => id));
if (ids.size !== entries.length) throw new Error('Повторяющийся идентификатор в реестре.');
for (const id of mapped.keys()) {
  if (!ids.has(id)) throw new Error(`Сценарий ссылается на элемент вне реестра: ${id}`);
}
if (counts.sign !== 321 || counts.ticket !== 1600 || fileList('pravila').length !== 26) throw new Error('Состав корпуса изменился. Проверьте новую ревизию.');

const coverage = {
  source: 'https://github.com/realax07/auto-school', revision, appendixEdition: '2026-08-28', counts,
  gaps: [
    { id: 'rule-cases', task: 'PDD-002', status: 'manual-review-needed' },
    { id: 'driving-versions-of-decisions', task: 'PDD-019', status: 'implementation-needed' },
  ],
  coverage: Object.fromEntries(Object.keys(counts).map((kind) => {
    const group = entries.filter(({ id }) => id.startsWith(`${kind}:`));
    return [kind, { linked: group.filter(({ status }) => status === 'partial').length, review: group.filter(({ status }) => status === 'review').length, reference: group.filter(({ status }) => status === 'reference').length }];
  })),
};
const output = resolve(destination);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(coverage, null, 2).slice(0, -2)},\n  "entries": [\n${entries.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]\n}\n`);
console.log(JSON.stringify({ counts, coverage: coverage.coverage }));
