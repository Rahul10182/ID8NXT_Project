# Service Pulse

An operations dashboard for reviewing 30 days of service usage. It highlights traffic, request failures, spend and services whose latest error rate increased against their recent baseline.

## Run locally

Requires Node.js 20 or later. No third-party packages are needed.

```sh
npm start
```

Open http://localhost:3000. Set `PORT` to use a different port. The server binds to localhost by default. Set `HOST=0.0.0.0` when running in a container or hosting environment.

## Verify

```sh
npm test
```

Tests cover normalization, conflicting records, missing values, weighted rates, filtering, API validation and page assets.

## How it works

- `service-usage.json` contains the supplied dataset.
- `src/data.js` validates and normalizes records, filters them and computes summaries.
- `src/server.js` serves the dashboard and JSON endpoints.
- `public/` contains the HTML, CSS and browser JavaScript.
- `test/` contains the automated tests.

The page defaults to the full available date range. Service and date filters update all metrics, the trend and the service table. Select a service name in the table to drill down.

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/meta` | Available services, dates and data-quality counts |
| `GET /api/usage` | Cleaned records |
| `GET /api/dashboard` | Totals, daily trend and service summaries |

Usage and dashboard endpoints accept optional `service`, `start` and `end` query parameters. Dates use YYYY-MM-DD and are inclusive.

## Data decisions

- Trim and lowercase service and region names.
- Keep the first valid row per date, normalized service and region. Count identical repeats as duplicates and differing repeats as conflicts. The October 19 conflicting `Payments-API` row is excluded. Its intended service is unknown.
- Skip invalid records, including the negative-cost search row on October 9. This also removes that row's traffic and errors from totals.
- Keep missing p95 values as unavailable. Do not average percentiles into an overall p95.
- Do not impute missing service-days. Totals reflect retained records only.
- Calculate error rate as total errors divided by total requests. A zero denominator is unavailable.
- Attention items compare each service's latest available day with the request-weighted rate over the preceding seven calendar days within the selected range. At least three prior days are required. The comparison is a signal for investigation, not a confirmed incident.

## Next improvement

Add a data-quality reconciliation view so operators can resolve conflicting service labels and recover valid fields from rejected rows.
