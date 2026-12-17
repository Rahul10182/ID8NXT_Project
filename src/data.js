import { readFileSync } from 'node:fs';

export function normalize(rows) {
  const seen = new Map();
  const records = [];
  const quality = { raw: rows.length, duplicates: 0, conflicts: 0, invalid: 0, renamed: 0, missingLatency: 0 };
  for (const row of rows) {
    if (!row || typeof row.service !== 'string' || !row.service.trim() ||
        typeof row.region !== 'string' || !row.region.trim() ||
        typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !Number.isFinite(Date.parse(row.date)) ||
        new Date(row.date).toISOString().slice(0, 10) !== row.date ||
        !Number.isSafeInteger(row.requests) || row.requests < 0 ||
        !Number.isSafeInteger(row.errors) || row.errors < 0 || row.errors > row.requests ||
        !Number.isFinite(row.cost_usd) || row.cost_usd < 0 ||
        (row.p95_ms != null && (!Number.isFinite(row.p95_ms) || row.p95_ms < 0))) {
      quality.invalid++;
      continue;
    }
    const service = row.service.trim().toLowerCase();
    const region = row.region.trim().toLowerCase();
    const key = JSON.stringify([row.date, service, region]);
    if (seen.has(key)) {
      const previous = seen.get(key);
      if (['requests', 'errors', 'p95_ms', 'cost_usd'].every(field => previous[field] === row[field])) quality.duplicates++;
      else quality.conflicts++;
      continue;
    }
    seen.set(key, row);
    if (service !== row.service) quality.renamed++;
    if (row.p95_ms == null) quality.missingLatency++;
    records.push({ date: row.date, service, region, requests: row.requests,
      errors: row.errors, p95_ms: row.p95_ms ?? null, cost_usd: row.cost_usd });
  }
  records.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  return { records, quality };
}

export function loadData() {
  return normalize(JSON.parse(readFileSync(new URL('../service-usage.json', import.meta.url), 'utf8')));
}

export function filterRecords(records, { service, start, end } = {}) {
  return records.filter(r => (!service || r.service === service) &&
    (!start || r.date >= start) && (!end || r.date <= end));
}

export function totals(rows) {
  const result = rows.reduce((a, r) => ({
    requests: a.requests + r.requests, errors: a.errors + r.errors, cost: a.cost + r.cost_usd
  }), { requests: 0, errors: 0, cost: 0 });
  return { ...result, errorRate: result.requests ? result.errors / result.requests * 100 : null };
}

export function dashboard(records) {
  const groups = new Map();
  for (const row of records) {
    if (!groups.has(row.service)) groups.set(row.service, []);
    groups.get(row.service).push(row);
  }
  const services = [...groups].map(([service, rows]) => {
    const latestDate = rows.reduce((d, r) => r.date > d ? r.date : d, '');
    const latest = totals(rows.filter(r => r.date === latestDate));
    const boundary = new Date(Date.parse(latestDate) - 7 * 86400000).toISOString().slice(0, 10);
    const priorRows = rows.filter(r => r.date >= boundary && r.date < latestDate);
    const prior = totals(priorRows);
    const latencyRows = rows.filter(r => r.p95_ms != null);
    const lastLatency = latencyRows.filter(r => r.date === latestDate);
    return { service, ...totals(rows), latestDate, latestRate: latest.errorRate,
      priorRate: prior.errorRate, priorDays: new Set(priorRows.map(r => r.date)).size,
      latestP95: lastLatency.length === 1 ? lastLatency[0].p95_ms : null,
      regions: [...new Set(rows.map(r => r.region))] };
  }).sort((a, b) => (b.errorRate ?? -1) - (a.errorRate ?? -1));
  const dates = [...new Set(records.map(r => r.date))].sort();
  const daily = dates.map(date => ({ date, ...totals(records.filter(r => r.date === date)) }));
  return { ...totals(records), services, daily };
}
