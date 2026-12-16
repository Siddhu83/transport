---
name: ux-laws
description: >-
  Applies Hick's Law, Fitts's Law, Miller's Law, Jakob's Law, and Gestalt
  Principles when designing, reviewing, or refactoring UI/UX across the
  Student PWA, Driver Mobile App, and Admin Control Tower.
---

# Transport Platform UX Laws

Use this skill whenever planning, building, or unslopping screens, cards, maps,
modals, sheets, or navigation in `frontend/` and `DRIVER_APP/`.

## Persona Contexts

Adapt rule strictness to the user's physical environment:

- **Driver App (`DRIVER_APP/`)**: Glance-only kiosk UX inside a moving vehicle. Zero
  cognitive friction, oversized touch targets, no web chrome.
- **Student PWA (`frontend/` mobile)**: One-handed commuter UX while walking or waiting
  at a stop. Thumb-zone primary controls, map-first orientation.
- **Admin Console (`frontend/` desktop)**: High-density dispatch & FIDS UX. Fast
  scanning, zero duplicated summaries, single-scroll workspace panes.

## 1. Hick's Law — Minimize Decision Time

> Decision time increases logarithmically with the number and complexity of choices.

- **One primary action per state**: Limit each card, modal footer, or mobile sheet
  state to a single dominant CTA. Demote secondary actions to outline/ghost styles.
- **Progressive disclosure**: Keep collapsed views focused on immediate answers
  (e.g., Student hero ETA + next stop); reveal full stop manifests, telemetry details,
  or advanced route settings only on expand or tab switch.
- **Highlight the default**: Pre-select the most common safe state in dropdowns and
  action groups; avoid ambiguous multi-button rows with equal visual weight.
- **No duplicate controls**: Never render the same metric list twice (e.g., a 5-card
  status KPI header directly above an identical 5-group list — merge counts into
  compact filter badges).

## 2. Fitts's Law — Optimize Reach & Target Size

> Movement time scales with target distance and inversely with target width.

- **Touch-target minimums**:
  - Standard mobile taps (Student PWA, standard Driver buttons): **`>= 44x44px`**
    (prefer `48px` height on primary pills/buttons).
  - High-stakes moving-vehicle actions (Driver Emergency SOS / shift toggle):
    **`>= 72x72px`** or full-width thumb bars with intentional confirmation/hold where
    mis-taps are costly.
- **Thumb-zone placement**: Anchor primary mobile interactions (bottom status sheet,
  recenter button, driver primary action) in the bottom third of the viewport. Keep
  the top zone passive/glanceable (live status header, search/bus selector).
- **Safe spacing & destructive separation**: Maintain at least **`8px`** spacing
  between adjacent tap targets. Physically separate destructive actions (`Delete`,
  `Cancel Trip`, `SOS`) from frequent confirmation actions.

## 3. Miller's Law — Chunk Information (4 +/- 1 Slots)

> Working memory comfortably holds ~4-5 active chunks at once.

- **Chunk screens into 3-5 visual groups**:
  - Student Sheet: (1) Hero ETA + live status pill, (2) 2-column telemetry strip,
    (3) Driver strip, (4) Expandable 3-stop rolling window (`prev / current / next`).
  - Driver Console: Group telemetry, route progress, and emergency controls into
    distinct `ConsoleCard` regions rather than flat stat dumps.
- **Chunk forms & tables**: Break modal forms into labeled 2-4 field groups
  (`Bus Identity`, `Crew & Contact`, `Corridor Assignment`) and keep table rows
  focused on decision-critical columns with `tabular-nums`.
- **Progressive stop windows**: Avoid overwhelming commuters with 20+ stops upfront;
  default to the active 3-stop sliding window (`LinearRouteManifest`) with full
  list opt-in.

## 4. Jakob's Law — Match Familiar Transit Mental Models

> Users spend most of their time in other apps and expect yours to behave similarly.

- **Student PWA = Uber / Rapido / Google Maps**: Full-bleed WebGL map canvas,
  draggable/expandable bottom ride status sheet, bottom-right recenter control, and
  direction-aware colored bus arrow markers. No confusing static "you" dots if they
  visually compete with moving buses.
- **Driver App = Uber / Rapido Driver**: Request GPS/location permission immediately
  when needed, show clear shift/telemetry heartbeat status, and omit desktop/browser
  artifacts (no fullscreen toggle icons in the native APK).
- **Admin Console = FIDS + Dispatch Tower**: Slim persistent left navigation rail,
  split map/list workspaces, search aligned cleanly with the list container, and
  high-contrast status badges (`#10b981` Active, `#f59e0b` Detour/Delayed,
  `#ef4444` SOS, `#38bdf8` Relief).

## 5. Gestalt Principles — Engineer Clear Visual Grouping

- **Proximity**: Use tight spacing (`4-8px`) between a label and its value, and wide
  spacing (`16-24px`) between unrelated cards or control groups.
- **Similarity**: Enforce identical colors, radii, and typography for elements of
  the same role across dark and light map/UI themes. Keep status badges distinct
  from clickable buttons.
- **Common Region**: Group related controls inside clean, soft-edged card surfaces
  with generous internal padding. Avoid harsh sharp border boxes or redundant
  underlines beneath card header titles when a subtle divider or surface shift
  already defines the boundary.
- **Continuity**: Render sequential stops along an unbroken vertical/linear track line
  so trip progression reads effortlessly at a glance.
- **Closure**: Let whitespace and subtle dividers frame clean shapes (including
  spaced dot-matrix QR codes) instead of wrapping every sub-item in extra borders.
- **Figure-Ground**: Keep dark obsidian `#0b0f17` (or light surface) subordinate so
  active telemetry, primary CTAs, and modals pop cleanly. Clamp all popups/modals
  strictly inside viewport bounds (`max-w`, `max-h`, safe margins) with backdrop scrims.

## Project Design Invariants

- **Typography**: Always use **`Poppins`** (`--font-sans` and `--font-mono`) with
  `tabular-nums` for ETAs, speeds, and coordinates. Never introduce monospace fonts.
- **Maps**: Use smooth WebGL layers and LERP motion; never place overlapping DOM pins
  for high-frequency fleet markers.

## UI Audit Checklist (Run Before & After Edits)

1. **Hick check**: Does any screen show >1 competing primary CTA or duplicate status
   counts?
2. **Fitts check**: Are mobile touch targets `>= 44px` (`>= 72px` for Driver SOS) and
   within bottom thumb reach?
3. **Miller check**: Are cards, strips, and form sections grouped into `<= 4-5` clear
   chunks instead of long flat lists?
4. **Jakob check**: Does navigation match familiar map/ride/dispatch patterns without
   browser-only leftover controls on mobile?
5. **Gestalt & Bounds check**: Do proximity, common regions, and figure-ground
   contrast hold in both dark and light themes, and do all modals/popups stay strictly
   within screen bounds across mobile and desktop viewports?
