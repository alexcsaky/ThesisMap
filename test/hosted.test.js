// Hosted conditions: some hosts give every file a modification time of 0. The server must still load the
// opportunities (it once treated mtime 0 as "already loaded" and /api/status answered 500).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { statSync, utimesSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPP = join(ROOT, 'data', 'opportunities.json');

test('server loads opportunities when files have mtime 0, and ranks', async () => {
  const st = statSync(OPP);
  utimesSync(OPP, 0, 0);
  const port = 3900 + Math.floor(Math.random() * 90);
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: mkdtempSync(join(tmpdir(), 'tm-hosted-')) };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const srv = spawn(process.execPath, [join(ROOT, 'src', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((res, rej) => { srv.stdout.on('data', (d) => /ThesisMap on/.test(String(d)) && res()); srv.on('exit', (c) => rej(new Error(`server exited ${c}`))); setTimeout(() => rej(new Error('server did not start')), 15000); });
    const base = `http://localhost:${port}`;
    const status = await fetch(`${base}/api/status`);
    assert.equal(status.status, 200);
    const s = await status.json();
    assert.ok(s.data.count > 0 && s.data.generated_at, 'opportunities loaded');
    let sess = await (await fetch(`${base}/api/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: 'demo' }) })).json();
    for (let i = 0; i < 40 && sess.stage !== 'results'; i++) {
      const inp = await (await fetch(`${base}/api/sessions/${sess.id}/persona-next`)).json();
      if (inp.done) break;
      sess = await (await fetch(`${base}/api/sessions/${sess.id}/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(inp) })).json();
    }
    const r = await fetch(`${base}/api/sessions/${sess.id}/results`);
    assert.equal(r.status, 200);
    assert.ok((await r.json()).shortlist.length > 0, 'ranking returns a shortlist');
  } finally {
    srv.kill();
    utimesSync(OPP, st.atime, st.mtime);
  }
});
