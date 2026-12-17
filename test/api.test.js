import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/server.js';

async function request(url, method = 'GET') {
  let status, headers, body;
  const res = {
    headersSent: false,
    writeHead(code, h) { status = code; headers = h; this.headersSent = true; },
    end(value) { body = value; }
  };
  await handleRequest({ url, method }, res);
  return { status, headers, body: body?.toString() };
}

test('API returns filtered summaries and rejects invalid filters', async () => {
  const response = await request('/api/dashboard?service=auth-api&start=2026-10-01&end=2026-10-02');
  assert.equal(response.status, 200);
  const data = JSON.parse(response.body);
  assert.equal(data.services.length, 1);
  assert.equal(data.daily.length, 2);
  assert.equal((await request('/api/dashboard?service=missing')).status, 400);
  assert.equal((await request('/api/usage?start=2026-02-30')).status, 400);
  assert.equal((await request('/api/usage?start=2026-10-20&end=2026-10-01')).status, 400);
});

test('page and assets are served; unknown routes and methods are rejected', async () => {
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.body, /Service health/);
  assert.equal((await request('/app.js')).status, 200);
  assert.equal((await request('/styles.css')).status, 200);
  assert.equal((await request('/missing')).status, 404);
  assert.equal((await request('/', 'POST')).status, 405);
});
