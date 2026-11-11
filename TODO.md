# Project TODO

Status checked: 2026-11-11 (Asia/Shanghai)

Shared project backlog. Agents should update this file when an item is completed or its scope changes. Production writes, migrations, and deployments require explicit authorization.

## P0: Local Verification

- [ ] Restart the Vite dev server and local Worker so the pending `vite.config.ts` host/port and `worker/wrangler.jsonc` CORS changes take effect; verify API calls from `http://127.0.0.1:5173` succeed without CORS errors.
- [ ] Re-run Ego visual QA at desktop and mobile sizes with the API connected. Inspect all routes, including the remaining screenshots from the previous pass.
- [ ] Re-check the recent blog fixes: missing/zero timestamps, category/tag empty states, and sidebar spacing. Decide whether category and tag are truly separate concepts; currently both are backed by `allTags`.
- [ ] Re-check the mobile nest camera adjustment and toolbar. Confirm the courtyard remains fully framed during orbit, the room/cat/snow panorama render correctly, and touch controls retain usable target sizes.
- [ ] Exercise key interactions and accessibility states: route navigation, blog search/filter, lightbox keyboard/touch behavior, reduced motion, and nest entry/interactions.
- [ ] Run `npm run check` after visual fixes, then review and commit the outstanding work. Current known uncommitted files at the time this list was written: `src/nest/scene.ts`, `src/views/BlogListView.vue`, `vite.config.ts`, and `worker/wrangler.jsonc`.

## P1: Production Readiness

- [ ] Read-only verify the deployed Pages and Worker versions and current D1 migration state. Do not infer production state from local Git history.
- [ ] Confirm whether `worker/migrations/0004_post_author_index.sql` has run in production. If missing, back up D1 and get explicit approval before applying it.
- [ ] Publish the verified frontend and/or Worker changes only after authorization; run post-deploy checks for the homepage, profile pages, blog, nest, and key public APIs.
- [ ] Update `DEPLOYMENT_REVIEW.md` and `README.md` with verified deployment IDs, migration state, and any remaining production work.
- [ ] Configure and verify the Cloudflare redirect from `https://tangwz.cn/*` to `https://www.tangwz.cn/*`, preserving paths and query strings. Confirm apex DNS and HTTPS first.

## P2: Reliability and Follow-up

- [ ] Establish a recurring D1 backup and perform a restore drill against a local or temporary database.
- [ ] Add privacy-conscious production error monitoring for Worker 5xx responses, key API failures, and frontend uncaught errors; do not log tokens or private content.
- [ ] Review token handling, upload validation, public write rate limits, keyboard navigation, and `prefers-reduced-motion` behavior.
- [ ] Measure production loading on desktop and mobile before deciding whether to re-encode the wallpaper videos; compare transfer size and visual quality.
- [ ] Record the commit, Pages deployment, Worker version, migration state, and rollback steps for each release.

## Notes

- Production migration, data writes, deployment, and Cloudflare DNS/rules changes are not authorized by this backlog alone.
- The current repository has no configured Git remote, so changes in this checkout are not automatically visible in isolated worktrees or remote agents until committed or otherwise shared.
