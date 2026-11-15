# Nest Agent 1 Verification

Date: 2026-11-13 (Asia/Shanghai). Local changes only; no deployment.

## Image review guard

Run from `D:\博客\zcode`:

```powershell
npm run image:prepare -- 'path\to\screenshot.png'
```

The command prints the prepared JPEG path, byte count and dimensions. Only pass
that returned image to a model or image-viewing tool. This protects the repository
workflow; it does not change the upstream gateway or intercept arbitrary images
attached outside this workflow.

`scripts/prepare-image-for-model.mjs` caps output at 750,000 bytes and a longest
edge of 1600 pixels, validates JPEG decoding and written size, handles EXIF
orientation, and rejects output aliases that refer to the source. Originals are
preserved. Default output is under `.tmp/image-review/`, with a path hash to keep
equally named inputs from different directories distinct.

`nest-shot.mjs` reports `reviewImage` alongside the original screenshot size.
`nest-visual.mjs` prints a review-copy path for every captured view. Visual
regression comparisons and baseline updates still use the original PNG files.

| Check | Result |
| --- | --- |
| Original image from the gateway error | 1,254,064-byte PNG to 55,472-byte JPEG |
| Image tests | 4 passed: oversized input, output validation, source aliases, EXIF orientation |
| Single-shot CLI | 260,042-byte PNG and 25,228-byte JPEG; no console errors |
| Single-shot cleanup | Nest target closed; remaining targets were browser-owned blank/sync pages |
| Browser screenshots | Desktop courtyard/room, mobile portrait/landscape; review copies 17,860-48,423 bytes |
| Image-tool handoff | Desktop and mobile review copies opened successfully after size checks |

## Existing cat pre-bake

No additional model-loading implementation was needed. `NestView.vue` already
awaits `preloadCatBake`, and `buildCat` consumes the cached coat with a generated
fallback. Three checked-in bake assets decode and match the current model.

Browser observations: desktop high (272,088 decoded bytes) and mobile medium
(181,632 decoded bytes) returned HTTP 200 and were present in the bake cache.
Canvas pixel samples were nonblank in desktop, portrait and landscape views;
no page errors or horizontal overflow were observed.

Local Node cat-construction timing, median of three samples per path:

| Quality | Generated | Pre-baked |
| --- | --- | --- |
| Low | 520.37 ms | 69.41 ms |
| Medium | 1319.71 ms | 112.42 ms |
| High | 2702.92 ms | 159.68 ms |

These timings exclude network transfer and browser rendering. They verify the
benefit of the existing implementation, not a new speedup from this change.
Raw observations are in `.tmp/nest-agent1-bake-benchmark.json` and
`.tmp/nest-agent1-browser-results.json`.

## Verification and Remaining Item

- `npm run check` passed 126 tests, API/Pages type checks, frontend type checking,
  production build, resource-integrity checks and gzip budgets during this pass.
- `npm run test:visual` captured all six views and produced size-limited review
  copies. Five views passed; `room-walk` reported 4.00% differing pixels against
  its 3.5% tolerance. This run was not fully green.
- PNG baselines and tolerances were not changed. Concurrent scene work means
  this is a point-in-time observation; final scene acceptance belongs to the
  visual-work task. The `room-walk` difference remains on `TODO.md`.

## Final Local Rerun

Date: 2026-11-15 (Asia/Shanghai). No deployment or Cloudflare rule changes.

- `npm run check`: 129 tests passed; Worker and Pages type checks, frontend
  build, resource checks and gzip budgets passed.
- `npm run test:browser`: 28/28 desktop and mobile checks passed, including
  Nest movement and the birdbath control's accessible name and tooltip.
- `npm run test:visual`: all six current captures matched their baselines;
  differences were 0.00%-2.33%, below the 3.5% tolerance. The largest was
  `room-walk` at 2.33%.
- The earlier five-of-six observation above is superseded by this rerun.
