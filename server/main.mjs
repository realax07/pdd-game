import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { CATALOG_VERSION, MODES, getScenario } from '../game/catalog.mjs';
import { observations } from '../game/observations.mjs';
import { vehicleById } from '../game/vehicles.mjs';
import { districtBounds } from '../game/district.mjs';
import { buildRoadPolygons } from './road-geometry.mjs';
import { loadRuleLinks } from './pdd-links.mjs';
import { openStore } from './store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const env = process.env;
const local = process.argv.includes('--local-dev');
const host = env.GAME_HOST ?? '127.0.0.1';
const port = Number(env.GAME_PORT ?? 4731);
const base = env.GAME_BASE_PATH ?? '/game/';
const login = env.GAME_LOGIN_PATH ?? '/';
const sessionAge = 15 * 60_000;
const cookieName = 'pdd_game_session';
const origin = new URL(local ? `http://${host}:${port}` : env.GAME_PUBLIC_ORIGIN ?? 'https://invalid.invalid');
const upstream = env.AUTO_SCHOOL_API_BASE_URL && new URL('/api/auth/me', env.AUTO_SCHOOL_API_BASE_URL);

if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^\/(?:[a-z0-9-]+\/)+$/.test(base)
    || !login.startsWith('/') || login.startsWith('//') || /[\\\r\n]/.test(login)) {
  throw new Error('Проверьте порт и пути GAME_BASE_PATH и GAME_LOGIN_PATH.');
}
if (local && (env.NODE_ENV === 'production' || host !== '127.0.0.1' || env.GAME_AUTH_MODE === 'auto-school')) {
  throw new Error('Локальная игра работает только на 127.0.0.1 в режиме разработки.');
}
if (!local && (env.GAME_AUTH_MODE !== 'auto-school' || !upstream || !env.GAME_PUBLIC_ORIGIN
    || origin.protocol !== 'https:' || origin.origin !== env.GAME_PUBLIC_ORIGIN || !['http:', 'https:'].includes(upstream.protocol))) {
  throw new Error('Для запуска с автошколой укажите GAME_AUTH_MODE, GAME_PUBLIC_ORIGIN и AUTO_SCHOOL_API_BASE_URL.');
}

const ruleLinks = await loadRuleLinks(env.GAME_PDD_LINKS_FILE && resolve(root, env.GAME_PDD_LINKS_FILE), origin);
process.umask(0o077);
const store = openStore(resolve(root, env.GAME_DB_PATH ?? `.game-data/${local ? 'local' : 'production'}.sqlite`));
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
const assets = new Map([
  ...['app', 'catalog', 'advanced-driving', 'priority-driving', 'decisions', 'additional-decisions', 'city', 'district', 'neighborhood-layout', 'moscow-layout', 'greater-moscow', 'parcels', 'simulation', 'traffic', 'vehicle-collision', 'road-markings', 'scene-layout', 'driving-coach', 'braking', 'safety-rules', 'crossing-driving', 'junction-control', 'road-sites', 'free-events', 'observations', 'vehicles', 'bus-lanes', 'residential-driving'].map((name) => [`assets/${name}.mjs`, [`game/${name}.mjs`, 'js']]),
  ['assets/style.css', ['game/style.css', 'css']],
]);
const godotDir = resolve(root, env.GAME_GODOT_BUILD ?? '.game-data/godot');
const godotAssets = new Map([
  ['export.json', 'application/json'], ['pdd.js', 'text/javascript'], ['pdd.wasm', 'application/wasm'],
  ['pdd.pck', 'application/octet-stream'], ['pdd.audio.worklet.js', 'text/javascript'], ['pdd.audio.position.worklet.js', 'text/javascript'],
]);
let roadPolygonsModule;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function headers(response, type) {
  response.setHeader('Content-Type', `${type}; charset=utf-8`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
}

function json(response, status, data) {
  headers(response, 'application/json');
  response.writeHead(status).end(JSON.stringify(data));
}

async function buildInfo() {
  const unavailable = new HttpError(503, 'Сведения о веб-сборке Godot недоступны. Проверьте полноту экспорта.');
  const result = await Promise.all([
    readFile(resolve(godotDir, 'build.json'), 'utf8').then(JSON.parse),
    stat(resolve(godotDir, 'pdd.pck')),
    stat(resolve(godotDir, 'pdd.pck.gz')),
  ]).catch(() => { throw unavailable; });
  const [info, raw, compressed] = result;
  const validFile = (file, entry) => entry.isFile() && file?.size === entry.size
    && typeof file.sha256 === 'string' && /^[0-9a-f]{64}$/.test(file.sha256);
  if (!info || info.revision !== null && (typeof info.revision !== 'string' || !/^[0-9a-f]{40}$/.test(info.revision))
    || !validFile(info.pack, raw) || !validFile(info.gzip, compressed)) throw unavailable;
  if (info.catalogVersion !== CATALOG_VERSION || env.PDD_GAME_REVISION && info.revision !== env.PDD_GAME_REVISION) {
    throw new HttpError(503, 'Сервер игры и веб-сборка Godot собраны из разных версий.');
  }
  const { revision, catalogVersion, pack, gzip } = info;
  return {
    revision, catalogVersion,
    pack: { size: pack.size, sha256: pack.sha256 },
    gzip: { size: gzip.size, sha256: gzip.sha256 },
  };
}

async function file(response, path, kind) {
  const content = await readFile(resolve(root, path));
  headers(response, mime[kind]);
  response.writeHead(200).end(content);
}

async function godotFile(request, response, name) {
  const compressible = name === 'pdd.wasm' || name === 'pdd.pck';
  const acceptsGzip = compressible && /(?:^|,)\s*gzip\s*(?:;\s*q=(?:1(?:\.0+)?|0\.\d*[1-9]\d*))?\s*(?:,|$)/i.test(request.headers['accept-encoding'] ?? '');
  let path = resolve(godotDir, name);
  const encoded = acceptsGzip && await stat(`${path}.gz`).catch(() => null);
  const entry = encoded || await stat(path).catch((error) => {
    if (error.code === 'ENOENT') throw new HttpError(503, 'Веб-сборка Godot не готова.');
    throw error;
  });
  headers(response, godotAssets.get(name));
  response.setHeader('Content-Type', godotAssets.get(name));
  if (compressible) response.setHeader('Vary', 'Accept-Encoding');
  if (encoded) {
    path += '.gz';
    response.setHeader('Content-Encoding', 'gzip');
  }
  response.setHeader('Content-Length', entry.size);
  response.writeHead(200);
  await pipeline(createReadStream(path), response).catch((error) => {
    if (!response.destroyed) response.destroy(error);
  });
}

async function body(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Требуется JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16_384) {
      throw new HttpError(413, 'Запрос слишком большой.');
    }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new HttpError(400, 'Некорректный JSON.');
  }
}

function idFromCookie(request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length + 1);
}

function sendCookie(response, id, clear = false) {
  const secure = local ? '' : '; Secure';
  response.setHeader('Set-Cookie', `${cookieName}=${id}; Path=${base}; HttpOnly; SameSite=Lax${secure}; Max-Age=${clear ? 0 : sessionAge / 1000}`);
}

async function userFromSchool(token) {
  if (local) return 'local-player';
  if (typeof token !== 'string' || !token || token.length > 1024) throw new HttpError(401, 'Войдите в автошколу.');
  try {
    const response = await fetch(upstream, { headers: { 'X-Session-Token': token }, redirect: 'error', signal: AbortSignal.timeout(3500) });
    if (response.status === 401 || response.status === 403) throw new HttpError(401, 'Сессия автошколы истекла.');
    if (!response.ok) throw new Error('upstream');
    const data = await response.json();
    if (data.ok !== true || !Number.isSafeInteger(data.user?.id) || data.user.id <= 0) throw new Error('upstream contract');
    return String(data.user.id);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, 'Автошкола временно недоступна.');
  }
}

async function authenticate(request, response) {
  const id = idFromCookie(request);
  const session = store.readSession(id);
  try {
    if (!session) throw new HttpError(401, 'Игровая сессия истекла.');
    const user = await userFromSchool(session.token);
    if (user !== session.user_id || !store.refreshSession(id, Date.now() + sessionAge)) {
      throw new HttpError(401, 'Игровая сессия истекла.');
    }
    sendCookie(response, id);
    return user;
  } catch (error) {
    if (error.status === 401) {
      store.deleteSession(id);
      sendCookie(response, '', true);
    }
    throw error;
  }
}

function normalizeOrigin(position) {
  if (!position || ![position.x, position.z, position.yaw].every(Number.isFinite)
    || position.x < districtBounds.minX || position.x > Math.max(200, districtBounds.maxX)
    || position.z < districtBounds.minZ || position.z > districtBounds.maxZ || Math.abs(position.yaw) > 7) {
    throw new HttpError(400, 'Недопустимые координаты.');
  }
  return { x: position.x, z: position.z, yaw: position.yaw };
}

function normalizeAssignment(input) {
  const { driveId, scenarioId, seed, origin } = input;
  if (typeof driveId !== 'string' || !getScenario(scenarioId) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new HttpError(400, 'Неизвестная ситуация или недопустимые параметры.');
  }
  return { driveId, scenarioId, seed, origin: normalizeOrigin(origin) };
}

function normalizeObservation(input) {
  const { driveId, observationId, origin, evidence } = input;
  if (typeof driveId !== 'string' || typeof observationId !== 'string' || !Object.hasOwn(observations, observationId)
    || !evidence || ![evidence.seconds, evidence.speed].every((number) => Number.isFinite(number) && number >= 0)
    || evidence.seconds > 86400 || evidence.speed > 130) {
    throw new HttpError(400, 'Некорректное наблюдение за поездкой.');
  }
  return { driveId, observationId, origin: normalizeOrigin(origin), evidence: { speed: evidence.speed, seconds: evidence.seconds } };
}

function normalizeResult(input) {
  if (Object.hasOwn(input, 'answer')) {
    if (!Number.isSafeInteger(input.answer)) throw new HttpError(400, 'Некорректный вариант ответа.');
    return { answer: input.answer };
  }
  const { outcome, shown, violations, evidence } = input;
  if (!['passed', 'failed', 'invalid', 'aborted'].includes(outcome) || typeof shown !== 'boolean'
    || (['passed', 'failed'].includes(outcome) && !shown) || !Array.isArray(violations) || violations.length > 4
    || violations.some((code) => typeof code !== 'string') || (outcome !== 'failed' && violations.length !== 0)
    || !evidence || ![evidence.seconds, evidence.speed].every((number) => Number.isFinite(number) && number >= 0)
    || evidence.seconds > 600 || evidence.speed > 130) {
    throw new HttpError(400, 'Некорректный результат попытки.');
  }
  return { outcome, shown, violations: [...new Set(violations)].sort(), evidence: { seconds: evidence.seconds, speed: evidence.speed } };
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, origin);
    const method = request.method;
    if (method === 'GET' && (url.pathname === base.slice(0, -1) || (local && url.pathname === '/'))) {
      response.writeHead(302, { Location: base }).end();
      return;
    }
    if (!url.pathname.startsWith(base)) throw new HttpError(404, 'Страница не найдена.');
    const path = url.pathname.slice(base.length);
    if (method === 'GET' && path === '') return await file(response, 'game/index.html', 'html');
    if (method === 'GET' && path === 'build.json') return json(response, 200, await buildInfo());
    if (method === 'GET' && path === 'bootstrap.js') return await file(response, 'game/bootstrap.js', 'js');
    if (method === 'GET' && path === 'shell.css') return await file(response, 'game/style.css', 'css');
    if (method !== 'GET' && request.headers.origin !== origin.origin) throw new HttpError(403, 'Недопустимый источник запроса.');
    if (method === 'POST' && path === 'api/session') {
      const token = request.headers['x-session-token'];
      try {
        const userId = await userFromSchool(token);
        store.deleteSession(idFromCookie(request));
        sendCookie(response, store.newSession(userId, local ? '' : token, Date.now() + sessionAge));
        return json(response, 200, { userId, login, local, ruleLinks });
      } catch (error) {
        if (error.status === 401) return json(response, 401, { error: error.message, login });
        throw error;
      }
    }
    if (method === 'GET' && path === 'assets/road-polygons.mjs') {
      await authenticate(request, response);
      roadPolygonsModule ??= `export default ${JSON.stringify(buildRoadPolygons())};`;
      headers(response, 'text/javascript');
      return response.writeHead(200).end(roadPolygonsModule);
    }
    const godotName = path.startsWith('assets/godot/') ? path.slice('assets/godot/'.length) : null;
    if (method === 'GET' && godotAssets.has(godotName)) {
      await authenticate(request, response);
      return await godotFile(request, response, godotName);
    }
    if (method === 'GET' && assets.has(path)) {
      await authenticate(request, response);
      return await file(response, ...assets.get(path));
    }
    if (!path.startsWith('api/')) throw new HttpError(404, 'Страница не найдена.');
    const user = local ? await authenticate(request, response) : await userFromSchool(request.headers['x-session-token']);
    if (method === 'GET' && path === 'api/session') return json(response, 200, { userId: user, login });
    if (method === 'GET' && path === 'api/progress') {
      const mode = url.searchParams.get('mode') ?? 'all';
      const format = url.searchParams.get('format') ?? 'all';
      const offset = Number(url.searchParams.get('offset') ?? 0);
      if (![...MODES, 'all'].includes(mode) || !['all', 'driving', 'decision'].includes(format) || !Number.isSafeInteger(offset) || offset < 0) throw new HttpError(400, 'Некорректный фильтр.');
      return json(response, 200, store.progress(user, mode, offset, format));
    }
    if (method === 'POST' && path === 'api/drives') {
      const { mode, vehicleId } = await body(request);
      if (!MODES.includes(mode)) throw new HttpError(400, 'Неизвестный режим.');
      if (vehicleId !== undefined && !vehicleById(vehicleId)) throw new HttpError(400, 'Неизвестный автомобиль.');
      return json(response, 201, store.startDrive(user, mode, vehicleId));
    }
    if (method === 'POST' && path === 'api/attempts') {
      const attempt = store.assign(user, normalizeAssignment(await body(request)));
      if (!attempt) throw new HttpError(404, 'Поездка не найдена.');
      return json(response, 201, attempt);
    }
    const observation = path.match(/^api\/observations\/([\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12})$/);
    if (method === 'PUT' && observation) {
      const result = store.observe(user, observation[1], normalizeObservation(await body(request)));
      if (result.data) return json(response, result.status, result.data);
      throw new HttpError(result.status, result.status === 404 ? 'Поездка не найдена.' : 'Запись уже существует.');
    }
    const attempt = path.match(/^api\/attempts\/([\da-f-]{36})$/);
    if (method === 'PUT' && attempt) {
      const result = store.record(user, attempt[1], normalizeResult(await body(request)));
      if (result.status === 200) return json(response, 200, result.data);
      throw new HttpError(result.status, { 400: 'Недопустимый результат.', 404: 'Попытка не найдена.', 409: 'Попытка уже сохранена с другим результатом.' }[result.status]);
    }
    throw new HttpError(404, 'Страница не найдена.');
  } catch (error) {
    if (!response.headersSent && !response.destroyed) {
      json(response, error.status ?? 500, { error: error.status ? error.message : 'Ошибка сервера.' });
    }
    if (!error.status) console.error(error.name, error.code ?? '');
  }
});

server.listen(port, host, () => console.log(`Тренажёр ПДД · http://${host}:${port}${base}`));
process.on('SIGTERM', () => server.close(() => store.close()));
