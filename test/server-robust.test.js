// The server must survive malformed requests: a path of "//" once crashed it (Invalid URL thrown outside the handler).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 3400 + Math.floor(Math.random() * 400);

function raw(requestLine, host = 'localhost') {
  return new Promise((resolve, reject) => {
    const s = connect(PORT, '127.0.0.1', () => s.end(`${requestLine}\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
    let out = '';
    s.on('data', (d) => { out += d; });
    s.on('end', () => resolve(out));
    s.on('error', reject);
  });
}

async function waitUp() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/api/status`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

test('malformed paths and Host headers get an answer, and the server keeps serving', async () => {
  const env = { ...process.env, PORT: String(PORT) };
  delete env.THESISMAP_ANTHROPIC_API_KEY; delete env.ANTHROPIC_API_KEY; delete env.THESISMAP_PASSWORD;
  const srv = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  try {
    await waitUp();
    const a = await raw('GET // HTTP/1.1', `localhost:${PORT}`);
    assert.match(a, /^HTTP\/1\.1 (200|400|404)/);
    const b = await raw('GET //evil.example/x HTTP/1.1', `localhost:${PORT}`);
    assert.match(b, /^HTTP\/1\.1 (200|400|404)/);
    const d = await raw('GET /%E0%A4%A.js HTTP/1.1', `localhost:${PORT}`);
    assert.match(d, /^HTTP\/1\.1 400/);
    const e = await raw('GET /interview/%E0%A4%A HTTP/1.1', `localhost:${PORT}`);
    assert.match(e, /^HTTP\/1\.1 200/);
    const c = await raw('GET /api/status HTTP/1.1', 'bad host[');
    assert.match(c, /^HTTP\/1\.1 200/);
    const r = await fetch(`http://127.0.0.1:${PORT}/api/status`);
    assert.equal(r.status, 200);
    // Vendored fonts may be cached; pages and the API may not.
    const font = await fetch(`http://127.0.0.1:${PORT}/vendor/fonts/ibm-plex-mono-latin-400-normal.woff2`);
    assert.equal(font.status, 200);
    assert.match(font.headers.get('cache-control'), /max-age=\d+/);
    assert.equal((await fetch(`http://127.0.0.1:${PORT}/`)).headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(srv.exitCode, null);
  } finally {
    srv.kill();
  }
});
