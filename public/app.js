const el = id => document.getElementById(id);
const num = n => n == null ? 'N/A' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
const pct = n => n == null ? 'N/A' : n.toFixed(2) + '%';
const usd = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const dateLabel = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
async function get(url) {
  const response = await fetch(url);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}
let meta;
let requestId = 0;
const ns = 'http://www.w3.org/2000/svg';
function svgNode(tag, attrs, text) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text != null) node.textContent = text;
  return node;
}
function drawChart(daily) {
  const container = el('chart');
  container.replaceChildren();
  const points = daily.filter(d => d.errorRate != null);
  if (!points.length) { container.append(make('p', 'No traffic in this period.', 'quiet')); return; }
  const svg = svgNode('svg', { viewBox: '0 0 620 230', role: 'img', 'aria-label': 'Daily error rate trend, from ' + points[0].date + ' to ' + points.at(-1).date });
  const left = 53, right = 600, top = 12, bottom = 195;
  const start = Date.parse(el('start').value || points[0].date);
  const end = Date.parse(el('end').value || points.at(-1).date);
  const max = Math.max(...points.map(p => p.errorRate), 0.1) * 1.15;
  const x = d => end === start ? (left + right) / 2 : left + (Date.parse(d) - start) / (end - start) * (right - left);
  const y = n => bottom - n / max * (bottom - top);
  for (let i = 0; i <= 4; i++) {
    const n = max * i / 4, yy = y(n);
    svg.append(svgNode('line', { x1: left, x2: right, y1: yy, y2: yy, stroke: '#e3eaed' }));
    svg.append(svgNode('text', { x: left - 8, y: yy + 4, 'text-anchor': 'end' }, n.toFixed(2) + '%'));
  }
  const segments = [];
  for (const p of points) {
    const last = segments.at(-1);
    if (!last || Date.parse(p.date) - Date.parse(last.at(-1).date) > 86400000) segments.push([p]);
    else last.push(p);
  }
  for (const segment of segments) {
    const path = segment.map((p, i) => (i ? 'L' : 'M') + x(p.date) + ' ' + y(p.errorRate)).join(' ');
    if (segment.length > 1) {
      svg.append(svgNode('path', { d: path + ' L' + x(segment.at(-1).date) + ' ' + bottom + ' L' + x(segment[0].date) + ' ' + bottom + ' Z', fill: '#e0f1ef' }));
      svg.append(svgNode('path', { d: path, fill: 'none', stroke: '#087f83', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    }
    for (const p of segment) {
      const dot = svgNode('circle', { cx: x(p.date), cy: y(p.errorRate), r: 3, fill: '#087f83' });
      dot.append(svgNode('title', {}, p.date + ': ' + pct(p.errorRate)));
      svg.append(dot);
    }
  }
  const labels = [...new Set([0, Math.round((daily.length - 1) / 2), daily.length - 1])];
  for (const i of labels) {
    const d = daily[i].date;
    svg.append(svgNode('text', { x: x(d), y: 218, 'text-anchor': i === 0 ? 'start' : i === daily.length - 1 ? 'end' : 'middle' }, dateLabel(d)));
  }
  container.append(svg);
}
function render(data) {
  el('requests').textContent = num(data.requests);
  el('rate').textContent = pct(data.errorRate);
  el('cost').textContent = usd(data.cost);
  el('error-count').textContent = num(data.errors) + ' failed requests';
  drawChart(data.daily);
  const rows = el('rows');
  rows.replaceChildren();
  for (const s of data.services) {
    const tr = make('tr'), name = make('td');
    const button = make('button', s.service, 'service-link');
    button.type = 'button';
    button.addEventListener('click', () => { el('service').value = s.service; refresh(); });
    name.append(button);
    tr.append(name, ...[num(s.requests), pct(s.errorRate), usd(s.cost), s.latestP95 == null ? 'N/A' : num(s.latestP95) + ' ms'].map(v => make('td', v)));
    rows.append(tr);
  }
  if (!data.services.length) {
    const td = make('td', 'No matching records.'); td.colSpan = 5;
    const tr = make('tr'); tr.append(td); rows.append(tr);
  }
  el('service-count').textContent = data.services.length + ' services';
  const alerts = el('alerts');
  alerts.replaceChildren();
  const rising = data.services.filter(s => s.latestRate != null && s.priorRate != null && s.priorDays >= 3 && s.latestRate > s.priorRate)
    .sort((a, b) => (b.latestRate - b.priorRate) - (a.latestRate - a.priorRate));
  for (const s of rising.slice(0, 3)) {
    const item = make('div', null, 'alert');
    item.append(make('b', s.service), make('span', pct(s.latestRate) + ' on ' + dateLabel(s.latestDate) +
      ' · +' + (s.latestRate - s.priorRate).toFixed(2) + ' pp vs prior ' + s.priorDays + ' days'));
    alerts.append(item);
  }
  if (!rising.length) alerts.append(make('p', 'No increases detected with at least 3 prior days of data.', 'quiet'));
}
async function refresh() {
  const id = ++requestId;
  if (!el('start').value || !el('end').value || el('start').value > el('end').value) {
    el('status').textContent = 'Choose a valid date range.';
    return;
  }
  const params = new URLSearchParams({ service: el('service').value, start: el('start').value, end: el('end').value });
  el('status').textContent = 'Loading…';
  try {
    const data = await get('/api/dashboard?' + params);
    if (id !== requestId) return;
    render(data);
    el('status').textContent = '';
  } catch (error) {
    if (id === requestId) el('status').textContent = error.message;
  }
}
function reset() {
  el('service').value = '';
  el('start').value = meta.start;
  el('end').value = meta.end;
  refresh();
}
try {
  meta = await get('/api/meta');
  el('dataset-date').textContent = dateLabel(meta.start) + ' – ' + dateLabel(meta.end) + ', ' + meta.end.slice(0, 4);
  for (const s of meta.services) {
    const option = make('option', s); option.value = s; el('service').append(option);
  }
  for (const id of ['start', 'end']) { el(id).min = meta.start; el(id).max = meta.end; }
  const q = meta.quality;
  el('quality-text').textContent = q.raw + ' source rows. ' + q.duplicates + ' duplicate rows removed, ' +
    q.conflicts + ' conflicting rows excluded, ' + q.renamed + ' retained service names normalized, ' + q.invalid + ' invalid rows skipped, and ' +
    q.missingLatency + ' rows with missing latency retained. Missing days are shown as gaps when no data exists.';
  for (const id of ['service', 'start', 'end']) el(id).addEventListener('change', refresh);
  el('reset').addEventListener('click', reset);
  reset();
} catch (error) { el('status').textContent = 'Unable to load dashboard: ' + error.message; }
