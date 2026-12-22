# Tripmap React Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the vanilla-JS single-file Tripmap prototype (`tripable-raw/web/index.html`) into an idiomatic React 19 + TypeScript App Router app, preserving behavior and all client-side features while replacing the `window.claude` storage/auth layer with a local in-memory/localStorage store.

**Architecture:** Pure domain logic (province→district aggregation, EXIF/GPS reading, badges, PNG export) lives in testable TS modules under `app/lib/`. A browser store (`app/lib/store.ts`) mirrors the old `window.claude.use('db'|'user'|'assets'|'downloads')` interface so app code stays close to the prototype. React components render the map declaratively from path data and hold zoom/viewBox state via refs.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS v4 (turbopack). No backend service yet — local mock store. Next 16 has breaking changes vs training data; read `node_modules/next/dist/docs` before writing code.

**Spec:** `tripable-raw/README.md`, `tripable-raw/docs/BACKEND.md`, `docs/superpowers/specs/2026-12-21-tripmap-migration-design.md`, and the source prototype `tripable-raw/web/index.html`.

## Global Constraints
- Port map geometry, aggregation rules (`data()`), SVG structure, and per-paint `viewCache` semantics verbatim from the prototype; do not "fix" the documented district ambiguities (7 merge areas).
- Check-ins are keyed by old province slug (`da-nang`), island keys (`hoang-sa`/`truong-sa`), district keys (`d-<id>`), and merged-province keys (`n-<id>`); mode 34 is derived.
- Never store lat/lon — only a `gps` label (`'in'|'out'|'none'|'skip'`). EXIF GPS is read client-side then discarded; the store must not persist coordinates.
- Photo upload path compresses to ≤1600px JPEG, strips EXIF, and serves via a private image endpoint with owner checks (local store enforces privacy).
- Check-ins only persist/modify in live mode (`mode !== 'guest' && !demo`); guest/demo modes use `demoData` read-only.
- Consent is required before first photo upload: `_consent {v: POLICY_V, at}` gate checked by `needConsent()`.
- Voice the three-file full-height centered layout baseline from CLAUDE.md (layout.tsx `<html h-full>`, globals.css `body min-h-full flex flex-col`, page centers content).

## Review Focus
- **Privacy:** no check-in record may contain lat/lon; a store test must assert the shape only carries the `gps` label. Each piece of logic that could leak coordinates is pinned by asserting record equality in `map-data` tests.
- **Mode derivation correctness:** mode 34 merge-province unlocking (own `'n-<id>'` record or any old province within it) must match `data()` exactly — covered by a test per scenario (own record, derived from oldest/newest district).
- **Guest/demo isolation:** writes (`submit`, `saveField`, `removeCheckin`, `wipeAll`) must be no-ops in guest/demo — tested via the store returning read-only collections.
- **Dist data lazy-load + keys:** district units get `d-` prefix and carry `prov`; mode 34/63 aggregation over districts must not crash when `S.dist` is undefined (lazy load pending).
- **Image pipeline:** compression to ≤1600px JPEG on a `< 30MB` input, decode errors surfaced via `humanError()` — tested with a synthetic canvas blob.

---

### Task 1: Scaffolding + constants/types/data

**Files:**
- Copy `web/vn63.json`, `vn34.json`, `vn63d.json` → `public/data/` (fetch client-side as prototype does).
- Create: `app/lib/constants.ts`, `app/lib/types.ts`.
- Test: none yet (data files validated by a later build import).

**Interfaces:**
- Consumes: the prototype's constant tables and JSON shapes.
- Produces: typed interfaces (`GeoData`, `Province`, `Island`, `DistUnit`, `CheckInRecord`, `Mode`), plus exported constants (`REG`, `EXPORT_PAL`, `ISL_INFO`, `POLICY_V`, `DEMO_IDS`, projection `LON0/LAT0/SC/KX`, `NS`, `GPS_TAG`).

- [ ] **Step 1:** Copy the three map JSONs into `public/data/` and confirm sizes match upstream.
- [ ] **Step 2:** Write `app/lib/types.ts` with interfaces mirroring each JSON field exactly (including `parts`/`partNames`, `prov`, `dname`, `_key`, `_viaDist`, `_from`).
- [ ] **Step 3:** Write `app/lib/constants.ts` porting the constant tables verbatim.
- [ ] **Step 4:** Run `npm run build` to confirm types resolve and data files are reachable from `public/`.

### Task 2: Store layer (client, localStorage-backed) replacing `window.claude`

**Files:**
- Create: `app/lib/store.ts`.
- Test: `tests/store.test.ts` (or a vitest file once configured).

**Interfaces:**
- Consumes: nothing external; exposes `use(resource)` returning `{ db, user, assets, downloads }` shaped like the prototype.
- Produces: an in-memory collection with `.doc(id)` → `{ set, update, delete, onSnapshot }`, `.collection(path)` subscription via a listener array, `assets.upload(blob)/delete(id)` backed by localStorage blobs (base64), `user.me()`, `downloads.save({filename,data})` as a Blob + `<a download>`.

- [ ] **Step 1:** Write the store's public shape and a failing test asserting `use('db').collection(path).doc(id).set()` then `.get()` round-trips through localStorage.
- [ ] **Step 2:** Implement collection/doc with set/update/delete/get plus an onSnapshot listener registry (fire listeners after each mutation; mark `metadata.fromCache=false` once a real write lands).
- [ ] **Step 3:** Implement `assets.upload/delete` storing the Blob in localStorage keyed by id and returning `{id}`.
- [ ] **Step 4:** Implement `user.me()` (demo identity) and `downloads.save()` producing a download via `<a download>`.
- [ ] **Step 5:** Run the build/tests to confirm pass.

### Task 3: Pure domain logic modules

**Files:**
- Create: `app/lib/map-data.ts`, `app/lib/exif.ts`, `app/lib/export-png.ts`.
- Test: `tests/map-data.test.ts` (aggregation), `tests/exif.test.ts` (GPS label only).

**Interfaces:**
- Consumes: typed data from Task 1 + a raw check-in map.
- Produces: `data(raw, state)` → effective records per mode/level; `writeKeyFor`, `counts`, `distByProv`, `badges`; `readExif`/`readExifFile`/`judge` (judgment needs DOM refs, so expose pure parts); PNG export returning a Blob.

- [ ] **Step 1:** Port `shortName`, `data()` (with `viewCache` semantics), `writeKeyFor`, `counts`, `distByProv`, `badges` into `map-data.ts` as pure functions of `(raw, state)`.
- [ ] **Step 2:** Write aggregation tests: mode 63 province record, district→province derivation (newest district wins), mode 34 own-record and derived-from-old-province unlocking.
- [ ] **Step 3:** Port EXIF/GPS into `exif.ts`; assert `readExif` returns only a `gps` label to the store shape (never lat/lon).
- [ ] **Step 4:** Port PNG export into `export-png.ts`; assert it yields a non-empty PNG blob for sample map data.
- [ ] **Step 5:** Run build/tests; confirm pass.

### Task 4: CSS port to Tailwind v4 globals.css

**Files:**
- Modify: `app/globals.css`.

**Interfaces:**
- Consumes: the prototype's `:root` tokens and component CSS.
- Produces: a single stylesheet using `@theme inline` token layer (background/foreground/font-sans) plus raw CSS for bespoke map path classes (`.prov`, `.isl`, `.mk`, zoom controls, legend, panels, detail/drop views).

- [ ] **Step 1:** Port all `:root` light/dark theme tokens into the Tailwind v4 token layer and keep dark-mode media block.
- [ ] **Step 2:** Port layout, panel, button, statusbar, map-wrap, legend, tooltip, toast, side-panel, tabs, progress/list/time/detail, badges, drop-view, overlay sheet CSS verbatim (map path classes stay raw).
- [ ] **Step 3:** Ensure `body { min-h-full flex flex-col }` baseline and the Be Vietnam Pro font import are present.
- [ ] **Step 4:** Run `npm run lint` to confirm no Tailwind parse errors.

### Task 5: Map component (declarative paths + zoom/viewBox)

**Files:**
- Create: `app/components/map/MapSVG.tsx`, `app/components/map/TripMap.tsx`.

**Interfaces:**
- Consumes: typed geo data, effective records from map-data, store.
- Produces: an `<svg>` rendering province/district/island paths with computed className (done/sel/dim/focus), zoom/pan via viewBox state, hover tip, region-focus dimming.

- [ ] **Step 1:** Build `MapSVG.tsx` that renders provinces as `<path d={p.path} .../>` with per-path class derived from effective data; render islands as grouped dashed-frame paths (port the convex-hull point logic).
- [ ] **Step 2:** Implement zoom/pan/viewBox state in `TripMap.tsx` (zoomAt, clampVB, flyTo, wheel + pointer drag + pinch) matching prototype math.
- [ ] **Step 3:** Add hover tooltip, region-focus chips dimming, and done/pulse markers; wire accessibility (role button, aria-label, keyboard).
- [ ] **Step 4:** Build to confirm no TS errors; run dev server briefly and load the map without throwing.

### Task 6: Control panel + detail views

**Files:**
- Create: `app/components/ControlPanel.tsx` (progress/list/time/detail tabs), `app/components/DetailView.tsx`, `app/components/DocOverlay.tsx`.

**Interfaces:**
- Consumes: counts/badges from map-data, store writes, pending image form.
- Produces: progress ring + per-region bars + badges + data zone; list with search/filter; timeline; detail with drop/pending/checked views, star rating, note edit, delete confirmation, consent gate.

- [ ] **Step 1:** Build the control panel tabs (progress/list/time) with filters and badges.
- [ ] **Step 2:** Build DetailView: `dropView` (upload), `pendingForm` (consent + GPS tag + stars + note), `checkedView` (photo, rating edit, note edit, delete/replace/download).
- [ ] **Step 3:** Port the privacy/terms docs and overlay (`DOCS`, `FILL`, `rich`).
- [ ] **Step 4:** Wire write flows (`submit`, `saveField`, `removeCheckin`, `wipeAll`) through the store; confirm guest/demo are no-ops.
- [ ] **Step 5:** Build + lint to confirm pass.

### Task 7: Page wiring, boot/connect, verify end-to-end

**Files:**
- Modify: `app/page.tsx`, `app/components/map/TripMap.tsx` (boot), `app/layout.tsx` (metadata/title).

**Interfaces:**
- Consumes: all modules above.
- Produces: the mounted Tripmap app; boot loads map, lazy-loads dist data, connects store; mode switch 63/34; level toggle.

- [ ] **Step 1:** Rewrite `app/page.tsx` to render `<TripMap />`; update layout metadata/title to "Tripmap".
- [ ] **Step 2:** Port `connect()`/`subscribe()`/`boot()` into TripMap lifecycle (guest mode fallback when no db).
- [ ] **Step 3:** Wire mode switch, level toggle, dist lazy-load with toast.
- [ ] **Step 4:** Run dev server; load page in guest mode, verify map renders and demo data shows; check no console errors.
- [ ] **Step 5:** Final `npm run build` + `npm run lint` green.
