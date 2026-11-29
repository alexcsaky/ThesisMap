// Local storage for sessions (decision log), private application uploads and the private talent list.
// Everything here lives under data/local/, which is git-ignored and never leaves the machine.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ROOT, STATE_DIR } from './cache.js';

export const LOCAL = STATE_DIR ? join(STATE_DIR, 'local') : join(ROOT, 'data', 'local');
const SESS = join(LOCAL, 'sessions');
const PRIV = join(LOCAL, 'private');
mkdirSync(SESS, { recursive: true });
mkdirSync(PRIV, { recursive: true });

export function newId() { return randomUUID().slice(0, 8) + Date.now().toString(36).slice(-4); }

export function saveSession(s) {
  s.updated_at = new Date().toISOString();
  writeFileSync(join(SESS, `${s.id}.json`), JSON.stringify(s, null, 1));
  return s;
}
export function loadSession(id) {
  if (!/^[a-z0-9-]+$/i.test(id)) return null;
  const p = join(SESS, `${id}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}
export function listSessions() {
  return readdirSync(SESS).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(SESS, f), 'utf8')));
}

function readPriv(name) {
  const p = join(PRIV, name);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : [];
}
function writePriv(name, rows) { writeFileSync(join(PRIV, name), JSON.stringify(rows, null, 1)); }

export const privateApps = { list: () => readPriv('applications.json'), save: (rows) => writePriv('applications.json', rows) };
export const privateTalent = { list: () => readPriv('talent.json'), save: (rows) => writePriv('talent.json', rows) };
