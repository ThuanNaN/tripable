# District selection keeps a light province boundary

## Intent / why

When a district is clicked on the map in district mode, the user wants to still see
the boundary of the province containing it — as light context around the selected
district — instead of only the district itself being highlighted.

## Goals

- In district mode, when the selected unit is a district, draw an additional light
  province outline (`.pout`) for its parent province on top of the district paths.
- If `provFocus` is already set, keep the existing emphasized `.pout foc` outline;
  draw the selected district's province outline additionally only when it differs
  from `provFocus` (no duplicate path).
- Works for pointer and keyboard (Enter/Space) selection, since both go through the
  same `SELECT` dispatch; disappears when the selection is cleared.

## Non-goals

- Selecting a district does **not** set `provFocus`, dim other provinces, or zoom/pan.
- Province mode and islands are unchanged.
- No reducer, CSS, or data changes — pure rendering in `MapView`.

## Approaches considered

1. **Outline only (chosen).** Derive the selected district's province slug from
   `selectedUnit.p` and render one extra `.pout` path. No state or behavior change.
2. Set `provFocus` on district selection. Rejected: side effects — dimming other
   provinces' districts, zooming to the province, showing the province chip, and
   restricting Tab order — all beyond "keep the boundary".
3. Draw all province outlines in district mode. Rejected: clutters the overview;
   the request is for the selected district's province only.

## Design

In `app/components/MapView.tsx`, next to the existing `provFocus` outline block and
the `selectedUnit` overlay, render:

```tsx
{isDistrict && state.dist && selectedDistProv && selectedDistProv !== state.provFocus
  && state.dist.provs[selectedDistProv] && (
  <path d={state.dist.provs[selectedDistProv].path} className="pout" aria-hidden="true" />
)}
```

where `selectedDistProv` is `selectedUnit.p` when `isDistrict`, `state.dist` exists,
and `'p' in selectedUnit` (i.e. the selected unit is a `DistUnit`), else `null`.

Class stays the light `.pout` (1.1px, opacity 0.6) — the heavier `.pout foc`
(2.2px, opacity 1) remains reserved for an explicit province focus. Both outline
paths are `pointer-events: none`, so render order only affects stroke layering.

## Verification

No component tests exist (vitest covers `app/lib` only). Verify with
`npm run lint` and `npm run build`, plus manual check: switch to Huyện mode,
click a district — its province boundary appears lightly; click a district in
another province while a province chip is active — both outlines show; deselect —
outline disappears.
