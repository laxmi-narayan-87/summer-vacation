# Project Architecture Map

## Overview
**Garmi Ki Chhutti (Summer Vacation '90s)** — An interactive 3D WebGL recreation of *Summer Afternoon* reimagined as a 1990s Indian village during May–June post-school summer vacation, featuring procedural PBR materials, golden-hour atmospheric shaders, BVH-backed world traversal, `5` hidden 90s nostalgia secrets, and modular playable activities (`v1`: Kanche, Gilli-Danda, Gulel & Aam Plucking; `v2+` anchors pre-placed).

## Key Components & Responsibilities
- `src/engine/`: Renderer (`ACESFilmicToneMapping`, `EffectComposer` bloom + heat-haze pass), fixed-step loop, unified keyboard/pointer/touch input manager
- `src/procedural/`: Deterministic seeded fBm/Worley/Sobel `PBRFactory`, Rayleigh/Mie 4:30 PM sky shader + `PMREMGenerator` IBL, atmospheric dust motes
- `src/world/` & `src/physics/`: Multi-zone village heightfield (`Terrain.ts`), 90s rural architecture & `v2` anchors (`VillageArchitecture.ts`), `three-mesh-bvh` swept capsule collision (`BVHCollider.ts`)
- `src/entities/`: Articulated village explorer (`PlayerCharacter.ts`) + steering NPCs/birds/butterflies (`AmbientLife.ts`)
- `src/playables/`: Pluggable `PlayableActivity` state machine + `KanchePlayable`, `GilliDandaPlayable`, `GulelMangoPlayable`
- `src/audio/` & `src/ui/` & `src/state/`: Procedural Web Audio synthesizer, `localStorage` progression store, *Summer Afternoon*-inspired tilted card HUD

## Confirmed Architectural Decisions
- Pure TypeScript + Vite + Three.js (`three-mesh-bvh`) without React overhead for tight render-loop and shader control.
- Progressive async `512×512` procedural PBR map generation across animation frames to eliminate startup main-thread freezes.
- `InstancedMesh` + `alphaTest` cutout foliage cards and texel-snapped directional shadows for stable 60 FPS WebGL performance.
- Extensible `PlayableActivity` registry with world anchors pre-placed for `v2+` activities (Patang, Atlas Cycle/Tyre, Handpump/Kulfi, 90s Props).
