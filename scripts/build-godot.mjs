import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { CATALOG_VERSION } from '../game/catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const project = join(root, 'godot');
const output = join(root, '.game-data', 'godot');
const revision = process.env.PDD_GAME_REVISION || null;
if (revision && !/^[0-9a-f]{40}$/.test(revision)) {
  throw new Error('В PDD_GAME_REVISION укажите полный SHA коммита игры.');
}

async function sceneFile(directory, name) {
  const contents = await readFile(join(directory, name));
  return { size: contents.length, sha256: createHash('sha256').update(contents).digest('hex') };
}

function run(binary, args) {
  const result = spawnSync(binary, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw new Error(`Не удалось запустить ${binary}.`, { cause: result.error });
  if (result.status !== 0) throw new Error(`${binary} завершился со статусом ${result.status}.`);
}

function findEditor() {
  const custom = process.env.GODOT_BIN;
  const candidates = custom ? [custom] : ['godot', 'godot4'];
  if (!custom && process.platform === 'darwin') {
    candidates.push('/Applications/Godot.app/Contents/MacOS/Godot', join(homedir(), 'Applications/Godot.app/Contents/MacOS/Godot'));
  }
  const unsupported = [];
  for (const binary of candidates) {
    const version = spawnSync(binary, ['--version'], { encoding: 'utf8' });
    if (version.error?.code === 'ENOENT') continue;
    const reported = version.stdout?.trim();
    const minor = Number(reported?.match(/^4\.(\d+)\./)?.[1]);
    if (version.status === 0 && minor >= 6) return binary;
    unsupported.push(`${binary} (${reported || version.error?.message || 'не запускается'})`);
  }
  if (unsupported.length) throw new Error(`Нужен Godot 4.6 или новее. Найдено: ${unsupported.join(', ')}. Путь можно задать через GODOT_BIN.`);
  throw new Error(custom ? `Редактор Godot не найден по пути GODOT_BIN: ${custom}`
    : 'Godot не найден. Установите Godot 4.6 или новее либо задайте GODOT_BIN. На macOS поддерживаются /Applications и ~/Applications.');
}
const editor = findEditor();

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
  const [pack, gzip] = await Promise.all([sceneFile(stage, 'pdd.pck'), sceneFile(stage, 'pdd.pck.gz')]);
  await writeFile(join(stage, 'build.json'), JSON.stringify({ revision, catalogVersion: CATALOG_VERSION, pack, gzip }));
  await mkdir(output, { recursive: true });
  for (const file of await readdir(stage)) {
    if (file !== 'export.json' && file !== 'build.json') await rename(join(stage, file), join(output, file));
  }
  await rename(join(stage, 'export.json'), join(output, 'export.json'));
  await rename(join(stage, 'build.json'), join(output, 'build.json'));
  console.log(`Веб-сборка Godot готова: ${output}`);
} finally {
  await rm(stage, { recursive: true, force: true });
}
