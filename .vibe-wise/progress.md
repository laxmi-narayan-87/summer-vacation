# Learning Progress & Decision Ledger

## Current Status
- **Active Task**: `v1.1` Lush Konkan Village Redesign — *Garmi Ki Chhutti* (South/Konkan Indian village, 90s summer)
- **Active Checkpoint**: `v1.1` **COMPLETE** — 5/5 tests pass, TypeScript compiles, Vite build succeeded (650 kB), preview server running at `http://127.0.0.1:4173/`

## Decisions Made
- 2026-11-27 - **TypeScript + Vite + Three.js**: Lean native WebGL pipeline (`ACESFilmicToneMapping`, `EffectComposer` bloom + horizon heat-haze pass) without React overhead.
- 2026-11-27 - **Procedural PBR**: Seeded fBm/Worley/Sobel `PBRFactory` generating paired `map`/`normalMap`/`roughnessMap`/`aoMap` textures across async frames, plus `PMREMGenerator` IBL sky bake.
- 2026-11-27 - **`v1` Playable Trio**: Implemented **Kanche (Marbles)**, **Gilli-Danda**, and **Gulel & Aam Plucking** on top of a pluggable `PlayableActivity` FSM with pre-placed `v2+` anchors.
- 2026-11-28 - **`v1.1` Konkan Village Theme**: Replaced North Indian / drought aesthetic with lush South/Konkan coastal village:
  - **Terrain**: Emerald `lushGrass` PBR base + laterite `earth` paths + wet `mudPlaster` paddy zones; `getPaddyFieldMask` for two terraced paddy field zones
  - **Architecture**: Nana's *Tharavadu* courtyard (laterite plinth, lime-washed walls, Mangalore tiles, *toran*, *Nilavilakku*, *Tulasi Thara*), *Bargad Chowk* laterite *chabutra* + village well (*Kinar*), *Kavu* shrine with saffron *dhwaja* flag
  - **Flora**: 16 InstancedMesh coconut palms, 8 banana grove clusters, Gulmohar (crimson) + Amaltas (golden) flowering trees, 2400 emerald grass cards, paddy stalks with water plane
  - **Pond**: Renamed `Kalyani Ghat` (stepped laterite ghats, lotus blossoms, `color: 0x266c5f`)
  - **Sky**: Cerulean coastal sky, `FogExp2 #c8dfe3` coastal mist (not desert dust)
  - **Character**: Removed white cap; added sculpted dark hair (dome + forehead locks), neck, ears, eyes, brows, nose; `LatheGeometry` torso; two-segment articulated arms/legs; hawai chappals (blue sole)

## Concepts Explored
- **DataTexture UV Orientation & Foliage Lighting**: Set `DataTexture` coordinates (`v = 0` bottom with `flipY = false`), pointed grass card normals softly upward `(0, 1, 0)` with non-black alpha-edge RGB fill + subtle subsurface emissive glow to eliminate backlit dark rectangles.
- **Texel-Snapped Shadows & BVH Capsule Physics**: Snapping directional shadow ortho target to shadow-map texel increments avoids shadow swimming; `three-mesh-bvh` resolves both player capsule collision and camera line-of-sight occlusion.
- **Sub-stepped Impulse Physics**: Bumped Kanche marble collision stepping to 6 sub-steps/frame so fast striker shots never tunnel past target centers.
- **`LatheGeometry` for Organic Body Shapes**: 7-point radial profile (`torsoProfile`) lathe-revolved around Y-axis gives a naturally tapered torso without manual vertex sculpting.
- **JS Closure for `update()` Animation**: `dhwaja` flag mesh declared as `const` inside `buildVillageWorld()` and referenced inside the returned `update()` closure — works due to lexical closure without needing a class field.
- **Instanced Mesh Wind Sway**: `InstancedMesh` for coconut fronds and paddy stalks with per-instance `setMatrixAt` + elapsed-time sine offset gives cheap GPU-side wind animation across hundreds of instances.

## Pending Decisions
- [ ] Confirm pushing local `v1.1` commit to `https://github.com/laxmi-narayan-87/summer-vacation`
- [ ] Select next `v2` playable(s) to implement (Patang rooftop kite, Atlas Cycle & Tyre Roll, Chabakal Handpump & Kulfi Cart, Transistor Radio & Doordarshan Antenna props)
