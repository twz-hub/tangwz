# Site reliability

## Diagnostics

Production builds send uncaught errors, Vue error-boundary failures, API failures,
and CSP violation categories to `POST /api/telemetry`. The Worker emits a
`site-diagnostic` structured log. Find this event in Cloudflare Workers Logs or
use `wrangler tail --config worker/wrangler.jsonc --format json`.

Payloads contain only a build ID, a route template, an allowlisted error category,
and optionally a deployed JavaScript basename/line number. Error messages, full
stacks, query strings, article slugs, form data, credentials, visitor IDs and IPs
are never added to application diagnostic payloads. Cloudflare may retain its own
platform request metadata. Private `/admin` and `/todos` pages do not report.
Opening the Nest journal also suppresses reporting; `/api/nest/journal` request
failures are excluded. Never add journal text, photos or credentials to diagnostics.
Do Not Track and Global Privacy Control disable reporting.

Browser reporting is capped at 5 events/minute and 20 per document with duplicate
suppression. The Worker applies a 10 requests/minute rate-limit binding, rejects
foreign origins, bounds the actual streamed body to 2048 bytes, and reconstructs
each event from its field allowlist. Nothing is written to D1.

`web-vitals` samples 10% of document navigations for LCP/INP/CLS without cookies.
Field percentiles require real traffic over time; laboratory measurements are
not evidence of a field percentile. Targets at the 75th percentile are LCP <=
2500 ms, INP <= 200 ms and CLS <= 0.1. `npm run perf:baseline` writes a laboratory
baseline to `output/performance-baseline.json`; `PERF_BASE` selects the origin.

`npm run check` also checks gzip budgets using the Vite dependency manifest:
90 KB initial JS, 16 KB initial CSS, 60 KB Nest JS, 200 KB Three.js. Nest must
remain outside the initial static import graph. Budget changes require a measured
reason; do not simply increase them when a check fails.

## Backups

`npm run db:backup` exports production D1 read-only to `../backups/tangwz/`.
Each export is restored to an in-memory SQLite database, checked for integrity,
required tables and foreign keys, and recorded with table counts and SHA-256.
An archive becomes current only after checksum and restore verification. Archives
older than 400 days are removed only after a new backup passes verification.

On Windows, run `powershell -File tools/register-backup.ps1` to register the
`Tangwz Monthly D1 Backup` per-user task. It checks daily at 13:00 and on logon,
exports once per Shanghai calendar month, and performs a restore drill on every
export (more frequent than quarterly). It runs hidden, catches up after missed
runs when the user next logs in, and uses the user's existing Wrangler login.
The machine must be on and the user logged in. An expired Wrangler login requires
`wrangler login`; failures remain in `last-run-error.log` and Task Scheduler.

The backup directory ACL permits only the current Windows identity. SQL contains
private data: do not publish it, upload it as a CI artifact, or place it in Git.
The current local schedule protects against accidental data loss, not physical
loss of this Windows drive. A second off-machine encrypted copy needs a storage
destination chosen by the owner.

Verify an existing archive with:

```powershell
node scripts/db-backup.mjs --verify 'D:\博客\backups\tangwz\d1-<timestamp>.sql'
```

No script restores into production. For a production recovery, first export the
current database, determine the intended recovery point, and restore into a
temporary D1 database for inspection. Production replacement is a separate action.

## Credentials

`npm run audit:credentials -- --verify` scans historical instruction/config files
for literal admin/couple credentials and tests candidates against the read-only
management listing endpoint. Reports omit values and are ignored under `.tmp/`.
This is a targeted check, not a general-purpose secret scanner.

The 2026-11-13 audit found active historical credentials. All three admin/couple
tokens were rotated, local development values synchronized, and old values
checked for HTTP 401. Current values remain in `.dev.vars` and Cloudflare Secrets;
temporary plaintext handoff files were removed after verifying replacements.
Existing saved logins must enter their new credential.
Device heartbeat tokens were not changed. Git history was not rewritten; historic
credential strings remain but no longer authenticate. Review other secret types
before any future public mirror.

## Release checks

1. `npm ci`, then `npm run check`.
2. `npm run db:init`, then `npm run test:browser` for desktop/mobile axe scans,
   layout overflow, metadata, error states and interactive nonblank Nest canvas.
3. Start Vite at `http://127.0.0.1:5173`, then run `npm run test:visual` locally
   with ego lite available. Capture uses ego; a separate Node/sharp process
   compares pixels and prepares bounded JPEG review copies. The command does not
   start Vite or update baselines. Use `npm run test:visual:update` only for an
   intentional, reviewed visual change.
4. Build Pages Functions and run Pages locally, then `npm run test:pages`.
   Local Pages may use `--binding LOCAL_API_ORIGIN=http://127.0.0.1:8787` to
   exercise a local API; this override is only honored on 127.0.0.1.
5. Obtain release authorization before production changes. The Nest journal
   requires `0006_nest_journal.sql`: inspect the remote schema, complete a verified
   backup, apply the migration, then deploy the API before the frontend. See
   [NEST_JOURNAL.md](NEST_JOURNAL.md) for commands and the current release state.
6. Run `PAGES_BASE=https://www.tangwz.cn npm run test:pages` (PowerShell: set
   `$env:PAGES_BASE` first), then browser smoke and visual inspection.

The workflow in `.github/workflows/check.yml` runs tests on Windows with the
project-pinned Playwright Chromium, without production credentials, and retains
QA evidence for 14 days. Ego visual regression runs locally and is not in CI
because the runner has no ego lite. The current
repository has no remote; CI is configured but will not execute remotely until
the repository is connected.

Pages Functions generate per-route crawler metadata and HTTP 404s. An unavailable
article API produces HTTP 503 with Retry-After, not a permanent missing-page
response. Admin/private/error HTML has no-store and noindex. CSP enforces
base-uri/object-src/frame-ancestors; the broader source allowlist is Report-Only.
Keep valid SPA deep links working when editing these rules.

The apex-domain Redirect Rule still requires Cloudflare configuration and
production verification; it was not changed in this local-only pass.
