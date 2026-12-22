# Tripmap migration into Next.js + Cloudflare backend

**Date:** 2026-12-21
**Source of truth (not to be re-derived):** the vanilla prototype in `tripable-raw/web/index.html` (~1159 lines), its two JSON geometry files, and `tripable-raw/docs/BACKEND.md`.

---

## 1. Intent and why

Port the working Tripmap app — a Vietnamese province/district check-in map ("bản đồ Việt Nam để check-in đủ các tỉnh thành bằng ảnh") — from a claude.ai Artifacts runtime into **this** Next.js 16 repo, and swap its storage from `window.claude.*` to real Cloudflare APIs. The result must run standalone: deploy on Vercel + Cloudflare, persist user photos/check-ins, no reliance on the claude.ai environment.

The business value is persistence + deployment. Today the app silently runs in **guest/demo mode** (fake data) whenever `window.claude` is absent — it works but stores nothing real. This migration makes it a deployable product with its own backend.

## 2. Goals / non-goals / anti-goals

- **Goals:** full-height map UI (63-province and 34-province modes, optional district level), client-side photo upload pipeline (compress JPEG ≤1600px, read GPS from EXIF *only to judge match* — never store coordinates), star rating + note per check-in, progress/badges/timeline/list/search/filter UI, PNG map export. Auth via email magic link or Google OAuth; file ownership on photos; privacy/terms consent flow gated before first upload.
- **Non-goals:** admin/review/moderation of uploads (intentionally absent — owner-only view). No "fixing" the district geometry data ambiguity notes in `tripable-raw/README.md` (those are out of scope and marked unverified on purpose).
- **Anti-goals:** a visual change to what the UI looks like, any behavior that breaks GPS privacy law (storing lat/lon), or dropping either map mode. Do not rewrite SVG geometry or the `data()` aggregation rules unless forced — port them verbatim.

## 3. Constraints

- The vanilla prototype is **one tightly-coupled ~1200-line IIFE** with per-paint memoized `viewCache` (raw/geo/lv/v). This is a careful rewrite, not copy/paste.
- **No coordinates are ever stored.** Client reads EXIF only to classify GPS as `'in' | 'out' | 'none' | 'skip'`; the label — and the verdict — is what persists. Backend must re-check this (BACKEND.md lists it).
- Record shape is stable; UI should not change if we keep it. Effective-record key scheme: old 63-province slug (`da-nang`), special islands `hoang-sa`/`truong-sa`, district keys `d-<id>`, new-merge keys `n-<id>` for 34-mode.
- Two data files, two coordinate modes; the app fetches both geometry files at boot and lazily on level switch (63 mode loads a separate 687-unit district file).

## 4. Approaches considered / chosen

1. **Vanilla JS re-hosted under `app/web/page.tsx`** — minimal, keeps index.html as-is behind an `<iframe>` or direct fetch, just add API routes for the backend swap. *Dropped:* fragile iframe + duplicate JS/CSS concerns; harder to reuse React idioms and easy to get stale copies of the JSON across two DOMs.
2. **Full migration (CHOOSE THIS).** Port `app/page.tsx` into React components under the App Router, use `next/font/google` Geist for consistency with this repo's layout baseline, keep Tailwind v4 + `@theme inline` tokens (`--color-background`, `--color-foreground`, `--font-sans`) and dark-mode via `prefers-color-scheme`. Preserve map geometry (SVG) as-is; preserve the vanilla JS map-interaction code where it stays clean rather than forcing every handler into React, then use React for UI chrome. Swap storage in a **first pass** using REST endpoints (`GET/PUT/PATCH/DELETE /api/checkins`, `/api/me`, `POST /api/photos`) against D1/R2 so the runtime works out of the box on Vercel, and wire Cloudflare Workers later.
3. **Full migration but only UI port; keep claude.ai storage.** Clean React frontend but no real persistence outside claude.ai — a demo dressed up as production. *Dropped:* it cannot deploy for real; you'd pay the port cost with zero backend win.

## 5. Decided parts (the "how" we agreed on)

- **Monorepo layout:** `web/` becomes an App-Router app under this repo root (`app/page.tsx`, `app/layout.tsx`, `app/globals.css`) — same three-file full-height centered baseline already established here. Keep the tripable-raw JSON geometry as shared data in `public/`.
- **Backend path (first pass):** Next.js API routes backed by a **mock/demo in-memory DB** (`/api/checkins`, `/api/me`, `/api/photos`) with no D1/R2 — so the app runs standalone on Vercel exactly like tripable-raw's guest mode. This replaces `window.claude.use('db'|'user'|'assets'|'downloads')` in `connect()`. Keep record shape identical to avoid UI churn. The real Cloudflare Workers + D1/R2 backend is explicitly the next phase, not this port; do not add better-sqlite3/r2 bindings or env config now.
- **Build size (incremental phases):** Phase 1 = map UI + province/district geometry + basic check-in, running in the browser before Phase 2. Each phase must be runnable and visible in the browser to avoid a big-bang rewrite that is hard to review.

## 6. Left for the builder (to settle during planning)

- Whether React should be used throughout or only for chrome while map logic stays vanilla JS.
- Auth specifics: Google OAuth vs email magic link first; session cookie HttpOnly handling on Vercel.
- Ownership/authenticated-image URL scheme details beyond BACKEND.md's guidance.
- Filling and legal-reviewing the privacy/terms placeholders (`{{op}}`, `{{mail}}`, `{{days}}`) — currently drafts, not to ship as-is.

---

*Approach approved: 2 (full migration with backend swap). Awaiting builder planning.*
