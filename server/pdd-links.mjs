import { readFile } from 'node:fs/promises';
import { ruleId, scenarios } from '../game/catalog.mjs';

import { observations } from '../game/observations.mjs';

const ruleIds = new Set([...scenarios, ...Object.values(observations)].flatMap(({ rules }) => rules.map(ruleId)));
const types = new Set(['rule', 'sign', 'marking']);
const validId = /^(?:rule|sign|marking):\d+(?:\.\d+)*(?:\(\d+\)|[a-zа-яё])?$/u;

function entries(object, label) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error(`${label} должен быть объектом.`);
  return Object.entries(object);
}

function articlePath(value, label, origin) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\s\p{Cc}\\{}]/u.test(value)) {
    throw new Error(`${label}: ожидается путь к статье на домене автошколы.`);
  }
  const url = new URL(value, origin);
  if (url.origin !== origin.origin || url.pathname.startsWith('//')) {
    throw new Error(`${label}: ожидается путь к статье на домене автошколы.`);
  }
  return url.href.slice(url.origin.length);
}

function expand(template, number) {
  return template.replaceAll('{section}', encodeURIComponent(number.split('.')[0]))
    .replaceAll('{number}', encodeURIComponent(number).replaceAll('(', '%28').replaceAll(')', '%29'));
}

export async function loadRuleLinks(file, origin) {
  if (!file) return {};
  try {
    const config = JSON.parse(await readFile(file, 'utf8'));
    for (const [key] of entries(config, 'Конфиг')) {
      if (key !== 'templates' && key !== 'overrides') throw new Error(`Неизвестное поле ${key}.`);
    }
    const { templates = {}, overrides = {} } = config;
    for (const [type, template] of entries(templates, 'templates')) {
      if (!types.has(type) || typeof template !== 'string' || !template.includes('{number}')) {
        throw new Error(`templates.${type}: ожидается шаблон для rule, sign или marking с {number}.`);
      }
      articlePath(expand(template, '1.1'), `templates.${type}`, origin);
    }
    const links = {};
    for (const id of ruleIds) {
      const [type, number] = id.split(':');
      if (Object.hasOwn(templates, type)) links[id] = articlePath(expand(templates[type], number), id, origin);
    }
    for (const [id, path] of entries(overrides, 'overrides')) {
      if (!validId.test(id)) throw new Error(`Недопустимый идентификатор ${id}.`);
      links[id] = articlePath(path, id, origin);
    }
    return links;
  } catch (error) {
    throw new Error(`Ошибка GAME_PDD_LINKS_FILE (${file}): ${error.message}`, { cause: error });
  }
}
