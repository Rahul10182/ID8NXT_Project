import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, loadData, totals, filterRecords, dashboard } from '../src/data.js';

const row = { date: '2026-10-01', service: 'api', region: 'us', requests: 100, errors: 2, p95_ms: 40, cost_usd: 3 };

test('normalize handles identical duplicates, conflicting keys and missing latency', () => {
  const { records, quality } = normalize([
    row, { ...row, service: 'API' }, { ...row, requests: 200 },
    { ...row, date: '2026-10-02', service: ' API ', p95_ms: null },
    { ...row, date: '2026-02-30' }, { ...row, errors: 101 }
  ]);
  assert.equal(records.length, 2);
  assert.equal(records[1].service, 'api');
  assert.equal(records[1].p95_ms, null);
  assert.deepEqual(quality, { raw: 6, duplicates: 1, conflicts: 1, invalid: 2, renamed: 1, missingLatency: 1 });
});

test('weighted error rate and zero traffic', () => {
  assert.equal(totals([row, { ...row, requests: 900, errors: 8 }]).errorRate, 1);
  assert.equal(totals([]).errorRate, null);
});

test('filters and summary honor service and inclusive dates', () => {
  const rows = [row, { ...row, service: 'other' }, { ...row, date: '2026-10-02' }];
  const filtered = filterRecords(rows, { service: 'api', start: '2026-10-02', end: '2026-10-02' });
  assert.equal(filtered.length, 1);
  assert.equal(dashboard(filtered).services[0].latestP95, 40);
  assert.equal(dashboard(filtered).services[0].priorDays, 0);
});

test('provided data has expected coverage and quality flags', () => {
  const { records, quality } = loadData();
  assert.equal(quality.raw, 241);
  assert.equal(quality.duplicates, 1);
  assert.equal(quality.conflicts, 1);
  assert.equal(quality.missingLatency, 2);
  assert.equal(quality.invalid, 1);
  assert.equal(records.length, 238);
  assert.equal(new Set(records.map(r => r.service)).size, 8);
});
