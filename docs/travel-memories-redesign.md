# Travel, Yearbook, and visitor pages — surface audit and boundaries

Status: local engineering validation completed on 2026-12-18 (+08:00); delivery verification is recorded in the external STATUS. This is not a production release. This note describes the visitor-surface audit of `/`, `/trips`, `/memories`, `/love`, `/todos`, `/guestbook`, `/about`, and the 404 route.

## Visitor surface decisions

| Route | Keep on the visitor surface | Keep out of a public-facing page |
| --- | --- | --- |
| `/` | Existing simple two-person card portal and the shared Couple entry. HubView remains byte-identical to the source reference `73d7501`. | The dashboard, command bar, and customization tools remain inside the authenticated, deliberately expanded `/admin` section introduced by the previous block; none are restored publicly. |
| `/trips` | Couples' own password-gated travel records, sharing text/cards, offline pack, locally chosen filters, and travel controls. | No site-owner-only dashboard is shown while locked. The page shell stays at a reasonable readable width; only the unlock card is compact. |
| `/memories` | Explicitly selected and previewed private memories can be printed or exported by the person who unlocked them. | No host-only export is added. This is a personal archive capability, not a site-operator action. |
| `/love` | Publicly published moments, wish/date browsing, album filters, timeline controls, photo viewing, and the hidden existing heart management route. | Remove the prominent JSON/CSV archive export from the public CoupleView; expose its existing bounded export only under the authenticated `/admin` disclosure. |
| `/todos` | Authenticated user's personal/shared-task filters, copying a weekly digest, and selected offline export. | No separate host-only action is moved merely because it can copy or export user-owned data. |
| `/guestbook` | Posting, search, thread/reaction controls, visitor-local pin/featured preferences, unread-reply tracking, and local filters. The loading text is visible outside the skeleton and the wall no longer depends on reveal animation to appear. | Remove the moderation tab/workbench from the public page. The management dashboard is available from `/admin` after login and an explicit nested disclosure. |
| `/about` | Contact copy, printable public resume, skill filters/search, and copying the filtered Markdown matrix. | These are visitor self-service actions on public profile data, not moderation or host control. |
| 404 | Back/home/random navigation, site search suggestions, and the in-memory star game. | No host tool is present. |

## Management access and authorization

The outer `/admin` section remains login-gated and collapsed until deliberately opened. Within it, the visitor tools loader and data panel mount only after a second explicit disclosure. Collapsing the panel, changing credentials, logging out, or unmounting aborts pending reads and invalidates late responses. Public data reads are scoped to the selected tool. The Couple archive reads one 20-item public page on opening and only reads older pages after a manual action; it never calls the all-history helper automatically, has a 2,000-record export ceiling (the final request shrinks to the remaining room instead of fetching and discarding valid rows), and projects photo count only rather than retaining/rendering image addresses or payloads.

The admin identity probe distinguishes the administrative token from either partner's couple password. Couple passwords can still use the public Couple archive/export under the authenticated management area, but do not expose Guestbook review or server-side deletion. Guestbook deletion controls are rendered only for a recognized administrative token, each delete requires explicit browser confirmation, and the Worker remains the final authorization check. Moderation statuses and the hide-pending preference remain browser-local presentation hints. The public wall still respects this browser's existing visibility preferences without exposing editing controls; its copy describes a browser-local display range, not server-wide moderation. These preferences do not change server records or any other visitor's view. No message or test data was deleted during this work; deletion regressions use injected in-memory API stubs only.

Cancelable reads live in the dedicated non-Nest `adminVisitorToolsApi.ts` helper and reuse `fetchJson`, the current API base, and the existing public endpoints without sending the admin credential. The shared `src/lib/api.ts` stays unchanged. The current public moments response may carry inline image data over the network; the tool strips it before storing component state, does not render or fetch image resources, and does not claim a metadata-only network response.

## Loading and layout behavior

`/trips` keeps `.travel-container` at `min(1080px, 100%)` even when locked; only the unlock card is limited to `min(560px, 100%)`, while the heading and shortcut retain the full shell width. Header and detail controls wrap instead of forcing a narrow page shell. The linked-city banner spans both workspace grid columns: without that span, the banner consumes the first track, pushes the index into the second track, and can leave the detail on the next row's narrow index track.

On the first Guestbook read, a concise `role="status"` notice is visible while the decorative skeleton is `aria-hidden`. The public wall has an accessible name and no `v-reveal` gate that can leave the loading region visually concealed. Refreshing existing data keeps current entries visible; a retry clears the previous error before requesting again.

## Verification boundaries

Source and Node regression checks can establish the gating, projection and state-machine contracts but are not a browser, assistive-technology, device, download UX, or production verification. The work does not deploy, migrate, alter production data, or change Cloudflare configuration. Do not claim live deletion or publication behavior from local tests.

The final corrected source passed 113/113 focused regressions and a fresh serial `npm run check` (2026-12-18 03:14:54–03:22:12 +08:00, exit 0): 3,177 total tests, 3,170 pass, zero failures or cancellations, seven existing build-gated skips, and zero todos. The skipped tests were not rerun as build-gated checks and are not counted as passes. Worker/Functions and Vue type checks, the production build, and asset integrity (223 references across 125 scanned files, zero missing/orphan assets) passed. All existing performance limits stayed unchanged and passed: initial gzip JS/CSS 54,267/3,826 B; Guestbook 83,513/8,142 B; Yearbook 88,884/10,205 B; Admin 65,927/6,121 B. These are local gzip measurements, not online transfer or device-performance results.

The runner used CPU0, test concurrency 1, 768 MiB ordinary Node heaps and a separate 1,536 MiB `vue-tsc` heap. Bash sampled processes every five seconds and started immediately at the first sample with no validators and more than 700 MiB available; there was no release notification or 60-second stability window. All 776 tracked/non-ignored source snapshot entries stayed identical through validation; only completion documentation was updated afterward. Evidence, including previous failed/interrupted attempts that do not count as success, is retained under `output/visitor-surface-audit-20261218/`, with the successful run in `recovery-final/`.

Scope includes the carried-over `AdminView.vue`, `AdminHubTools.vue`, and moderation-component integration needed to move host tools behind the requested hidden management area; it is not an Admin-unchanged claim. Nest/Home/Blog/global styles/App/Worker/dependencies and the shared API module remain unchanged. Process deviation: after two read-only audit agents, a third read-only workflow was mistakenly launched and stopped without adopting its results, exceeding the two-agent cap. No further agents were launched.
