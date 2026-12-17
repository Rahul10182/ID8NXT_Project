import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { loadData, filterRecords, dashboard } from './data.js';

const { records, quality } = loadData();
const services = [...new Set(records.map(r => r.service))].sort();
const dates = [...new Set(records.map(r => r.date))].sort();
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]
]);
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export async function handleRequest(req, res) {
  try {
    if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/meta') return json(res, 200, { services, start: dates[0], end: dates.at(-1), quality });
    if (url.pathname === '/api/dashboard' || url.pathname === '/api/usage') {
      const service = url.searchParams.get('service') || '';
      const start = url.searchParams.get('start') || '';
      const end = url.searchParams.get('end') || '';
      if ((service && !services.includes(service)) || (start && !validDate(start)) ||
          (end && !validDate(end)) || (start && end && start > end))
        return json(res, 400, { error: 'Invalid service or date range' });
      const filtered = filterRecords(records, { service, start, end });
      return json(res, 200, url.pathname === '/api/usage' ? filtered : dashboard(filtered));
    }
    const file = files.get(url.pathname);
    if (!file) return json(res, 404, { error: 'Not found' });
    const body = await readFile(new URL('../public/' + file[0], import.meta.url));
    res.writeHead(200, { 'Content-Type': file[1] });
    res.end(body);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: 'Internal server error' });
    else res.end();
  }
}

export const server = http.createServer(handleRequest);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Dashboard running at http://localhost:' + server.address().port));
}
