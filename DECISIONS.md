# Decision Log

Newest first. Each entry: what was decided, why, and what was rejected.

## 2026-12-18 · Roadmap step 2: wider buildings

- **Tower width = 1.4 + clamp((log10(size + 1) - 1) / 5, 0, 1).** This gives 10 B ~ 1.4,
  1 KB ~ 1.8, 100 KB ~ 2.2 and 1 MB or more = 2.4 units. A log scale, like height, keeps
  one huge file from dwarfing the rest.
- **Towers stay square** (width = depth). This keeps the skyline packer simple and makes
  the size readable from any camera angle.
- **Overlap test kept as `npm run check:layout`** (`scripts/check-layout.mjs`). It builds
  200 random trees (seeded, so runs repeat) and checks: towers, child platforms and roads
  on the same platform never overlap; everything stays inside its parent; sibling folders
  are at least one street apart. I checked that it fails when the layout is broken on purpose.

## 2026-12-18 · Roadmap step 1: streets between blocks

- **Street width 2 units.** Each child folder is packed with an extra margin of
  `(STREET - GAP) / 2 = 0.75` on every side, so two sibling folders are exactly 2 apart.
  Files keep the old 0.5 gap between each other.
- **A road is a ring around each child folder, 1 unit wide (half a street).** When two
  folders are neighbours, their rings meet in the middle and together form one 2-unit
  street. Rejected: computing the free space between arbitrary packed rectangles, which
  is much more code for the same picture.
- **Dashes only where two rings touch**, so the dashed line is always the center of a
  real street. A ring that runs beside files or a platform edge has no dashes. Rejected:
  dashes on every ring, which made double lines between blocks.
- **Side effect:** a folder now also sits 1.25 units from neighbouring files (not 0.5).
  The ring needs that room, and 0.25 of bare platform is left between road and tower.
- **Layout output:** `streets` holds road centerlines `{x1, z1, x2, z2, y, width}`, for the
  cars in step 6. `centerLines` holds the dashed street middles.
- **Rendering:** one instanced mesh for all road strips and one for all dashes. Roads have
  no pointer handlers, so they never block hovering a tower.
