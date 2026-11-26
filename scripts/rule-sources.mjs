import { readFileSync, writeFileSync } from 'node:fs';

const coverage = JSON.parse(readFileSync(new URL('../content/coverage.json', import.meta.url), 'utf8'));
const sources = coverage.entries.filter(({ id }) => id.startsWith('rule:') || id.startsWith('sign:'));
const paths = [...new Set(sources.map(({ path }) => path))];
const index = new Map(paths.map((path, key) => [path, key]));
const refs = sources.map(({ id, path, line, endLine }) => `  '${id}': [${index.get(path)}, ${line}, ${endLine}]`);
const data = `// Generated from content/coverage.json by scripts/rule-sources.mjs.\nexport const paths = ${JSON.stringify(paths, null, 2)};\n\nexport const references = {\n${refs.join(',\n')}\n};\n`;
writeFileSync(new URL('../game/rule-sources.mjs', import.meta.url), data);
