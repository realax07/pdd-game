import { describeResult, getScenario, ruleCaption, ruleId, scenarios } from './catalog.mjs';
import { createWorld } from './city.mjs';
import { districtBounds, landmarks, perimeter, riverOutline } from './district.mjs';
import { metropolitanLabels } from './greater-moscow.mjs';
import roadPolygons from './road-polygons.mjs';
import { createDrivingCoach } from './driving-coach.mjs';
import { createEventPlanner } from './free-events.mjs';
import { observations, observationRules } from './observations.mjs';
import { createJunctionSignals } from './junction-control.mjs';
import { roadSites, siteApproaches } from './road-sites.mjs';
import { defaultVehicle, validPaint, vehicleById, vehicles } from './vehicles.mjs';
import {
  advanceCar, episodeResult, makeEpisode, measure, objective, signalLights, START, startCar, tickEpisode, toggleEngine, toggleLights, trainingOrigin,
} from './simulation.mjs';

const railPractice = { 'rail-crossing': 'gatedRail', 'unbarred-rail': 'openRail', 'rail-queue': 'gatedRail' };
const modeLabels = { free_drive: 'Свободная езда', scenario_practice: 'Отработка ситуаций' };
const outcomes = { passed: 'Выполнено', failed: 'Ошибка', warning: 'Замечание', aborted: 'Прервано', invalid: 'Сбой ситуации' };
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });

const layout = `
  <canvas id="world" class="world" tabindex="-1" aria-label="Трёхмерный город"></canvas>
  <div id="scrim" class="scrim"></div>
  <header class="top-bar" id="top-bar">
    <button class="brand" data-action="menu"><span class="brand-mark" aria-hidden="true"></span> Тренажёр ПДД</button>
    <span class="top-actions"><span id="local-label" class="local-label" hidden>Локальная версия</span><a id="school" class="button button-quiet" href="/cabinet">В кабинет</a></span>
  </header>
  <main id="menu" class="screen screen-menu">
    <div class="menu-content">
      <h1>Городской<br>тренажёр ПДД<span>.</span></h1>
      <p class="intro">Практикуйте правила за рулём.</p>
      <div class="menu-actions">
        <button class="mode-button mode-primary" data-action="free"><span class="mode-icon icon-road" aria-hidden="true"></span><span><strong>Свободная езда</strong><small>Город и ситуации по ходу поездки</small></span></button>
        <button class="mode-button" data-action="catalog"><span class="mode-icon icon-target" aria-hidden="true"></span><span><strong>Отработка ситуаций</strong><small>Выберите правило и повторите манёвр</small></span></button>
        <button class="mode-button" data-action="stats"><span class="mode-icon icon-chart" aria-hidden="true"></span><span><strong>Моя статистика</strong><small>Прогресс, попытки и ошибки</small></span></button>
      </div>
      <fieldset class="vehicle-setup">
        <legend>Автомобиль</legend>
        <div class="vehicle-options">
          ${vehicles.map(({ id, label }) => `<label><input type="radio" name="vehicle-model" value="${id}"><span>${label}</span></label>`).join('')}
          <label class="paint-option" for="vehicle-paint"><span>Цвет</span><input type="color" id="vehicle-paint" aria-label="Цвет кузова"></label>
        </div>
      </fieldset>
    </div>
  </main>
  <main id="catalog" class="screen screen-inner" hidden>
    <button class="button button-quiet back" data-action="menu">Главное меню</button>
    <h1>Отработка ситуаций</h1>
    <div class="tool-row catalog-tools">
      <label>Тема ПДД <select id="categories"><option value="all">Все темы</option></select></label>
      <label>Формат <select id="catalog-format"><option value="all">Все форматы</option><option value="driving">За рулём</option><option value="decision">Разбор решений</option></select></label>
      <label>Поиск <input id="rule-search" type="search" placeholder="Например, 13.11 или круг"></label>
    </div>
    <div id="scenario-cards" class="scenario-grid"></div>
  </main>
  <main id="decision" class="screen screen-inner" hidden>
    <button class="button button-quiet back" data-action="catalog">К ситуациям</button>
    <div id="decision-content" class="decision-card"></div>
  </main>
  <main id="stats" class="screen screen-inner" hidden>
    <button class="button button-quiet back" data-action="menu">Главное меню</button>
    <h1>Моя статистика</h1>
    <div class="tool-row catalog-tools"><label>Режим <select id="mode-filter"><option value="all">Все режимы</option><option value="free_drive">Свободная езда</option><option value="scenario_practice">Отработка ситуаций</option></select></label>
      <label>Формат <select id="stats-format"><option value="all">Все форматы</option><option value="driving">За рулём</option><option value="decision">Разбор решений</option></select></label></div>
    <div id="stats-content" aria-live="polite"></div>
  </main>
  <section id="driving" class="driving" aria-label="Приборы и задания" hidden>
    <div class="drive-top"><div class="drive-mode" id="drive-mode"></div><button class="button button-dark" data-action="pause">Пауза <kbd>Esc</kbd></button></div>
    <div class="task" id="task"><div class="task-type" id="task-type"></div><h2 id="task-title"></h2><p id="task-objective"></p></div>
    <div id="toast" class="toast" role="status" hidden></div>
    <div id="driving-warning" class="driving-warning" role="status" hidden><strong id="warning-text"></strong><span id="warning-rules"></span></div>
    <div class="bottom-hud">
      <div class="instruments"><button id="left-lamp" class="turn-lamp" data-action="left" aria-label="Левый поворотник" aria-keyshortcuts="Q" aria-pressed="false" title="Левый поворотник (Q)">◀</button><div class="speed"><output id="speed">0</output><span>км/ч</span></div><button id="right-lamp" class="turn-lamp" data-action="right" aria-label="Правый поворотник" aria-keyshortcuts="E" aria-pressed="false" title="Правый поворотник (E)">▶</button></div>
      <div class="drive-buttons"><button id="hazard" class="button button-dark hazard" data-action="hazards" aria-keyshortcuts="H" aria-pressed="false"><span aria-hidden="true">△</span> Аварийка <kbd>H</kbd></button><button id="headlights" class="button button-dark" data-action="headlights" aria-keyshortcuts="L" aria-pressed="true">Ближний свет <kbd>L</kbd></button><button id="engine" class="button button-dark" data-action="engine" aria-keyshortcuts="I" aria-pressed="true">Двигатель <kbd>I</kbd></button><button class="button button-dark" data-action="camera">Камера <kbd>C</kbd></button><button class="button button-dark" data-action="controls">Управление</button></div>
      <button class="map-area" type="button" data-action="map" aria-label="Карта города" aria-keyshortcuts="M" title="Карта города (M)">
        <canvas id="map" width="156" height="156" aria-hidden="true"></canvas>
      </button>
    </div>
    <span id="save-status" class="save-status" role="status" hidden></span>
    <span id="surface-status" class="surface-status" hidden></span>
  </section>
  <div id="dialog-shade" class="dialog-shade" hidden><section id="dialog" class="dialog" role="dialog" aria-modal="true" tabindex="-1"></section></div>
  <div id="notice" class="notice" role="status" hidden></div>
`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function apiRequest(path, method, payload, token) {
  const headers = {};
  if (payload) headers['Content-Type'] = 'application/json';
  if (token) headers['X-Session-Token'] = token;
  const response = await fetch(`./api/${path}`, {
    method, headers,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(6500),
  });
  const data = await response.json();
  if (!response.ok) throw new HttpError(response.status, data.error);
  return data;
}

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const statusLabel = { passed: 'Пройдено', failed: 'Нужно повторить', seen: 'Показано' };
const primary = (action, text) => `<button class="button button-primary" data-action="${action}">${text}</button>`;
const secondary = (action, text) => `<button class="button button-dark" data-action="${action}">${text}</button>`;
const percent = (passed, failed) => passed + failed ? `${Math.round(100 * passed / (passed + failed))}%` : '—';

function getQueue(userId) {
  const key = `pdd-game:pending:${userId}`;
  const data = new Map();
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
    entries.forEach(([id, result]) => data.set(id, result));
  } catch {
    // A blocked or full browser store still allows in-memory retries.
  }
  return {
    data,
    save() {
      try { localStorage.setItem(key, JSON.stringify([...data])); } catch { /* Keep the in-memory queue. */ }
    },
  };
}

function mapPath(rings) {
  const path = new Path2D();
  for (const [first, ...rest] of rings) {
    path.moveTo(...first);
    for (const position of rest) path.lineTo(...position);
    path.closePath();
  }
  return path;
}

const mapDistrict = mapPath([perimeter.map(({ x, z }) => [x, z])]);
const mapRoads = mapPath(roadPolygons.asphalt.flat());
const mapRiver = mapPath([riverOutline.map(({ x, z }) => [x, z])]);

function drawDistrict(ctx) {
  ctx.fillStyle = '#293b37';
  ctx.fill(mapDistrict);
  ctx.save();
  ctx.clip(mapDistrict);
  ctx.fillStyle = '#386674';
  ctx.fill(mapRiver);
  ctx.fillStyle = '#7d908e';
  ctx.fill(mapRoads, 'evenodd');
  ctx.restore();
}

function drawCarPointer(ctx, x, y, yaw = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(yaw);
  ctx.fillStyle = '#a8f2d7';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(-6, 6);
  ctx.lineTo(6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPracticeRoute(ctx, route, width, x = (point) => point.x, y = (point) => point.z) {
  ctx.beginPath();
  for (const [index, point] of route.path.entries()) {
    if (index) ctx.lineTo(x(point), y(point));
    else ctx.moveTo(x(point), y(point));
  }
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#85c5ef';
  ctx.stroke();
}

function drawMap(ctx, car, episode) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(car.yaw);
  const scale = 0.65;
  ctx.save();
  ctx.scale(-scale, -scale);
  ctx.translate(-car.x, -car.z);
  drawDistrict(ctx);
  if (episode?.practiceRoute) drawPracticeRoute(ctx, episode.practiceRoute, 2.8);
  ctx.strokeStyle = '#536a5b';
  ctx.lineWidth = 2;
  ctx.stroke(mapDistrict);
  ctx.restore();
  if (episode) {
    ctx.fillStyle = '#ffcf76';
    ctx.beginPath();
    if (episode.scenario.layout === 'roundabout') {
      ctx.arc(-(episode.origin.x - car.x) * scale, -(episode.origin.z - car.z) * scale, 8, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffcf76';
      ctx.stroke();
      ctx.beginPath();
    }
    const target = episode.practiceRoute?.destination ?? episode.origin;
    ctx.arc(-(target.x - car.x) * scale, -(target.z - car.z) * scale, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawCarPointer(ctx, width / 2, height / 2);
}

function drawCityMap(ctx, car, episode) {
  const { width, height } = ctx.canvas;
  const { minX, maxX, minZ, maxZ } = districtBounds;
  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  const scale = Math.min((width - 36) / (maxX - minX), (height - 36) / (maxZ - minZ));
  const mapX = (x) => width / 2 + (midX - x) * scale;
  const mapY = (z) => height / 2 + (midZ - z) * scale;
  ctx.save();
  ctx.translate(mapX(0), mapY(0));
  ctx.scale(-scale, -scale);
  drawDistrict(ctx);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 10px sans-serif';
  ctx.strokeStyle = '#293b37';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#d1dcd5';
  for (const { title, x, z } of metropolitanLabels) {
    ctx.strokeText(title, mapX(x), mapY(z) - 6);
    ctx.fillText(title, mapX(x), mapY(z) - 6);
  }
  const labels = [];
  ctx.font = '600 11px sans-serif';
  for (const [index, landmark] of landmarks.entries()) {
    const origin = [mapX(landmark.x), mapY(landmark.z)];
    const offsets = [[0, 0], [15, -10], [-15, 10], [0, -21], [20, 13], [-20, -14]];
    const [x, y] = offsets.map(([dx, dy]) => [origin[0] + dx, origin[1] + dy])
      .find(([x, y]) => labels.every(([lx, ly]) => Math.hypot(lx - x, ly - y) > 16)) ?? origin;
    labels.push([x, y]);
    if (x !== origin[0] || y !== origin[1]) {
      ctx.strokeStyle = '#e8c482';
      ctx.beginPath();
      ctx.moveTo(...origin);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#e8c482';
    ctx.beginPath();
    ctx.arc(x, y, 7.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#142329';
    ctx.fillText(String(index + 1), x, y + 0.3);
  }
  for (const { kind, origin, node } of roadSites) {
    const x = mapX(origin.x), y = mapY(origin.z);
    ctx.fillStyle = kind.endsWith('Junction') ? '#f6c577' : kind.endsWith('Rail') ? '#ff8e86' : kind.endsWith('Stop') ? '#85c5ef'
      : kind === 'speedZone' ? '#d9afed' : ['residentialExit', 'courtyardExit'].includes(kind) ? '#bde3a1' : '#f1f0df';
    const local = node?.startsWith('local-');
    const size = local ? 1.15 : kind.endsWith('Junction') ? 2 : 3;
    if (local) ctx.fillStyle = '#afa183';
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }
  if (episode) {
    if (episode.practiceRoute) drawPracticeRoute(ctx, episode.practiceRoute, 2, (point) => mapX(point.x), (point) => mapY(point.z));
    ctx.fillStyle = '#ffcf76';
    ctx.beginPath();
    const target = episode.practiceRoute?.destination ?? episode.origin;
    ctx.arc(mapX(target.x), mapY(target.z), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  drawCarPointer(ctx, mapX(car.x), mapY(car.z), -car.yaw);
}

export async function mount(root, account, token) {
  root.innerHTML = layout;
  const { ruleLinks = {} } = account;
  const ruleMarkup = (rule) => {
    const caption = ruleCaption(rule);
    const href = ruleLinks[ruleId(rule)];
    if (!href) return `<span>${caption}</span>`;
    const escapedHref = href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
    return `<a href="${escapedHref}" target="_blank" rel="noopener noreferrer">${caption}</a>`;
  };
  const resultsMarkup = (rules) => {
    const groups = Map.groupBy(rules, ({ outcome, reason }) => `${outcome}\n${reason}`);
    return [...groups.values()].map((group) => {
      const [{ outcome, reason }] = group;
      const labels = group.map(({ rule }) => ruleMarkup(rule));
      return `<li class="rule-result"><span class="result-point ${outcome}"></span><div>${labels.join(' · ')}<p>${reason}</p></div></li>`;
    }).join('');
  };
  const request = (path, method = 'GET', payload) => apiRequest(path, method, payload, token);
  const find = (id) => root.querySelector(`#${id}`);
  const elements = Object.fromEntries([...root.querySelectorAll('[id]')].map((node) => [node.id, node]));
  const input = new Set();
  const queue = getQueue(account.userId);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = elements.map.getContext('2d');
  let world;
  let screen = 'menu';
  let drive = null;
  let car = null;
  let episode = null;
  let aftermath = null;
  let carView = 'chase';
  let dialog = null;
  let dialogFocus = null;
  let latest = {};
  let recent = [];
  let rideResults = [];
  let practice = null;
  let decisionAttempt = null;
  let resultView = null;
  let cooldown = 0;
  let assigning = false;
  let busy = false;
  let flushing = null;
  let authorizationLost = false;
  let chosenCategory = 'all';
  let statsVersion = 0;
  let nextOffset = null;
  let toastTimeout;
  let noticeTimeout;
  let neutralDistance = 0;
  let driveDistance = 0;
  let driveSeconds = 0;
  let planEvent = createEventPlanner();
  const junctionSignals = createJunctionSignals();
  let lastFrame = performance.now();
  let hudTime = 0;
  let coach = createDrivingCoach();
  let lastWarning;
  let wet = false;
  let engineProblem;
  const garageKey = `pdd-game:garage:${account.userId}`;
  let paintChoices = {};
  let selectedVehicle = defaultVehicle;
  try {
    const saved = JSON.parse(localStorage.getItem(garageKey));
    selectedVehicle = vehicleById(saved?.id) ?? defaultVehicle;
    paintChoices = Object.fromEntries(vehicles.flatMap(({ id }) => validPaint(saved?.paint?.[id]) ? [[id, saved.paint[id]]] : []));
  } catch { /* The garage still works in the current tab if storage is unavailable. */ }

  function updateGarage() {
    const paint = paintChoices[selectedVehicle.id] ?? selectedVehicle.color;
    root.querySelector(`input[name="vehicle-model"][value="${selectedVehicle.id}"]`).checked = true;
    elements['vehicle-paint'].value = paint;
    world?.setVehicle(selectedVehicle, paint);
  }

  function saveGarage() {
    updateGarage();
    try { localStorage.setItem(garageKey, JSON.stringify({ id: selectedVehicle.id, paint: paintChoices })); } catch { /* Session-only choice. */ }
  }

  elements['local-label'].hidden = !account.local;
  elements.school.hidden = account.local;
  for (const category of new Set(scenarios.map((scenario) => scenario.category))) {
    elements.categories.add(new Option(category, category));
  }

  try {
    world = await createWorld(elements.world, junctionSignals.signalAt);
  } catch (error) {
    console.error('Не удалось создать трёхмерную сцену.', error);
    root.classList.add('no-webgl');
    engineProblem = error.message.includes('npm run build:godot') && account.local ? error.message : 'Не удалось запустить Godot. Для поездки нужен включённый WebGL 2.';
    notify(engineProblem, true);
  }
  updateGarage();
  root.querySelector('.vehicle-setup').addEventListener('change', ({ target }) => {
    if (target.name === 'vehicle-model') {
      selectedVehicle = vehicleById(target.value) ?? defaultVehicle;
      saveGarage();
    }
  });
  elements['vehicle-paint'].addEventListener('input', ({ target }) => {
    paintChoices[selectedVehicle.id] = target.value;
    saveGarage();
  });

  function notify(message, keep = false) {
    clearTimeout(noticeTimeout);
    elements.notice.hidden = !message;
    elements.notice.textContent = message;
    if (message && !keep) noticeTimeout = setTimeout(() => { elements.notice.hidden = true; }, 4700);
  }

  function toast(message) {
    clearTimeout(toastTimeout);
    elements.toast.textContent = message;
    elements.toast.hidden = !message;
    if (message) toastTimeout = setTimeout(() => { elements.toast.hidden = true; }, 4300);
  }

  function show(view) {
    screen = view;
    for (const name of ['menu', 'catalog', 'decision', 'stats', 'driving']) elements[name].hidden = name !== view;
    elements['top-bar'].hidden = view === 'driving';
    elements.scrim.dataset.screen = view;
    root.classList.toggle('playing', view === 'driving');
    if (view === 'catalog') showCatalog();
    if (view === 'stats') showStats();
    if (view !== 'driving') window.scrollTo(0, 0);
  }

  function openDialog(type, html) {
    input.clear();
    if (!dialog) dialogFocus = document.activeElement;
    dialog = type;
    elements.dialog.innerHTML = html;
    elements['dialog-shade'].hidden = false;
    elements.driving.inert = true;
    elements.dialog.focus();
  }

  function closeDialog() {
    dialog = null;
    elements['dialog-shade'].hidden = true;
    elements.driving.inert = false;
    if (dialogFocus?.isConnected) dialogFocus.focus();
    dialogFocus = null;
  }

  function handleError(error) {
    if (error.status === 401) {
      authorizationLost = true;
      if (screen === 'driving') {
        openDialog('auth', `<h2>Сессия завершилась</h2><p>Войдите в автошколу, чтобы продолжить. Отложенные попытки привязаны к вашему аккаунту.</p><div class="dialog-actions">${primary('login', 'Войти в автошколу')}</div>`);
      } else notify('Сессия завершилась. Войдите в автошколу и снова откройте игру.', true);
    } else notify(error.status ? error.message : 'Не удалось связаться с сервером. Попробуйте снова.');
  }

  function flush() {
    if (flushing) return flushing;
    if (authorizationLost || !queue.data.size) return null;
    flushing = sendResults().finally(() => { flushing = null; });
    return flushing;
  }

  async function sendResults() {
    elements['save-status'].hidden = false;
    elements['save-status'].textContent = 'Сохраняем результат…';
    try {
      for (const [id, result] of queue.data) {
        try {
          const collection = result.observationId ? 'observations' : 'attempts';
          await request(`${collection}/${id}`, 'PUT', result);
        } catch (error) {
          if (![400, 404, 409].includes(error.status)) throw error;
          if (error.status !== 409) notify('Одна из попыток не принята сервером.');
        }
        queue.data.delete(id);
        queue.save();
      }
      elements['save-status'].hidden = true;
    } catch (error) {
      elements['save-status'].textContent = 'Результат ждёт отправки';
      if (error.status === 401) handleError(error);
    }
  }

  function showCatalog() {
    const format = elements['catalog-format'].value;
    const term = elements['rule-search'].value.trim().toLocaleLowerCase('ru');
    const matches = scenarios.filter((scenario) => {
      if (chosenCategory !== 'all' && scenario.category !== chosenCategory) return false;
      if (format !== 'all' && (scenario.format ?? 'driving') !== format) return false;
      const searchable = [scenario.title, scenario.category, ...scenario.rules.map(ruleCaption)].join(' ').toLocaleLowerCase('ru');
      return term.split(/\s+/).every((part) => searchable.includes(part));
    });
    elements['scenario-cards'].innerHTML = matches.map((scenario) => `
      <article class="scenario-card">
        <small>${scenario.category} · ${scenario.format === 'decision' ? 'Разбор решения' : 'За рулём'}</small><h2>${scenario.title}</h2><p>${scenario.instruction}</p>
        <div class="scenario-action">${latest[scenario.id] ? `<span class="state ${latest[scenario.id]}">${statusLabel[latest[scenario.id]]}</span>` : '<span></span>'}
        <button class="button button-dark" data-action="practice" data-scenario="${scenario.id}">${scenario.format === 'decision' ? 'Разобрать' : 'Отработать'}</button></div>
      </article>`).join('') || '<p>По этим фильтрам ситуаций нет.</p>';
  }

  function showDecision(result = null) {
    const { scenario, seed: variantSeed } = decisionAttempt;
    const options = scenario.options.map((_, index) => (index + variantSeed) % scenario.options.length);
    elements['decision-content'].innerHTML = `
      <p class="task-type">${scenario.category}</p><h1>${scenario.title}</h1><p class="decision-question">${scenario.instruction}</p>
      <div class="decision-options">${options.map((index) => `
        <button class="button button-dark decision-option${index === result?.correctAnswer ? ' correct' : ''}${index === result?.answer && result.outcome === 'failed' ? ' incorrect' : ''}"
          type="button" data-action="answer" data-answer="${index}" ${result ? 'disabled' : ''}>${scenario.options[index]}${index === result?.correctAnswer ? '<strong>Верный вариант</strong>' : ''}${index === result?.answer && result.outcome === 'failed' ? '<strong>Ваш ответ</strong>' : ''}</button>`).join('')}</div>
      ${result ? `<section class="decision-feedback" aria-live="polite"><h2>${result.outcome === 'passed' ? 'Верное решение' : 'Разбор ошибки'}</h2><ul class="rule-results">${resultsMarkup(result.rules)}</ul></section>
      <div class="dialog-actions">${primary('repeat-decision', 'Повторить')}${secondary('catalog', 'К ситуациям')}${secondary('stats', 'Моя статистика')}</div>` : ''}`;
    elements['decision-content'].querySelector(result ? 'h2' : 'h1')?.setAttribute('tabindex', '-1');
    elements['decision-content'].querySelector(result ? 'h2' : 'h1')?.focus();
  }

  async function startDecision(scenario, variantSeed) {
    if (busy || authorizationLost) return;
    busy = true;
    const initial = screen;
    try {
      const current = await request('drives', 'POST', { mode: 'scenario_practice' });
      const { id } = await request('attempts', 'POST', { driveId: current.id, scenarioId: scenario.id, seed: variantSeed, origin: START });
      if (screen !== initial) return;
      decisionAttempt = { id, scenario, seed: variantSeed };
      show('decision');
      showDecision();
    } catch (error) {
      handleError(error);
    } finally {
      busy = false;
    }
  }

  async function answerDecision(answer) {
    if (!decisionAttempt || busy) return;
    const current = decisionAttempt;
    busy = true;
    try {
      const result = await request(`attempts/${current.id}`, 'PUT', { answer });
      latest[current.scenario.id] = result.outcome;
      if (decisionAttempt === current && screen === 'decision') showDecision(result);
    } catch (error) {
      handleError(error);
    } finally {
      busy = false;
    }
  }

  async function showStats(offset = 0) {
    const tag = ++statsVersion;
    const mode = elements['mode-filter'].value;
    const format = elements['stats-format'].value;
    if (!offset) elements['stats-content'].textContent = 'Загружаем результаты…';
    try {
      await flush();
      const progress = await request(`progress?mode=${mode}&format=${format}&offset=${offset}`);
      if (tag !== statsVersion || screen !== 'stats') return;
      latest = progress.attempts;
      nextOffset = progress.nextOffset;
      const { passed = 0, failed = 0, warning = 0 } = progress.totals;
      if (!offset) {
        elements['stats-content'].innerHTML = `
          <div class="metrics"><div><span>Успешно</span><strong>${passed}</strong></div><div><span>С ошибками</span><strong>${failed}</strong></div><div><span>Доля успеха</span><strong>${percent(passed, failed)}</strong></div></div>
          <section class="stats-box"><h2>По правилам</h2>${warning ? `<p>Замечаний за поездки · ${warning}</p>` : ''}${progress.summary.length ? `<ul class="summary">${progress.summary.map((row) => `<li>${ruleMarkup(row.rule)}<span>${row.passed} верно · ${row.failed} с ошибкой${row.warned ? ` · ${row.warned} замеч.` : ''}</span><strong>${percent(row.passed, row.failed)}</strong></li>`).join('')}</ul>` : '<p>Результаты появятся после первой оценённой ситуации.</p>'}</section>
          <section class="stats-box"><h2>История попыток</h2><div id="history"></div><button id="more-results" class="button button-dark" data-action="more" hidden>Показать ещё</button></section>`;
      }
      const history = progress.history.map((row) => {
        const scenario = getScenario(row.scenarioId) ?? observations[row.scenarioId];
        if (!scenario) return '';
        const practiceId = row.observation ? scenario.practice : row.scenarioId;
        const vehicle = row.format === 'decision' ? '' : vehicleById(row.vehicleId)?.label;
        const context = [row.format === 'decision' ? 'Разбор решения' : modeLabels[row.mode], vehicle, date.format(new Date(row.completedAt))].filter(Boolean).join(' · ');
        return `<article class="history-row"><details><summary><strong>${scenario.title}</strong><span class="state ${row.outcome}">${outcomes[row.outcome]}</span><small>${context}</small></summary>
          ${row.rules.length ? `<ul class="rule-results">${resultsMarkup(row.rules)}</ul>` : '<p>Попытка без оценки.</p>'}</details>
          ${row.outcome === 'failed' && practiceId ? `<button class="button button-dark" data-action="practice" data-scenario="${practiceId}" data-seed="${row.observation ? '' : row.seed}">Отработать</button>` : ''}</article>`;
      }).join('');
      find('history').insertAdjacentHTML('beforeend', history || (!offset ? '<p>Завершённые попытки появятся здесь.</p>' : ''));
      find('more-results').hidden = nextOffset === null;
    } catch (error) {
      if (tag !== statsVersion || screen !== 'stats') return;
      if (!offset) elements['stats-content'].textContent = 'Не удалось получить статистику.';
      handleError(error);
    }
  }

  function updateTask() {
    elements['task-type'].textContent = episode ? episode.scenario.category : 'Свободная езда';
    elements['task-title'].textContent = episode?.scenario.title ?? 'Выберите направление';
    elements['task-objective'].textContent = episode ? objective(episode) : 'Дорожные ситуации появятся по ходу поездки.';
  }

  async function createEpisode(scenarioId, origin, variantSeed, site, direction, roadHalf) {
    const current = drive;
    const { id } = await request('attempts', 'POST', { driveId: current.id, scenarioId, origin, seed: variantSeed });
    const next = makeEpisode({ id, scenarioId, origin, seed: variantSeed, site, direction, roadHalf, free: current.mode === 'free_drive' });
    if (drive !== current || dialog === 'report') {
      queue.data.set(id, episodeResult(next, 'aborted'));
      queue.save();
      flush();
      return null;
    }
    return next;
  }

  async function start(mode, scenarioId, variantSeed = seed()) {
    const selected = getScenario(scenarioId);
    if (selected?.format === 'decision') return startDecision(selected, variantSeed);
    if (busy || !world || authorizationLost) {
      if (!world) notify(engineProblem ?? 'Для поездки нужен браузер с поддержкой WebGL 2.', true);
      return;
    }
    busy = true;
    const previousDrive = drive;
    const choice = selectedVehicle;
    const paint = paintChoices[choice.id] ?? choice.color;
    try {
      await flush();
      const progress = await request('progress');
      const newDrive = await request('drives', 'POST', { mode, vehicleId: choice.id });
      latest = progress.attempts;
      drive = newDrive;
      if (mode === 'scenario_practice') {
        const site = railPractice[scenarioId] && roadSites.find(({ kind }) => kind === railPractice[scenarioId]);
        const { origin, direction } = site ? siteApproaches(site)[0] : { origin: trainingOrigin(scenarioId) };
        episode = await createEpisode(scenarioId, origin, variantSeed, site, direction);
        practice = { scenarioId, seed: variantSeed };
        car = startCar(origin, selected.startDistance ?? 33, selected.startSide, scenarioId !== 'running-lights', choice);
        car.speed = episode.variant.startSpeed ?? 0;
        wet = Boolean(episode.variant.wet);
        world.setPracticeScenario(scenarioId, episode.variant, episode.site, episode.busLane);
      } else {
        episode = null;
        practice = null;
        car = startCar(START, 30, undefined, true, choice);
        wet = false;
        world.setPracticeScenario();
      }
      car.paint = paint;
      aftermath = null;
      planEvent = createEventPlanner();
      driveDistance = 0;
      driveSeconds = 0;
      junctionSignals.reset();
      if (episode?.junctionExercise) junctionSignals.startFlashing(episode.site, driveSeconds, true);
      coach = createDrivingCoach(mode === 'free_drive' ? saveObservation : undefined, junctionSignals.signalAt);
      lastWarning = null;
      elements['driving-warning'].hidden = true;
      rideResults = [];
      recent = [];
      resultView = null;
      cooldown = 0;
      neutralDistance = 99;
      elements['drive-mode'].textContent = modeLabels[mode];
      carView = 'chase';
      updateTask();
      toast('');
      closeDialog();
      show('driving');
      elements.world.focus();
    } catch (error) {
      drive = previousDrive;
      handleError(error);
    } finally {
      busy = false;
    }
  }

  function saveObservation(observationId, pose) {
    const definition = observations[observationId];
    queue.data.set(crypto.randomUUID(), {
      driveId: drive.id, observationId, origin: { x: pose.x, z: pose.z, yaw: pose.yaw },
      evidence: { speed: Math.round(Math.abs(pose.speed) * 36) / 10, seconds: Math.round(driveSeconds * 100) / 100 },
    });
    queue.save();
    rideResults.push({ ...definition, rules: observationRules(definition) });
    flush();
  }

  async function nextEpisode() {
    if (drive?.mode !== 'free_drive') return;
    const available = !assigning && !episode && !aftermath && cooldown <= 0 && neutralDistance >= 20;
    const planned = planEvent(car, driveDistance, latest, recent, available, world.tramReady);
    if (!planned) return;
    const { id, origin, site, direction, roadHalf } = planned;
    assigning = true;
    try {
      const next = await createEpisode(id, origin, seed(), site, direction, roadHalf);
      if (next) {
        episode = next;
        if (episode.junctionExercise) junctionSignals.startFlashing(episode.site, driveSeconds);
        updateTask();
      }
    } catch (error) {
      cooldown = 3;
      handleError(error);
    } finally {
      assigning = false;
    }
  }

  function finish(result, leaving = false) {
    if (!episode) return;
    const completed = episode;
    episode = null;
    if (completed.junctionExercise) junctionSignals.restore(completed.site, driveSeconds);
    else if (!leaving && completed.free && completed.shown) aftermath = completed;
    queue.data.set(completed.id, result);
    queue.save();
    flush();
    const { outcome, violations, shown } = result;
    const { id, title } = completed.scenario;
    const rules = describeResult(completed.scenario, outcome, violations, completed.variant);
    if (shown && outcome !== 'invalid') {
      recent = [...recent, id].slice(-3);
      if (outcome === 'passed' || outcome === 'failed') latest[id] = outcome;
      else latest[id] ??= 'seen';
    }
    if (shown) rideResults.push({ title, outcome, rules });
    if (leaving) return;
    if (drive.mode === 'scenario_practice') {
      openDialog('result', `<p class="state ${outcome}">${outcomes[outcome]}</p><h2>${title}</h2>${rules.length ? `<ul class="rule-results">${resultsMarkup(rules)}</ul>` : '<p>В этом эпизоде оценка не выставлена. Попробуйте пройти его ещё раз.</p>'}<div class="dialog-actions">${primary('repeat', 'Повторить')}${secondary('variation', 'Другой вариант')}${secondary('catalog', 'К ситуациям')}</div>`);
    } else {
      resultView = { title, outcome, rules };
      cooldown = 3;
      neutralDistance = 0;
      toast(outcome === 'aborted' ? '' : `${outcomes[outcome]} · ${title}`);
      updateTask();
    }
  }

  function pause() {
    if (!drive || dialog) return;
    openDialog('pause', `<h2>Пауза</h2>${resultView && drive.mode === 'free_drive' ? `<p>Последний эпизод · ${resultView.title} · ${outcomes[resultView.outcome]}</p>` : ''}
      <div class="dialog-actions">${primary('resume', 'Продолжить')}${resultView?.rules.length ? secondary('review', 'Разбор эпизода') : ''}${secondary('map', 'Карта города')}${secondary('controls', 'Управление')}${secondary('end', 'Завершить')}</div>`);
  }

  function review() {
    if (!resultView?.rules.length) return;
    openDialog('review', `<h2>${resultView.title}</h2><ul class="rule-results">${resultsMarkup(resultView.rules)}</ul><div class="dialog-actions">${primary('resume', 'К поездке')}</div>`);
  }

  function controls() {
    openDialog('controls', `<h2>Управление</h2><dl class="controls-list"><dt>Газ</dt><dd><kbd>W</kbd> <kbd>↑</kbd></dd><dt>Руль</dt><dd><kbd>A</kbd> <kbd>D</kbd> <kbd>←</kbd> <kbd>→</kbd></dd><dt>Рабочий тормоз</dt><dd><kbd>Пробел</kbd></dd><dt>Экстренный тормоз</dt><dd><kbd>B</kbd></dd><dt>Ручник</dt><dd><kbd>V</kbd></dd><dt>Тормоз / задний ход после остановки</dt><dd><kbd>S</kbd> <kbd>↓</kbd></dd><dt>Поворотники</dt><dd><kbd>Q</kbd> <kbd>E</kbd></dd><dt>Аварийная сигнализация</dt><dd><kbd>H</kbd></dd><dt>Ближний свет</dt><dd><kbd>L</kbd></dd><dt>Двигатель</dt><dd><kbd>I</kbd></dd><dt>Камера</dt><dd><kbd>C</kbd></dd><dt>Посмотреть в стороны</dt><dd><kbd>Z</kbd> <kbd>X</kbd></dd><dt>Карта города</dt><dd><kbd>M</kbd></dd></dl>
      <p><small>Модели машин адаптированы из <a href="https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5" target="_blank" rel="noopener noreferrer">Generic Passenger Car Pack</a> от Comrade1280 (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>).</small></p>
      <div class="dialog-actions">${primary('resume', 'К поездке')}</div>`);
  }

  function cityMap() {
    openDialog('map', `<h2>Москва в миниатюре</h2><canvas class="city-overview" width="600" height="480" aria-label="Дороги, река, ориентиры и положение машины"></canvas>
      <p class="map-legend"><span>Переходы</span><span>Переезды</span><span>Остановки</span><span>Ограничения скорости</span><span>Перекрёстки</span><span>Жилые зоны и дворы</span></p>
      <ol class="landmark-list">${landmarks.map(({ title }) => `<li>${title}</li>`).join('')}</ol>
      <div class="dialog-actions">${primary('resume', 'К поездке')}</div>`);
    drawCityMap(elements.dialog.querySelector('canvas').getContext('2d'), car, episode);
  }

  function endRide() {
    if (episode) finish(episodeResult(episode, 'aborted'), true);
    if (drive?.mode === 'free_drive') {
      const records = rideResults.map(({ title, outcome, rules }) => `<details><summary>${title}<span class="state ${outcome}">${outcomes[outcome]}</span></summary>${rules.length ? `<ul class="rule-results">${resultsMarkup(rules)}</ul>` : '<p>Попытка без оценки.</p>'}</details>`).join('');
      openDialog('report', `<h2>Итоги поездки</h2>${records || '<p>Вы ещё не встретили оцениваемые ситуации в этой поездке.</p>'}<div class="dialog-actions">${primary('stats', 'Моя статистика')}${secondary('menu', 'В меню')}</div>`);
    } else leave('catalog');
  }

  function leave(view) {
    if (episode) finish(episodeResult(episode, 'aborted'), true);
    aftermath = null;
    drive = null;
    car = null;
    junctionSignals.reset();
    world?.setPracticeScenario();
    decisionAttempt = null;
    resultView = null;
    closeDialog();
    show(view);
  }

  function interact(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (['menu', 'catalog', 'stats'].includes(action)) leave(action);
    else if (action === 'free') start('free_drive');
    else if (action === 'practice') start('scenario_practice', target.dataset.scenario, target.dataset.seed ? Number(target.dataset.seed) : undefined);
    else if (action === 'answer') answerDecision(Number(target.dataset.answer));
    else if (action === 'repeat-decision' && decisionAttempt) startDecision(decisionAttempt.scenario, (decisionAttempt.seed + 1) >>> 0);
    else if (action === 'camera') {
      carView = carView === 'chase' ? 'driver' : 'chase';
      if (event.detail) elements.world.focus();
    }
    else if (car && ['left', 'right', 'hazards', 'headlights'].includes(action)) {
      toggleLights(car, action);
      if (event.detail) elements.world.focus();
    }
    else if (action === 'engine' && car) {
      if (!toggleEngine(car)) toast('Остановитесь, чтобы выключить двигатель.');
      if (event.detail) elements.world.focus();
    }
    else if (action === 'pause') pause();
    else if (action === 'map' && car) {
      if (event.detail && !dialog) elements.world.focus();
      cityMap();
    }
    else if (action === 'controls') controls();
    else if (action === 'review') review();
    else if (action === 'resume') closeDialog();
    else if (action === 'end') endRide();
    else if (action === 'more' && nextOffset !== null) showStats(nextOffset);
    else if (action === 'login') location.assign(account.login);
    else if (action === 'repeat' && practice) start('scenario_practice', practice.scenarioId, practice.seed);
    else if (action === 'variation' && practice) start('scenario_practice', practice.scenarioId, (practice.seed + 1) >>> 0);
  }

  let lastDraw = -Infinity;
  function runFrame(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.06);
    lastFrame = now;
    const moving = world && car && drive && !dialog && !authorizationLost;
    let throttle = false;
    if (moving) {
      const braking = input.has('Space');
      const keys = {
        gas: input.has('KeyW') || input.has('ArrowUp'), reverse: input.has('KeyS') || input.has('ArrowDown'),
        left: input.has('KeyA') || input.has('ArrowLeft'), right: input.has('KeyD') || input.has('ArrowRight'), brake: braking,
        emergency: input.has('KeyB'), handbrake: input.has('KeyV'), wet,
        speedLimit: episode?.shown && episode.scenario.id === 'breakdown-hazard' ? 5 : 25,
      };
      const vehicles = world.vehicles();
      advanceCar(car, keys, dt, vehicles, world.motion);
      throttle = car.engineRunning && !car.braking && (keys.gas || keys.reverse && car.speed < 0);
      driveSeconds += dt;
      cooldown = Math.max(0, cooldown - dt);
      const travel = Math.abs(car.speed) * dt;
      driveDistance += travel;
      neutralDistance += travel;
      const tick = (current) => {
        const junction = current.site?.kind === 'signalJunction' ? current.site : null;
        const axis = junction?.approaches[current.direction]?.axis;
        return tickEpisode(current, car, dt, vehicles, junction && junctionSignals.signalAt(junction, axis, driveSeconds));
      };
      if (aftermath) {
        tick(aftermath);
        const { along, side } = measure(aftermath.origin, car);
        if (Math.hypot(along, side) > 76 || along > 52
          || (aftermath.scenario.id === 'emergency-stop' && aftermath.seconds > 18 && along < -36)) aftermath = null;
      }
      const current = episode;
      if (current) {
        const shown = current.shown;
        const result = tick(current);
        if (result) finish(result);
        else if (current.junctionExercise && current.shown !== shown) updateTask();
      }
      const gradedApproach = current?.shown ? current.junctionExercise : undefined;
      const gradedZone = current?.shown && current.site?.access ? current.site : undefined;
      const warning = dt > 0 && (drive.mode === 'free_drive' || practice?.scenarioId === 'lane')
        ? coach(car, vehicles, dt, driveSeconds, { gradedApproach, gradedZone }) : null;
      if (warning !== lastWarning) {
        lastWarning = warning;
        elements['driving-warning'].hidden = !warning;
        elements['warning-text'].textContent = warning?.text ?? '';
        elements['warning-rules'].textContent = warning?.rules ?? '';
      }
      if (car.speed > 0.8) nextEpisode();
    }
    if (car && now - hudTime > 67) {
      elements.speed.value = String(Math.round(Math.abs(car.speed) * 3.6));
      const lights = signalLights(car, now / 1000);
      elements['left-lamp'].classList.toggle('lit', lights.left);
      elements['right-lamp'].classList.toggle('lit', lights.right);
      elements['left-lamp'].setAttribute('aria-pressed', String(car.indicator === 'left'));
      elements['right-lamp'].setAttribute('aria-pressed', String(car.indicator === 'right'));
      elements.hazard.setAttribute('aria-pressed', String(car.hazards));
      elements.hazard.classList.toggle('lit', car.hazards && lights.left);
      elements.headlights.setAttribute('aria-pressed', String(car.lowBeam));
      elements.engine.setAttribute('aria-pressed', String(car.engineRunning));
      const status = [!car.engineRunning && 'Двигатель выключен', wet && 'Мокрый асфальт', car.skidding && 'Занос', input.has('KeyB') && 'Экстренное торможение',
        car.surface === 'sidewalk' && 'Тротуар', car.surface === 'verge' && 'Вне проезжей части'].filter(Boolean).join(' · ');
      elements['surface-status'].hidden = !status;
      elements['surface-status'].textContent = status;
      drawMap(map, car, episode);
      hudTime = now;
    }
    const view = input.has('KeyZ') ? 'left' : input.has('KeyX') ? 'right' : carView;
    if (world && (moving || now - lastDraw >= (car ? 90 : reduceMotion ? 800 : 0))) {
      world.draw(car, episode ?? aftermath, view, now / 1000, car?.braking, moving || !car ? dt : 0, Boolean(moving), throttle, car ? driveSeconds : now / 1000);
      lastDraw = now;
    }
    requestAnimationFrame(runFrame);
  }

  const driveKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyB', 'KeyV', 'KeyQ', 'KeyE', 'KeyH', 'KeyL', 'KeyI', 'KeyZ', 'KeyX', 'KeyC', 'KeyM']);
  window.addEventListener('keydown', (event) => {
    if (screen !== 'driving') return;
    if (event.code === 'Escape') {
      if (['pause', 'controls', 'review', 'map'].includes(dialog)) closeDialog();
      else if (!dialog) pause();
      return;
    }
    if (dialog) {
      if (event.code === 'KeyM' && dialog === 'map' && !event.repeat) closeDialog();
      if (event.key === 'Tab') {
        const focusable = [...elements.dialog.querySelectorAll('button, a[href], summary')];
        const first = focusable.at(0);
        const last = focusable.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === elements.dialog)) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
      return;
    }
    if (!driveKeys.has(event.code)) return;
    if (event.code === 'Space' && event.target.closest('button')) return;
    event.preventDefault();
    input.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyC') carView = carView === 'chase' ? 'driver' : 'chase';
    if (event.code === 'KeyM') cityMap();
    if (event.code === 'KeyQ') toggleLights(car, 'left');
    if (event.code === 'KeyE') toggleLights(car, 'right');
    if (event.code === 'KeyH') toggleLights(car, 'hazards');
    if (event.code === 'KeyL') toggleLights(car, 'headlights');
    if (event.code === 'KeyI' && !toggleEngine(car)) toast('Остановитесь, чтобы выключить двигатель.');
  }, true);
  window.addEventListener('keyup', (event) => input.delete(event.code), true);
  window.addEventListener('blur', () => { if (screen === 'driving' && !dialog) pause(); });
  window.addEventListener('online', flush);
  elements.categories.addEventListener('change', (event) => { chosenCategory = event.target.value; showCatalog(); });
  elements['catalog-format'].addEventListener('change', showCatalog);
  elements['rule-search'].addEventListener('input', showCatalog);
  elements['mode-filter'].addEventListener('change', () => showStats());
  elements['stats-format'].addEventListener('change', () => showStats());
  elements.world.addEventListener('webglcontextlost', () => {
    world = null;
    if (episode) finish(episodeResult(episode, 'invalid'), true);
    if (screen === 'driving') endRide();
    notify('Соединение с 3D-графикой потеряно. Перезагрузите страницу.', true);
  });
  root.addEventListener('click', interact);
  setInterval(flush, 8000);
  setInterval(async () => {
    if (screen !== 'driving' || authorizationLost) return;
    try { await request('session'); } catch (error) {
      if (error.status !== 401) pause();
      handleError(error);
    }
  }, 60_000);
  show('menu');
  try { latest = (await request('progress')).attempts; } catch (error) { handleError(error); }
  flush();
  requestAnimationFrame(runFrame);
}
