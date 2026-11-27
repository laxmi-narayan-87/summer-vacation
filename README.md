# Garmi Ki Chhutti — 1990s Indian Village Summer Vacation

An interactive 3D WebGL experience inspired by [Summer Afternoon](https://summer-afternoon.vlucendo.com/), reimagined as a **1990s Indian village during May–June post-school summer vacation** with procedural PBR materials, golden-hour atmospheric shaders, BVH-indexed terrain & architecture, procedural Web Audio soundscapes, and playable street & orchard games.

## `v1` Highlights
- **4 Connected Village Zones**: *Nana's Aangan & Village Lane*, *Bargad Chowk* (Banyan Square), *Aam ka Bagicha* (Mango Orchard), and *Talab Ghat* (Village Pond).
- **Procedural PBR & Atmosphere**: Deterministic seeded fBm/Worley/Sobel `map`/`normalMap`/`roughnessMap`/`aoMap` textures, Rayleigh/Mie 4:30 PM sky + `PMREMGenerator` IBL, texel-snapped directional shadows, horizon heat-haze post-process, and GPU dust motes.
- **3 Active Playables (`v1`)**:
  1. **Kanche (Marbles)** — Drag-back aim/power/spin on the shaded *chabutra* ring with elastic glass marble physics.
  2. **Gilli-Danda** — Two-stage *guchchi* flick + mid-air *danda* timing strike measured in *danda* lengths.
  3. **Gulel & Aam/Kairi Plucking** — Slingshot trajectory aim under wind-swaying mango canopies with drop physics and hornet-nest hazards.
- **5 Hidden 90s Nostalgia Secrets (`0/5`)**: *Phantom Sweet Cigarettes*, *Chacha Chaudhary Comic*, *Wooden Lattu*, *Clay Kulfi Cup*, and *Vividh Bharati Pocket Radio*.
- **Pre-placed `v2+` Anchors**: Rooftop *Patang* terrace, *Atlas* Cycle & Tyre-stick, *Chabakal* Handpump & Kulfi Cart, and Doordarshan Antenna.

## Local Development
```bash
npm install
npm run dev
```

## Verification
```bash
npm test
npm run build
```
