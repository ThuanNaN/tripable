# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Stack

Next.js 16 (CLI `next` `16.5.3`) with the App Router, React 19 (`19.3.1`), Tailwind CSS v4 (turbopack), TypeScript. This is an unusually new Next.js — its CLI emits upgrade reminders (see `AGENTS.md`); follow those but respect any user instruction declining an upgrade.

## Commands

- `npm run dev` — development server (http://localhost:3000); HMR.
- `npm run build` / `npm start` — production build and serve.
- `npm run lint` — ESLint (`eslint-config-next` core-web-vitals + typescript).
- No test runner is configured; add one if needed.

## Non-obvious conventions

- `AGENTS.md` is injected by `next dev`/`next build` and is **regenerated on every dev run**. Edits you make to it are discarded unless committed; commit it together with your work to keep the tree clean. Don't treat it as a hand-written doc.
- `experimental.agentFeedback` is on in `next.config.ts`. `next dev` may write an agent-feedback block into `AGENTS.md`; if removed it restores it. When present, run the feedback reporting pass before finishing (see `AGENTS.md`).
- TypeScript `@/*` path alias maps to the repo root (`./*`), not a separate `src/`.
- Tailwind is v4: styles live in `app/globals.css` using the `@theme inline` token layer (e.g. `--color-background`, `--color-foreground`, `--font-sans`). Colors like `bg-zinc-*` are utility classes; token vars are for app-level CSS. Dark mode follows `prefers-color-scheme`.
- The whole-page layout spans three files with a specific visual baseline: `app/layout.tsx` sets `<html className="h-full ...">`, `app/globals.css` gives `body { min-h-full flex flex-col }`, and `app/page.tsx` centers content via a nested `flex-col flex-1 items-center justify-center`. New top-level pages inherit this centered layout, so components added under the page must be built with that full-height centering in mind (or it will visually shift). The effective font is Geist (`--font-sans`) from the layout's injected variables; note globals.css keeps an `Arial/Helvetica` fallback on `<body>` while tokens use Geist.
- There are no shared components, utils, or routes yet — add files under `app/` as you build features. The page renders inside `layout.tsx`, which loads the Geist font via `next/font/google`.
- `public/` holds SVG assets (next.svg, vercel.svg, etc.); static files are served from there.

## This repo is scaffolding for the Tripmap migration

This starter currently renders only the default Next.js home page — it exists to host a planned port of the "Tripmap" Vietnamese province/district check-in map app. Before building anything user-facing, read `docs/superpowers/specs/2026-12-21-tripmap-migration-design.md`, which is the authoritative plan:

- **Source of truth for the thing being ported:** `tripable-raw/` — a vanilla (~1200-line IIFE) prototype plus its JSON geometry files and `tripable-raw/docs/BACKEND.md`. Treat it as read-only reference data; port map geometry (`data()`, aggregation rules, SVG, per-paint `viewCache`) verbatim rather than re-implementing. Its own `tripable-raw/README.md` marks district-geometry ambiguities as intentionally unverified — do not "fix" them.
- **Target:** this App-Router app (`app/page.tsx`, `app/layout.tsx`, `app/globals.css`) with the same three-file full-height centered baseline, Tailwind v4 + `@theme inline` tokens, and Geist font. Cloudflare backend swap is a later phase; first pass uses mock/demo Next.js API routes (in-memory DB) matching BACKEND.md.
- **Phase 1 scope:** map UI + province/district geometry + basic check-in in guest/demo mode only — no auth, upload compression, badges, or export yet (those are Phase 2). The storage/auth layer (`connect()` → `window.claude.use(...)`) is the one function whose replacement defines everything else; replace it with mock API routes first.
- If work deviates from that spec, note it rather than silently diverging.

## Tooling gotchas

- **Next 16 has breaking changes** vs training data — read the guide at `node_modules/next/dist/docs/` (from this repo's dir) before writing code; heed deprecation notices. Next.js upgrade reminders emitted during `next dev`/`build` are part of an experimental workflow: follow them unless the user declines an upgrade.
- `.claude/settings.json` holds project-local settings (see there for hooks/permissions); no test runner is configured yet — add one if needed.
