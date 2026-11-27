# Learning Progress & Decision Ledger

## Current Status
- **Active Task**: `v1` 1990s Indian Village *Summer Afternoon* (`Garmi Ki Chhutti`)
- **Active Checkpoint**: Complete (`v1` implemented, tested, built, and verified in live WebGL browser)

## Decisions Made
- 2026-11-27 - **TypeScript + Vite + Three.js**: Lean native WebGL pipeline (`ACESFilmicToneMapping`, `EffectComposer` bloom + horizon heat-haze pass) without React overhead.
- 2026-11-27 - **Procedural PBR**: Seeded fBm/Worley/Sobel `PBRFactory` generating paired `map`/`normalMap`/`roughnessMap`/`aoMap` textures across async frames, plus `PMREMGenerator` IBL sky bake.
- 2026-11-27 - **`v1` Playable Trio**: Implemented **Kanche (Marbles)**, **Gilli-Danda**, and **Gulel & Aam Plucking** on top of a pluggable `PlayableActivity` FSM with pre-placed `v2+` anchors.

## Concepts Explored
- **DataTexture UV Orientation & Foliage Lighting**: Set `DataTexture` coordinates (`v = 0` bottom with `flipY = false`), pointed grass card normals softly upward `(0, 1, 0)` with non-black alpha-edge RGB fill + subtle subsurface emissive glow to eliminate backlit dark rectangles.
- **Texel-Snapped Shadows & BVH Capsule Physics**: Snapping directional shadow ortho target to shadow-map texel increments avoids shadow swimming; `three-mesh-bvh` resolves both player capsule collision and camera line-of-sight occlusion.
- **Sub-stepped Impulse Physics**: Bumped Kanche marble collision stepping to 6 sub-steps/frame so fast striker shots never tunnel past target centers.

## Pending Decisions
- [ ] Confirm pushing local `main` commit to `https://github.com/laxmi-narayan-87/summer-vacation`
- [ ] Select next `v2` playable(s) to implement (Patang, Atlas Cycle & Tyre Roll, Chabakal Handpump & Kulfi Cart, or 90s Transistor/Doordarshan Props)
