import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CATALOG_VERSION, CITY, VEHICLE, SOURCE_REVISION, describeResult, getScenario, variantOf } from '../game/catalog.mjs';

import { observations, observationRules } from '../game/observations.mjs';
import { supportsFreeEvent } from '../game/road-sites.mjs';

const contentRevisions = { 1: SOURCE_REVISION, 2: SOURCE_REVISION, 3: SOURCE_REVISION, 4: SOURCE_REVISION, 5: SOURCE_REVISION, 6: SOURCE_REVISION, 7: SOURCE_REVISION, 8: SOURCE_REVISION, 9: SOURCE_REVISION, 10: SOURCE_REVISION, 11: SOURCE_REVISION, 12: SOURCE_REVISION, 13: SOURCE_REVISION, 14: SOURCE_REVISION };

const isoNow = () => new Date().toISOString();

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 4000;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS drives (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL,
      city_id TEXT NOT NULL, vehicle_id TEXT NOT NULL, started_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY, drive_id TEXT NOT NULL REFERENCES drives(id), scenario_id TEXT NOT NULL,
      version INTEGER NOT NULL, seed INTEGER NOT NULL, origin TEXT NOT NULL, assigned_at TEXT NOT NULL,
      result TEXT, outcome TEXT, shown INTEGER, completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS drives_user ON drives(user_id);
    CREATE INDEX IF NOT EXISTS attempts_drive ON attempts(drive_id, completed_at);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  `);

  const statement = (sql) => db.prepare(sql);
  const sessionById = statement('SELECT * FROM sessions WHERE id = ? AND expires > ?');
  const driveById = statement('SELECT * FROM drives WHERE id = ? AND user_id = ?');
  const attemptById = statement(`
    SELECT a.*, d.mode, d.city_id, d.vehicle_id FROM attempts a JOIN drives d ON a.drive_id = d.id
    WHERE a.id = ? AND d.user_id = ?
  `);
  const insertSession = statement('INSERT INTO sessions VALUES (?, ?, ?, ?)');
  const deleteSession = statement('DELETE FROM sessions WHERE id = ?');
  const clearExpired = statement('DELETE FROM sessions WHERE expires <= ?');
  const extendSession = statement('UPDATE sessions SET expires = ? WHERE id = ? AND expires > ?');
  const insertDrive = statement('INSERT INTO drives VALUES (?, ?, ?, ?, ?, ?)');
  const insertAttempt = statement(`
    INSERT INTO attempts (id, drive_id, scenario_id, version, seed, origin, assigned_at) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertObservation = statement(`
    INSERT INTO attempts (id, drive_id, scenario_id, version, seed, origin, assigned_at, result, outcome, shown, completed_at)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 1, ?) ON CONFLICT(id) DO NOTHING
  `);
  const endAttempt = statement('UPDATE attempts SET result = ?, outcome = ?, shown = ?, completed_at = ? WHERE id = ? AND result IS NULL');
  const latestScenarios = statement(`
    WITH outcome_by_recency AS (
      SELECT scenario_id, outcome, row_number() OVER (
        PARTITION BY scenario_id ORDER BY CASE WHEN outcome IN ('passed', 'failed') THEN 0 ELSE 1 END,
        completed_at DESC, a.rowid DESC
      ) AS rank
      FROM attempts a JOIN drives d ON a.drive_id = d.id
      WHERE d.user_id = ? AND outcome IS NOT NULL AND shown = 1 AND outcome NOT IN ('invalid', 'warning') AND coalesce(json_extract(a.result, '$.observation'), 0) = 0
    )
    SELECT scenario_id, CASE WHEN outcome IN ('passed', 'failed') THEN outcome ELSE 'seen' END AS last
    FROM outcome_by_recency WHERE rank = 1
  `);
  const historyFor = statement(`
    SELECT a.*, d.mode, d.city_id, d.vehicle_id FROM attempts a JOIN drives d ON a.drive_id = d.id
    WHERE d.user_id = ? AND completed_at IS NOT NULL AND (? = 'all' OR d.mode = ?)
      AND (? = 'all' OR coalesce(json_extract(a.result, '$.format'), 'driving') = ?)
    ORDER BY completed_at DESC, a.rowid DESC LIMIT ? OFFSET ?
  `);
  const summaryFor = statement(`
    SELECT json_extract(rule.value, '$.rule') AS rule,
      sum(json_extract(rule.value, '$.outcome') = 'passed') AS passed,
      sum(json_extract(rule.value, '$.outcome') = 'failed') AS failed,
      sum(json_extract(rule.value, '$.outcome') = 'warning') AS warned,
      max(a.completed_at) AS last_at
    FROM drives d JOIN attempts a ON a.drive_id = d.id, json_each(a.result, '$.rules') AS rule
    WHERE d.user_id = ? AND (? = 'all' OR d.mode = ?)
      AND (? = 'all' OR coalesce(json_extract(a.result, '$.format'), 'driving') = ?) GROUP BY 1 ORDER BY 1
  `);
  const countsFor = statement(`
    SELECT outcome, count(*) AS total FROM attempts a JOIN drives d ON a.drive_id = d.id
    WHERE d.user_id = ? AND completed_at IS NOT NULL AND (? = 'all' OR d.mode = ?)
      AND (? = 'all' OR coalesce(json_extract(a.result, '$.format'), 'driving') = ?) GROUP BY outcome
  `);

  function serialize(row) {
    return {
      id: row.id, driveId: row.drive_id, scenarioId: row.scenario_id,
      version: row.version, seed: row.seed, origin: JSON.parse(row.origin),
      sourceRevision: contentRevisions[row.version],
      mode: row.mode, cityId: row.city_id, vehicleId: row.vehicle_id, completedAt: row.completed_at,
      format: 'driving', ...JSON.parse(row.result),
    };
  }

  function grade(row, input) {
    const scenario = getScenario(row.scenario_id);
    if (scenario.format === 'decision') {
      const { answer } = input;
      if (!Number.isInteger(answer) || answer < 0 || answer >= scenario.options.length) return null;
      const outcome = answer === scenario.correct ? 'passed' : 'failed';
      return { format: 'decision', answer, correctAnswer: scenario.correct, outcome, shown: true,
        rules: scenario.rules.map((rule) => ({ rule, outcome, reason: scenario.explanation })) };
    }
    if (!Array.isArray(input.violations)) return null;
    const allowed = scenario.failures ? Object.keys(scenario.failures) : ['decision'];
    if (input.violations.some((code) => !allowed.includes(code))) return null;
    if (input.outcome === 'failed' && input.violations.length === 0) return null;
    const variant = variantOf(row.scenario_id, row.seed);
    return { ...input, rules: describeResult(scenario, input.outcome, input.violations, variant) };
  }

  return {
    close: () => db.close(),
    readSession: (id) => id && sessionById.get(id, Date.now()),
    deleteSession: (id) => id && deleteSession.run(id),
    refreshSession: (id, expires) => extendSession.run(expires, id, Date.now()).changes === 1,
    newSession(userId, token, expires) {
      clearExpired.run(Date.now());
      const id = randomUUID();
      insertSession.run(id, userId, token, expires);
      return id;
    },
    startDrive(userId, mode, vehicleId = VEHICLE) {
      const id = randomUUID();
      insertDrive.run(id, userId, mode, CITY, vehicleId, isoNow());
      return { id, mode, cityId: CITY, vehicleId };
    },
    assign(userId, { driveId, scenarioId, seed, origin }) {
      const drive = driveById.get(driveId, userId);
      if (!drive || (drive.mode === 'free_drive' && !supportsFreeEvent(scenarioId, origin))) return null;
      const id = randomUUID();
      insertAttempt.run(id, driveId, scenarioId, CATALOG_VERSION, seed, JSON.stringify(origin), isoNow());
      return { id };
    },
    record(userId, id, input) {
      const row = attemptById.get(id, userId);
      if (!row) return { status: 404 };
      if (observations[row.scenario_id]) return { status: 404 };
      const normalized = grade(row, input);
      if (!normalized) return { status: 400 };
      const result = JSON.stringify(normalized);
      if (!row.result) endAttempt.run(result, normalized.outcome, Number(normalized.shown), isoNow(), id);
      const stored = attemptById.get(id, userId);
      const same = stored.result === result || (row.result && input.outcome && Object.entries(input).every(([key, value]) => JSON.stringify(JSON.parse(stored.result)[key]) === JSON.stringify(value)));
      return same ? { status: 200, data: serialize(stored) } : { status: 409 };
    },
    observe(userId, id, { driveId, observationId, origin, evidence }) {
      const drive = driveById.get(driveId, userId);
      if (drive?.mode !== 'free_drive') return { status: 404 };
      const definition = observations[observationId];
      const result = JSON.stringify({ outcome: definition.outcome, observation: true, shown: true, evidence,
        violations: definition.outcome === 'failed' ? [observationId] : [], rules: observationRules(definition) });
      const position = JSON.stringify(origin);
      const time = isoNow();
      insertObservation.run(id, driveId, observationId, CATALOG_VERSION, position, time, result, definition.outcome, time);
      const row = attemptById.get(id, userId);
      if (!row) return { status: 404 };
      return row.drive_id === driveId && row.scenario_id === observationId && row.origin === position && row.result === result
        ? { status: 200, data: serialize(row) } : { status: 409 };
    },
    progress(userId, mode, offset, format = 'all') {
      const filter = [userId, mode, mode, format, format];
      const page = historyFor.all(...filter, 31, offset);
      return {
        schemaVersion: 1,
        attempts: Object.fromEntries(latestScenarios.all(userId).map(({ scenario_id, last }) => [scenario_id, last])),
        summary: summaryFor.all(...filter),
        totals: Object.fromEntries(countsFor.all(...filter).map(({ outcome, total }) => [outcome, total])),
        history: page.slice(0, 30).map(serialize),
        nextOffset: page.length > 30 ? offset + 30 : null,
      };
    },
  };
}
