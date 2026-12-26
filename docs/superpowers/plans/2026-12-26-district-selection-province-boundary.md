# District Selection Province Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In district mode, when a district is selected, draw an additional light `.pout` outline of its parent province on the map.

**Architecture:** Pure rendering change in `app/components/MapView.tsx`: derive the selected district's province slug from the existing `selectedUnit` memo and render one extra `<path className="pout">` next to the existing `provFocus` outline. No reducer, CSS, or data changes.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind v4 (styles in `app/globals.css`).

**Spec:** `docs/superpowers/specs/2026-12-26-district-selection-province-boundary-design.md`

## Global Constraints

- Outline class is the light `.pout` (1.1px, opacity 0.6) — never `.pout foc` (2.2px, opacity 1), which stays reserved for an explicit province focus.
- Selecting a district must not set `provFocus`, dim other provinces, or zoom/pan.
- Province mode and islands are unchanged.
- No changes to `app/lib/app-state.ts`, `app/globals.css`, or geometry data.

## Review Focus

- Selected district in a different province than `provFocus`: both the `.pout foc` outline and the light `.pout` outline render.
- Selected district in the same province as `provFocus`: exactly one outline renders (no duplicate path).
- Province-mode or island selection: no extra outline (selected unit has no `p`).
- Selected district whose province is missing from `state.dist.provs`: nothing renders, no crash.
- Deselecting (click again / Escape): the light outline disappears with `selectedUnit`.
- Keyboard selection (Enter/Space on a district path): outline appears, same as pointer click.

---

### Task 1: Render light province outline for the selected district

**Files:**
- Modify: `app/components/MapView.tsx` — derive `selectedDistProv` after the `selectedUnit` memo (around line 298); render the extra outline path after the `provFocus` outline block (around line 373–375).

**Interfaces:**
- Consumes: existing `selectedUnit` (`useMemo`, line 298) typed `Province | DistUnit | null`; `DistUnit.p: string` (province slug) from `app/lib/types.ts:51`; `state.dist.provs: Record<string, ProvOutline>` with `ProvOutline.path: string` (lines 67–71); `isDistrict` (`hLevel(state)`), `state.provFocus`.
- Produces: no new exported API; purely presentational.

- [ ] **Step 1: Derive `selectedDistProv`**

Add immediately after the `selectedUnit` memo:

```tsx
const selectedDistProv =
  isDistrict && state.dist && selectedUnit && 'p' in selectedUnit ? selectedUnit.p : null;
```

- [ ] **Step 2: Render the light outline**

Add immediately after the existing `provFocus` outline block:

```tsx
{isDistrict && state.dist && selectedDistProv && selectedDistProv !== state.provFocus && state.dist.provs[selectedDistProv] && (
  <path d={state.dist.provs[selectedDistProv].path} className="pout" aria-hidden="true" />
)}
```

- [ ] **Step 3: Verify types and lint**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run lint`
Expected: no errors in `app/components/MapView.tsx`.

- [ ] **Step 4: Verify production build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 5: Manual check against Review Focus**

Run `npm run dev` and confirm each Review Focus item: district selected in Huyện mode shows a light province outline; district in another province while a province chip is active shows both outlines; district in the focused province shows one outline; province-mode selection shows no extra outline; deselect removes the outline.

- [ ] **Step 6: Commit**

```bash
git add app/components/MapView.tsx
git commit -m "feat: keep light province boundary when a district is selected"
```
