// Hosted conditions: some hosts give every file a modification time of zero. The server must still load the listings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { statSync, utimesSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

test('listings load when every data file has an mtime of zero (as on the host)', async () => {
  const file = join('data', 'opportunities.json');
  const before = statSync(file);
  utimesSync(file, 0, 0);
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), THESISMAP_STATE_DIR: mkdtempSync(join(tmpdir(), 'tm-mtime0-')) };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  try {
    assert.equal(statSync(file).mtimeMs, 0);
    let st = null;
    for (let i = 0; i < 80 && !st; i++) { try { const r = await fetch(`${base}/api/status`); if (r.status) st = r; } catch { /* starting */ } if (!st) await new Promise((r) => setTimeout(r, 100)); }
    assert.ok(st, 'server answered');
    assert.equal(st.status, 200, '/api/status answers 200 with mtime 0');
    const s = await st.json();
    assert.ok(s.data.generated_at, 'status carries the listings file date');
    const persona = await (await fetch(`${base}/api/persona`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    const res = await fetch(`${base}/api/sessions/${persona.id}/results`);
    assert.equal(res.status, 200);
    const r = await res.json();
    assert.ok(r.counts.close_matches > 0, 'ranking runs on the listings');
  } finally {
    child.kill();
    utimesSync(file, before.atime, before.mtime);
  }
});
