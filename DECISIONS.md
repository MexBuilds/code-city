# Decision Log

Newest first. Each entry: what was decided, why, and what was rejected.

## 2026-12-18 · Brighter night, closer start camera, bloom

- **New start view "city":** close and high, looking down about 50 degrees at the city
  center, at 0.55 x the overview distance (kept between 22 and 110 units). On a small
  repo the city fills the screen. On a big one the center fills it and streets stay
  readable instead of shrinking to dots. V now cycles city, overview, street; the low
  street view from before is still there.
- **More moonlight:** directional 0.9 to 2.2, hemisphere 0.55 to 1.1 with a bluer sky,
  ground #08090d to #121620, and lighter platforms. Roads stay darker than platforms,
  so the street grid still reads.
- **Brighter roofs and lamps:** the roof glow in the file-type color doubled (0.3 to 0.6).
  Bulbs are 4x the lamp color, so they pass the bloom threshold. Halos are bigger
  (1.3 to 1.8) and light pools wider (2.6 to 3.2) and stronger (0.35 to 0.42; 0.55
  looked like daylight).
- **Soft bloom** with `@react-three/postprocessing`, the library roadmap step 3 already
  planned: threshold 0.75, intensity 0.6, mipmap blur. Only bulbs and the brightest
  windows glow. The composer turns off the renderer's own tone mapping, so an ACES
  ToneMapping effect runs last to keep the colors as before. `postprocessing` is a
  direct dependency because City.jsx imports `ToneMappingMode` from it.
- **Cost:** vitejs/vite went from about 55 to about 40 fps in headless Chromium, which
  renders without a real GPU. Not yet measured on a normal browser.

## 2026-12-18 · Night city look (asked for directly, not a roadmap step)

- **Lit windows come from a shader patch** (`onBeforeCompile` on the tower's
  MeshStandardMaterial), not from geometry or textures. The patch draws a grid of
  windows sized in world units (about 0.42 wide, 0.5 per floor), so tall and short
  towers get floors of the same height. About 40% of the windows are lit, picked by a
  hash of window, wall and tower. Most are warm and a few are cool white. The cost is
  the same for 100 or 3,000 towers.
- **The file-type color stays readable:** it is the facade color, and roofs glow a
  little in it, so the legend still works from above at night.
- **Street lights are faked:** a post on the block side of every road about every 4.5
  units, a bright bulb, an additive halo sprite (a `Points` object) and an additive
  light pool on the road. Rejected: real point lights, because hundreds of them would
  be far too slow. Lamps need to know which side the block is on, so street segments
  now carry `(nx, nz)`, pointing toward the block. This also helps cars pick a lane later.
- **Moonlight:** dim, cool directional light that still casts shadows, plus a dim blue
  hemisphere light. The ground, platforms and roads are near-black.
- **Fog follows the camera:** each frame `far = distance to city center + 0.6 x city size
  + 25`, and `near = 0.3 x far`. Fixed fog either hid the city in the overview or did
  nothing at street level.
- **Camera starts low** at the south edge (2.5 to 9 units high, depending on city size),
  looking into the city. Dragging looks around a point just ahead. WASD fly level with
  the ground at a fixed speed (5 to 40 units/s, depending on city size; Shift x3), and
  never below the street. Before, speed grew with the distance to the orbit target,
  which is almost zero at street level. **V** switches to the old overview, so that
  view was not lost.
- **Checked:** pmndrs/zustand (101 files) and vitejs/vite (3,061 files, 976 folders,
  about 55 fps in headless Chromium) in Playwright.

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
- **Layout output:** `streets` holds road centerlines `{x1, z1, x2, z2, y, width, nx, nz}`, for the
  cars in step 6. `centerLines` holds the dashed street middles.
- **Rendering:** one instanced mesh for all road strips and one for all dashes. Roads have
  no pointer handlers, so they never block hovering a tower.
