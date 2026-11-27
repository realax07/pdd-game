import { spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const project = join(root, 'godot');
const output = join(root, '.game-data', 'godot');
const editor = process.env.GODOT_BIN ?? 'godot';

function run(binary, args) {
  const result = spawnSync(binary, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw new Error(`Не удалось запустить ${binary}.`, { cause: result.error });
  if (result.status !== 0) throw new Error(`${binary} завершился со статусом ${result.status}.`);
}

const version = spawnSync(editor, ['--version'], { encoding: 'utf8' });
const minorVersion = version.stdout?.trim().match(/^4\.(\d+)\./)?.[1];
if (version.status !== 0 || !minorVersion || Number(minorVersion) < 6) {
  throw new Error('Нужен Godot 4.6 или новее и соответствующие шаблоны экспорта. Путь к редактору задаётся GODOT_BIN.');
}

await mkdir(dirname(output), { recursive: true });
const stage = await mkdtemp(join(dirname(output), 'godot-build-'));
try {
  run(process.execPath, ['scripts/bake-godot.mjs']);
  run(editor, ['--headless', '--path', project, '--editor', '--import']);
  run(editor, ['--headless', '--path', project, '--export-release', 'Web', join(stage, 'pdd.html')]);
  const html = await readFile(join(stage, 'pdd.html'), 'utf8');
  const config = html.match(/\bGODOT_CONFIG\s*=\s*(\{[^\n]+\});/)?.[1];
  if (!config) throw new Error('В экспортированной странице Godot отсутствует конфигурация запуска.');
  await writeFile(join(stage, 'export.json'), JSON.stringify(JSON.parse(config)));
  await Promise.all(['pdd.wasm', 'pdd.pck'].map((file) =>
    pipeline(createReadStream(join(stage, file)), createGzip(), createWriteStream(join(stage, `${file}.gz`)))));
  await mkdir(output, { recursive: true });
  for (const file of await readdir(stage)) {
    if (file !== 'export.json') await rename(join(stage, file), join(output, file));
  }
  await rename(join(stage, 'export.json'), join(output, 'export.json'));
  console.log(`Веб-сборка Godot готова: ${output}`);
} finally {
  await rm(stage, { recursive: true, force: true });
}
