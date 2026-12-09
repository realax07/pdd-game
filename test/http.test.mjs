import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { CATALOG_VERSION, ruleId, scenarios } from '../game/catalog.mjs';
import { observations } from '../game/observations.mjs';
import { roadSites, siteApproaches } from '../game/road-sites.mjs';
import { loadRuleLinks } from '../server/pdd-links.mjs';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

test('конфиг ссылок допускает точный список и только пути на домене автошколы', async (test) => {
  const folder = await mkdtemp(join(tmpdir(), 'pdd-links-check-'));
  test.after(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, 'pdd-links.json');
  const origin = new URL('https://school.example');
  assert.deepEqual(await loadRuleLinks(undefined, origin), {});
  const overrides = { 'rule:10.1': '/cabinet#/rules/10?point=10.1' };
  await writeFile(file, JSON.stringify({ overrides }));
  assert.deepEqual(await loadRuleLinks(file, origin), overrides);
  for (const path of ['https://github.com/', '//other.example/', '/\\other.example/', '/..//other.example/']) {
    await writeFile(file, JSON.stringify({ overrides: { 'rule:10.1': path } }));
    await assert.rejects(loadRuleLinks(file, origin), /GAME_PDD_LINKS_FILE.*путь к статье/);
  }
});

test('проверка автошколы, изоляция, повторная запись и отзыв токена', { timeout: 20_000 }, async (test) => {
  const folder = await mkdtemp(join(tmpdir(), 'pdd-game-check-'));
  test.after(() => rm(folder, { recursive: true, force: true }));
  const wasm = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
  const pack = Buffer.from('test Godot package');
  const gzipPack = gzipSync(pack);
  const sceneFile = (file) => ({ size: file.length, sha256: createHash('sha256').update(file).digest('hex') });
  const build = { revision: 'a'.repeat(40), catalogVersion: CATALOG_VERSION, pack: sceneFile(pack), gzip: sceneFile(gzipPack) };
  const buildFile = join(folder, 'build.json');
  const archive = join(folder, 'pdd.pck.gz');
  await writeFile(join(folder, 'pdd.wasm'), wasm);
  await writeFile(join(folder, 'pdd.wasm.gz'), gzipSync(wasm));
  await writeFile(join(folder, 'pdd.pck'), pack);
  await writeFile(archive, gzipPack);
  const ruleLinksFile = join(folder, 'pdd-links.json');
  await writeFile(ruleLinksFile, JSON.stringify({
    templates: {
      rule: '/cabinet#/rules/{section}?point={number}',
      sign: '/pdd/signs/{number}',
      marking: '/pdd/markings?number={number}&show=example',
    },
    overrides: { 'sign:2.4': '/pdd/priority/yield' },
  }));
  const users = new Map([['fixture-token-a', 10], ['fixture-token-b', 20]]);
  let upstreamAvailable = true;
  const school = createServer((req, res) => {
    const id = users.get(req.headers['x-session-token']);
    const status = !upstreamAvailable ? 503 : req.url === '/api/auth/me' && id ? 200 : 401;
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(status === 200 ? { ok: true, user: { id } } : { ok: false }));
  });
  const schoolPort = await listen(school);
  test.after(() => school.close());
  const reserved = createServer();
  const gamePort = await listen(reserved);
  await new Promise((resolve) => reserved.close(resolve));
  const appOrigin = 'https://school.example';
  const process = spawn('node', ['server/main.mjs'], {
    env: { ...globalThis.process.env, NODE_ENV: 'production', GAME_AUTH_MODE: 'auto-school', GAME_HOST: '127.0.0.1',
      GAME_PORT: String(gamePort), GAME_BASE_PATH: '/game/', GAME_DB_PATH: join(folder, 'test.sqlite'), GAME_PUBLIC_ORIGIN: appOrigin,
      PDD_GAME_REVISION: build.revision,
      AUTO_SCHOOL_API_BASE_URL: `http://127.0.0.1:${schoolPort}`, GAME_GODOT_BUILD: folder, GAME_PDD_LINKS_FILE: ruleLinksFile },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  test.after(async () => {
    if (process.exitCode === null) { process.kill(); await once(process, 'exit'); }
  });
  await Promise.race([
    once(process.stdout, 'data'),
    once(process, 'exit').then(([code]) => { throw new Error(`Сервер завершился: ${code}`); }),
  ]);
  const read = (path, { method = 'GET', token, data, cookie, origin = appOrigin } = {}) => fetch(`http://127.0.0.1:${gamePort}/game/${path}`, {
    method, headers: { Origin: origin, ...(token ? { 'X-Session-Token': token } : {}), ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data && JSON.stringify(data),
  });

  assert.equal((await read('')).status, 200);
  assert.equal((await read('build.json')).status, 503);
  await writeFile(buildFile, JSON.stringify(build));
  const publishedBuild = await read('build.json');
  assert.equal(publishedBuild.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await publishedBuild.json(), build);
  await writeFile(archive, Buffer.from('previous pack'));
  assert.equal((await read('build.json')).status, 503);
  await writeFile(archive, gzipPack);
  await writeFile(buildFile, JSON.stringify({ ...build, revision: 'b'.repeat(40) }));
  assert.equal((await read('build.json')).status, 503);
  await writeFile(buildFile, JSON.stringify({ ...build, catalogVersion: CATALOG_VERSION - 1 }));
  assert.equal((await read('build.json')).status, 503);
  await writeFile(buildFile, JSON.stringify(build));
  assert.equal((await read('api/progress')).status, 401);
  assert.equal((await read('assets/catalog.mjs')).status, 401);
  assert.equal((await read('assets/road-polygons.mjs')).status, 401);
  assert.equal((await read('assets/godot/pdd.wasm')).status, 401);
  assert.equal((await read('assets/godot/pdd.pck')).status, 401);
  assert.equal((await read('api/session', { method: 'POST' })).status, 401);
  assert.equal((await read('api/session', { method: 'POST', token: 'fixture-token-a', origin: 'https://external.example' })).status, 403);
  const signedIn = await read('api/session', { method: 'POST', token: 'fixture-token-a' });
  assert.equal(signedIn.status, 200);
  const { ruleLinks } = await signedIn.json();
  assert.deepEqual(new Set(Object.keys(ruleLinks)), new Set([...scenarios, ...Object.values(observations)].flatMap(({ rules }) => rules.map(ruleId))));
  assert.equal(ruleLinks['rule:13.11(1)'], '/cabinet#/rules/13?point=13.11%281%29');
  assert.equal(ruleLinks[ruleId('2.4')], '/pdd/priority/yield');
  assert.equal(ruleLinks['rule:2.4'], '/cabinet#/rules/2?point=2.4');
  assert.equal(ruleLinks['rule:2.1.1(2)'], '/cabinet#/rules/2?point=2.1.1%282%29');
  assert.equal(ruleLinks[ruleId('3.24')], '/pdd/signs/3.24');
  assert.equal(ruleLinks['marking:1.14.1'], '/pdd/markings?number=1.14.1&show=example');
  const cookieHeader = signedIn.headers.get('Set-Cookie');
  assert.match(cookieHeader, /Path=\/game\/; HttpOnly; SameSite=Lax; Secure/);
  const cookie = cookieHeader.split(';')[0];
  assert.equal((await read('assets/catalog.mjs', { cookie })).status, 200);
  assert.equal((await read('assets/additional-decisions.mjs', { cookie })).status, 200);
  assert.equal((await read('assets/district.mjs', { cookie })).status, 200);
  assert.equal((await read('assets/traffic.mjs', { cookie })).status, 200);
  const engine = await read('assets/godot/pdd.wasm', { cookie });
  assert.equal(engine.headers.get('Content-Type'), 'application/wasm');
  assert.equal(engine.headers.get('Content-Encoding'), 'gzip');
  assert.deepEqual(Buffer.from(await engine.arrayBuffer()), wasm);
  const scene = await read('assets/godot/pdd.pck', { cookie });
  assert.equal(scene.headers.get('Content-Encoding'), 'gzip');
  assert.deepEqual(Buffer.from(await scene.arrayBuffer()), pack);
  const road = await read('assets/road-polygons.mjs', { cookie });
  assert.equal(road.status, 200);
  assert.equal(JSON.parse((await road.text()).slice('export default '.length, -1)).asphalt.length, 1);
  assert.equal((await read('api/progress', { cookie })).status, 401);

  assert.equal((await read('api/drives', { method: 'POST', token: 'fixture-token-a', data: { mode: 'scenario_practice', vehicleId: 'unknown' } })).status, 400);
  const drive = await (await read('api/drives', { method: 'POST', token: 'fixture-token-a', data: { mode: 'scenario_practice', vehicleId: 'city-hatch' } })).json();
  assert.equal(drive.vehicleId, 'city-hatch');
  const legacyDrive = await (await read('api/drives', { method: 'POST', token: 'fixture-token-a', data: { mode: 'free_drive' } })).json();
  assert.equal(legacyDrive.vehicleId, 'training-sedan');
  const params = { driveId: drive.id, scenarioId: 'speed', seed: 0, origin: { x: 0, z: -41, yaw: 0 } };
  const round = await read('api/attempts', { method: 'POST', token: 'fixture-token-a', data: {
    ...params, scenarioId: 'roundabout-drive', origin: { x: -228, z: 76, yaw: 0 },
  } });
  assert.equal(round.status, 201);
  assert.equal((await read('api/attempts', { method: 'POST', token: 'fixture-token-b', data: params })).status, 404);
  const attempt = await (await read('api/attempts', { method: 'POST', token: 'fixture-token-a', data: params })).json();
  const path = `api/attempts/${attempt.id}`;
  const record = { outcome: 'failed', shown: true, violations: ['decision'], evidence: { seconds: 8, speed: 49 } };
  assert.equal((await read(path, { method: 'PUT', token: 'fixture-token-b', data: record })).status, 404);
  const first = await read(path, { method: 'PUT', token: 'fixture-token-a', data: record });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), await (await read(path, { method: 'PUT', token: 'fixture-token-a', data: record })).json());
  const changedRecord = { ...record, evidence: { seconds: 6, speed: 42 } };
  assert.equal((await read(path, { method: 'PUT', token: 'fixture-token-a', data: changedRecord })).status, 409);
  const progress = await (await read('api/progress', { token: 'fixture-token-a' })).json();
  assert.deepEqual(progress.totals, { failed: 1 });
  assert.deepEqual(progress.attempts, { speed: 'failed' });
  assert.equal(progress.summary[0].failed, 1);
  assert.equal(progress.history[0].vehicleId, 'city-hatch');
  assert.deepEqual((await (await read('api/progress?mode=free_drive', { token: 'fixture-token-a' })).json()).history, []);
  assert.deepEqual((await (await read('api/progress', { token: 'fixture-token-b', cookie })).json()).history, []);

  const decision = await (await read('api/attempts', { method: 'POST', token: 'fixture-token-a', data: { ...params, scenarioId: 'blue-siren' } })).json();
  const decisionPath = `api/attempts/${decision.id}`;
  assert.equal((await read(decisionPath, { method: 'PUT', token: 'fixture-token-b', data: { answer: 1 } })).status, 404);
  assert.equal((await read(decisionPath, { method: 'PUT', token: 'fixture-token-a', data: record })).status, 400);
  assert.equal((await read(path, { method: 'PUT', token: 'fixture-token-a', data: { answer: 1 } })).status, 400);
  const answer = await read(decisionPath, { method: 'PUT', token: 'fixture-token-a', data: { answer: 0, outcome: 'passed' } });
  assert.equal(answer.status, 200);
  const answered = await answer.json();
  assert.equal(answered.outcome, 'failed');
  assert.equal(answered.correctAnswer, 1);
  assert.deepEqual(await (await read(decisionPath, { method: 'PUT', token: 'fixture-token-a', data: { answer: 0 } })).json(), answered);
  assert.equal((await read(decisionPath, { method: 'PUT', token: 'fixture-token-a', data: { answer: 1 } })).status, 409);
  const decisions = await (await read('api/progress?format=decision', { token: 'fixture-token-a' })).json();
  assert.deepEqual(decisions.totals, { failed: 1 });
  assert.equal(decisions.history[0].scenarioId, 'blue-siren');
  assert.deepEqual((await (await read('api/progress?format=driving', { token: 'fixture-token-a' })).json()).history.map((row) => row.scenarioId), ['speed']);

  const newDecision = await (await read('api/attempts', { method: 'POST', token: 'fixture-token-a', data: { ...params, scenarioId: 'pdd-2-4' } })).json();
  const newResult = await (await read(`api/attempts/${newDecision.id}`, { method: 'PUT', token: 'fixture-token-a', data: { answer: 0 } })).json();
  assert.equal(newResult.outcome, 'passed');
  assert.equal(newResult.rules[0].rule, 'rule:2.4');
  const newProgress = await (await read('api/progress?format=decision', { token: 'fixture-token-a' })).json();
  assert.ok(newProgress.summary.some(({ rule, passed }) => rule === 'rule:2.4' && passed === 1));
  const { origin } = siteApproaches(roadSites.find(({ kind }) => kind === 'gatedRail'))[0];
  const assignment = { ...params, driveId: legacyDrive.id, scenarioId: 'rail-queue', origin };
  assert.equal((await read('api/attempts', { method: 'POST', token: 'fixture-token-a', data: assignment })).status, 201);
  assert.equal((await read('api/attempts', { method: 'POST', token: 'fixture-token-a',
    data: { ...assignment, origin: params.origin } })).status, 404);

  const observed = { driveId: legacyDrive.id, observationId: 'drive-double-line', origin: params.origin,
    evidence: { speed: 36.2, seconds: 1002 } };
  const pathFor = () => `api/observations/${randomUUID()}`;
  const linePath = pathFor();
  const firstObservation = await read(linePath, { method: 'PUT', token: 'fixture-token-a', data: observed });
  assert.equal(firstObservation.status, 200);
  assert.equal((await firstObservation.json()).outcome, 'failed');
  assert.equal((await read(linePath, { method: 'PUT', token: 'fixture-token-a', data: observed })).status, 200);
  assert.equal((await read(linePath, { method: 'PUT', token: 'fixture-token-b', data: observed })).status, 404);
  assert.equal((await read(linePath, { method: 'PUT', token: 'fixture-token-a',
    data: { ...observed, observationId: 'drive-solid-line' } })).status, 409);
  assert.equal((await read(pathFor(), { method: 'PUT', token: 'fixture-token-a',
    data: { ...observed, driveId: drive.id } })).status, 404);
  const warning = await read(pathFor(), { method: 'PUT', token: 'fixture-token-a',
    data: { ...observed, observationId: 'drive-lane-indicator' } });
  assert.equal((await warning.json()).outcome, 'warning');
  const free = await (await read('api/progress?mode=free_drive', { token: 'fixture-token-a' })).json();
  assert.deepEqual(free.totals, { failed: 1, warning: 1 });
  assert.ok(free.summary.some(({ rule, failed }) => rule === 'marking:1.3' && failed === 1));
  assert.ok(free.summary.some(({ rule, warned, failed }) => rule === '8.1' && warned === 1 && failed === 0));
  assert.ok(free.history.every(({ observation }) => observation));
  assert.ok(!free.attempts['drive-double-line']);

  for (const scenarioId of ['tram-unmarked', 'tram-platform']) {
    const stop = roadSites.find(({ exercise }) => exercise === scenarioId);
    const [{ origin }] = siteApproaches(stop);
    const staged = await read('api/attempts', { method: 'POST', token: 'fixture-token-a',
      data: { ...assignment, scenarioId, origin } });
    assert.equal(staged.status, 201);
    const { id } = await staged.json();
    const result = await read(`api/attempts/${id}`, { method: 'PUT', token: 'fixture-token-a',
      data: { ...record, violations: ['display'] } });
    assert.equal(result.status, 200);
    const { rules } = await result.json();
    assert.deepEqual(rules.map(({ rule }) => rule), scenarioId === 'tram-platform' ? ['14.6', 'marking:1.17.2'] : ['14.6']);
  }
  const updated = await (await read('api/progress?mode=free_drive', { token: 'fixture-token-a' })).json();
  assert.equal(updated.summary.find(({ rule }) => rule === '14.6').failed, 2);
  assert.equal(updated.attempts['tram-unmarked'], 'failed');
  assert.equal(updated.attempts['tram-platform'], 'failed');

  upstreamAvailable = false;
  assert.equal((await read('api/progress', { token: 'fixture-token-a' })).status, 503);
  upstreamAvailable = true;
  users.delete('fixture-token-a');
  assert.equal((await read('api/progress', { token: 'fixture-token-a' })).status, 401);
  assert.equal((await read('assets/catalog.mjs', { cookie })).status, 401);
});
