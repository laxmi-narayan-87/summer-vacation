import * as THREE from 'three';
import { mulberry32 } from '../procedural/noise';
import type { PBRCatalog, PBRSet } from '../procedural/PBRFactory';
import type { FuturePlayableAnchor } from '../playables/types';
import { getDustRoadMask, getTerrainHeight, WATER_LEVEL } from './Terrain';

export interface SecretItem {
  id: string;
  title: string;
  hint: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
}

export interface WorldHandles {
  colliderGeometries: THREE.BufferGeometry[];
  secrets: SecretItem[];
  futureAnchors: FuturePlayableAnchor[];
  mangoTargets: {
    group: THREE.Group;
    anchorPos: THREE.Vector3;
    isRipe: boolean;
    phase: number;
    treeRoot: THREE.Vector3;
  }[];
  hornetNests: {
    group: THREE.Group;
    anchorPos: THREE.Vector3;
  }[];
  update(elapsed: number): void;
  dispose(): void;
}

function makeMat(set: PBRSet, roughness = 0.85, normalScale = 1.0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.75,
    roughness,
    metalness: 0.02
  });
}

function addColliderBox(
  colliders: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  ry = 0
): void {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry !== 0) g.rotateY(ry);
  g.translate(x, y, z);
  colliders.push(g);
}

function addColliderCylinder(
  colliders: THREE.BufferGeometry[],
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  radialSegments = 14
): void {
  const g = new THREE.CylinderGeometry(rt, rb, h, radialSegments);
  g.translate(x, y, z);
  colliders.push(g);
}

/**
 * Injects subtle GPU vertex wind sway into foliage & grass materials without duplicating shaders.
 */
function applyWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: { uTime: { value: number } },
  amplitude: number,
  heightPivot = 0
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = instanceMatrix * vec4(transformed, 1.0);
         float hFactor = max(0.0, position.y - ${heightPivot.toFixed(2)});
         float gust = sin(uTime * 1.9 + wp.x * 0.35 + wp.z * 0.25) * 0.7
                    + cos(uTime * 3.1 + wp.z * 0.6) * 0.3;
         transformed.x += gust * ${amplitude.toFixed(3)} * hFactor;
         transformed.z += gust * ${(amplitude * 0.45).toFixed(3)} * hFactor;`
      );
  };
}

export function buildVillageWorld(
  scene: THREE.Scene,
  pbr: PBRCatalog,
  foundSecrets: Set<string>
): WorldHandles {
  const colliderGeometries: THREE.BufferGeometry[] = [];
  const windUniforms = { uTime: { value: 0 } };
  const disposableMats: THREE.Material[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];

  const mudMat = makeMat(pbr.mudPlaster, 0.9, 1.0);
  const khaprailMat = makeMat(pbr.khaprail, 0.82, 1.25);
  const barkMat = makeMat(pbr.bark, 0.92, 1.3);
  const woodMat = makeMat(pbr.wood, 0.78, 0.95);
  const charpaiMat = makeMat(pbr.charpai, 0.92, 1.1);
  const stoneMat = makeMat(pbr.stone, 0.86, 1.15);
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.26, metalness: 0.88 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb45531, roughness: 0.82, metalness: 0.03 });
  const paintBlueMat = new THREE.MeshStandardMaterial({ color: 0x3f6e8a, roughness: 0.62, metalness: 0.12 });
  const paintRedMat = new THREE.MeshStandardMaterial({ color: 0xab3b2b, roughness: 0.68 });
  const ironBlackMat = new THREE.MeshStandardMaterial({ color: 0x252729, roughness: 0.48, metalness: 0.72 });
  const wetSlabMat = new THREE.MeshStandardMaterial({ color: 0x5d574f, roughness: 0.28, metalness: 0.08 });

  disposableMats.push(
    mudMat, khaprailMat, barkMat, woodMat, charpaiMat, stoneMat,
    brassMat, terracottaMat, paintBlueMat, paintRedMat, ironBlackMat, wetSlabMat
  );

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };

  // =====================================================================
  // 1. NANA'S GHAR, BARAMDA & AANGAN COURTYARD (centered around x=0, z=12)
  // =====================================================================
  const houseGroup = new THREE.Group();
  const baseY = getTerrainHeight(0, 12);

  // Veranda plinth + stairs
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.4, 0.5, 8.4)), stoneMat);
  plinth.position.set(0, baseY + 0.22, 12);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  houseGroup.add(plinth);
  addColliderBox(colliderGeometries, 11.4, 0.5, 8.4, 0, baseY + 0.22, 12);

  // Wide front steps down to courtyard
  for (let s = 0; s < 2; s++) {
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.22, 0.6)), stoneMat);
    step.position.set(0, baseY + 0.34 - s * 0.18, 7.6 - s * 0.45);
    step.castShadow = true;
    step.receiveShadow = true;
    houseGroup.add(step);
    addColliderBox(colliderGeometries, 3.2, 0.22, 0.6, 0, baseY + 0.34 - s * 0.18, 7.6 - s * 0.45);
  }

  // Main lime-washed mitti house walls
  const houseBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.4, 3.2, 5.2)), mudMat);
  houseBody.position.set(0, baseY + 2.05, 13.4);
  houseBody.castShadow = true;
  houseBody.receiveShadow = true;
  houseGroup.add(houseBody);
  addColliderBox(colliderGeometries, 9.4, 3.2, 5.2, 0, baseY + 2.05, 13.4);

  // Veranda wooden pillars
  for (const px of [-4.4, -1.6, 1.6, 4.4]) {
    const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 2.75, 10)), woodMat);
    pillar.position.set(px, baseY + 1.82, 8.35);
    pillar.castShadow = true;
    houseGroup.add(pillar);
    addColliderCylinder(colliderGeometries, 0.16, 0.16, 2.75, px, baseY + 1.82, 8.35);
  }

  // Pitched Khaprail Roof overhanging veranda
  const roofLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 0.22, 4.4)), khaprailMat);
  roofLeft.position.set(0, baseY + 4.15, 14.3);
  roofLeft.rotation.x = 0.32;
  roofLeft.castShadow = true;
  roofLeft.receiveShadow = true;
  const roofFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 0.22, 5.2)), khaprailMat);
  roofFront.position.set(0, baseY + 3.9, 10.2);
  roofFront.rotation.x = -0.28;
  roofFront.castShadow = true;
  roofFront.receiveShadow = true;
  houseGroup.add(roofLeft, roofFront);

  // Carved wooden main door + shuttered windows
  const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 2.15, 0.16)), woodMat);
  door.position.set(0, baseY + 1.54, 10.78);
  houseGroup.add(door);
  for (const wx of [-2.8, 2.8]) {
    const winFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 1.05, 0.14)), paintBlueMat);
    winFrame.position.set(wx, baseY + 2.15, 10.78);
    houseGroup.add(winFrame);
  }

  // Attached flat Chhat terrace (v2 Patang kite-flying anchor)
  const terrace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 2.8, 4.6)), mudMat);
  terrace.position.set(6.9, baseY + 1.65, 13.1);
  terrace.castShadow = true;
  terrace.receiveShadow = true;
  houseGroup.add(terrace);
  addColliderBox(colliderGeometries, 4.4, 2.8, 4.6, 6.9, baseY + 1.65, 13.1);

  const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.5, 0.45, 0.22)), mudMat);
  parapet.position.set(6.9, baseY + 3.25, 10.9);
  houseGroup.add(parapet);

  // Rooftop Yagi Doordarshan TV Antenna on bamboo pole
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.05, 3.4, 8)), woodMat);
  mast.position.set(-3.4, baseY + 5.6, 13.4);
  const yagiSpine = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 6)), brassMat);
  yagiSpine.rotation.x = Math.PI * 0.5;
  yagiSpine.position.set(-3.4, baseY + 7.1, 13.4);
  houseGroup.add(mast, yagiSpine);
  for (let i = 0; i < 4; i++) {
    const elem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.9 - i * 0.14, 6)), brassMat);
    elem.rotation.z = Math.PI * 0.5;
    elem.position.set(-3.4, baseY + 7.1, 12.85 + i * 0.36);
    houseGroup.add(elem);
  }

  // Woven Charpai in Baramda
  const charpaiGroup = new THREE.Group();
  charpaiGroup.position.set(-2.6, baseY + 0.48, 9.5);
  const cTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.08, 1.05)), charpaiMat);
  cTop.position.y = 0.42;
  cTop.castShadow = true;
  charpaiGroup.add(cTop);
  for (const lx of [-0.88, 0.88]) {
    for (const lz of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.035, 0.45, 8)), woodMat);
      leg.position.set(lx, 0.22, lz);
      leg.castShadow = true;
      charpaiGroup.add(leg);
    }
  }
  const gamchha = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.05, 0.38)), paintRedMat);
  gamchha.position.set(-0.5, 0.48, 0.1);
  gamchha.rotation.y = 0.25;
  charpaiGroup.add(gamchha);
  houseGroup.add(charpaiGroup);
  addColliderBox(colliderGeometries, 1.95, 0.8, 1.1, -2.6, baseY + 0.85, 9.5);

  // Earthen Matka water pot & Brass Lota on stand
  const matkaStand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.52, 10)), woodMat);
  matkaStand.position.set(2.8, baseY + 0.72, 9.55);
  const matkaPot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.27, 14, 12)), terracottaMat);
  matkaPot.position.set(2.8, baseY + 1.15, 9.55);
  matkaPot.castShadow = true;
  const lota = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), brassMat);
  lota.position.set(3.22, baseY + 0.62, 9.65);
  houseGroup.add(matkaStand, matkaPot, lota);

  // Swaying courtyard clothesline
  const linePole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 8)), woodMat);
  linePole.position.set(-5.6, baseY + 1.25, 6.2);
  linePole.castShadow = true;
  houseGroup.add(linePole);
  const clothColors = [0xf4ede0, 0x7da4c4, 0xe8b46d];
  const clothMeshes: THREE.Mesh[] = [];
  for (let c = 0; c < 3; c++) {
    const t = (c + 1) / 4;
    const cm = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.52, 0.72, 2, 4)),
      new THREE.MeshStandardMaterial({ color: clothColors[c], side: THREE.DoubleSide, roughness: 0.88 })
    );
    cm.position.set(
      THREE.MathUtils.lerp(-5.6, -4.4, t),
      baseY + 1.88,
      THREE.MathUtils.lerp(6.2, 8.35, t)
    );
    cm.rotation.y = 0.65;
    cm.castShadow = true;
    clothMeshes.push(cm);
    houseGroup.add(cm);
  }

  // Blue Chabakal Handpump (v2 Cool-down anchor)
  const pumpY = getTerrainHeight(-6.2, 3.4);
  const pumpSlab = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 12)), wetSlabMat);
  pumpSlab.position.set(-6.2, pumpY + 0.07, 3.4);
  pumpSlab.receiveShadow = true;
  const pumpBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 1.15, 10)), paintBlueMat);
  pumpBody.position.set(-6.2, pumpY + 0.68, 3.4);
  pumpBody.castShadow = true;
  const pumpHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.07, 0.07)), paintBlueMat);
  pumpHandle.position.set(-5.95, pumpY + 1.15, 3.4);
  pumpHandle.rotation.z = -0.25;
  houseGroup.add(pumpSlab, pumpBody, pumpHandle);
  addColliderCylinder(colliderGeometries, 0.3, 0.3, 1.3, -6.2, pumpY + 0.65, 3.4);

  // Parked Black Atlas Roadster Cycle & Tyre (v2 Cycle anchor)
  const cycY = getTerrainHeight(4.8, 7.2);
  const cycleGroup = new THREE.Group();
  cycleGroup.position.set(4.8, cycY, 7.2);
  cycleGroup.rotation.y = -0.45;
  const wheelGeo = trackGeo(new THREE.TorusGeometry(0.36, 0.035, 8, 20));
  const rw = new THREE.Mesh(wheelGeo, ironBlackMat);
  rw.position.set(-0.55, 0.38, 0);
  const fw = new THREE.Mesh(wheelGeo, ironBlackMat);
  fw.position.set(0.55, 0.38, 0);
  const frameBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.98, 6)), ironBlackMat);
  frameBar.rotation.z = Math.PI * 0.5;
  frameBar.position.set(0, 0.7, 0);
  const handleBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6)), brassMat);
  handleBar.rotation.x = Math.PI * 0.5;
  handleBar.position.set(0.46, 0.94, 0);
  cycleGroup.add(rw, fw, frameBar, handleBar);
  houseGroup.add(cycleGroup);

  scene.add(houseGroup);

  // =====================================================================
  // 2. BARGAD CHOWK (Banyan Square at x=0, z=-25)
  // =====================================================================
  const banyanBaseY = getTerrainHeight(0, -26.5);
  const chabutra = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.3, 4.5, 0.46, 24)), stoneMat);
  chabutra.position.set(0, banyanBaseY + 0.2, -26.5);
  chabutra.receiveShadow = true;
  chabutra.castShadow = true;
  scene.add(chabutra);
  addColliderCylinder(colliderGeometries, 4.42, 4.56, 0.46, 0, banyanBaseY + 0.2, -26.5, 24);

  // Massive Banyan Trunk + Spreading Limbs + Prop Roots
  const banyanGroup = new THREE.Group();
  banyanGroup.position.set(0, banyanBaseY + 0.42, -26.8);
  const mainTrunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.92, 1.45, 5.2, 14)), barkMat);
  mainTrunk.position.y = 2.5;
  mainTrunk.castShadow = true;
  banyanGroup.add(mainTrunk);
  addColliderCylinder(colliderGeometries, 1.35, 1.5, 4.5, 0, banyanBaseY + 2.5, -26.8);

  const banyanLeafAnchors: THREE.Vector3[] = [];
  const rand = mulberry32(1995);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const limb = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.45, 5.8, 10)), barkMat);
    limb.position.set(Math.cos(ang) * 2.5, 4.7, Math.sin(ang) * 2.5);
    limb.rotation.z = -Math.cos(ang) * 0.72;
    limb.rotation.x = Math.sin(ang) * 0.72;
    limb.castShadow = true;
    banyanGroup.add(limb);

    // Hanging aerial prop root
    const root = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 4.3, 7)), barkMat);
    root.position.set(Math.cos(ang) * 3.45, 2.15, Math.sin(ang) * 3.45);
    root.castShadow = true;
    banyanGroup.add(root);

    banyanLeafAnchors.push(new THREE.Vector3(Math.cos(ang) * 4.2, banyanBaseY + 6.4, -26.8 + Math.sin(ang) * 4.2));
    banyanLeafAnchors.push(new THREE.Vector3(Math.cos(ang + 0.35) * 2.4, banyanBaseY + 7.6, -26.8 + Math.sin(ang + 0.35) * 2.4));
  }
  banyanLeafAnchors.push(new THREE.Vector3(0, banyanBaseY + 8.3, -26.8));
  scene.add(banyanGroup);

  // Kulfi / Ice-Gola Pushcart (v2 anchor) at (-6.8, -19.5)
  const kulfiY = getTerrainHeight(-6.8, -19.5);
  const kulfiCart = new THREE.Group();
  kulfiCart.position.set(-6.8, kulfiY, -19.5);
  kulfiCart.rotation.y = 0.4;
  const cartBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.72, 1.0)), paintRedMat);
  cartBody.position.y = 0.72;
  cartBody.castShadow = true;
  const cartCanopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.15, 0.55, 4)), paintRedMat);
  cartCanopy.rotation.y = Math.PI * 0.25;
  cartCanopy.position.y = 2.05;
  cartCanopy.castShadow = true;
  const canopyPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6)), woodMat);
  canopyPole.position.set(0, 1.35, 0);
  kulfiCart.add(cartBody, cartCanopy, canopyPole);
  for (const wz of [-0.54, 0.54]) {
    const cw = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 14)), woodMat);
    cw.rotation.x = Math.PI * 0.5;
    cw.position.set(0, 0.32, wz);
    kulfiCart.add(cw);
  }
  scene.add(kulfiCart);
  addColliderBox(colliderGeometries, 1.8, 1.4, 1.1, -6.8, kulfiY + 0.7, -19.5, 0.4);

  // Diegetic Playable Markers: Kanche Ring (-3.2, -22.0) & Gilli-Danda Guchchi (6.6, -22.5)
  const kancheY = getTerrainHeight(-3.2, -22.0);
  const ringMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.75, 0.84, 32)),
    new THREE.MeshBasicMaterial({ color: 0xf0e1c4, side: THREE.DoubleSide })
  );
  ringMesh.rotation.x = -Math.PI * 0.5;
  ringMesh.position.set(-3.2, kancheY + 0.03, -22.0);
  scene.add(ringMesh);

  const gilliY = getTerrainHeight(6.6, -22.5);
  const guchchiMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.08, 0.06, 12)),
    new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.95 })
  );
  guchchiMesh.position.set(6.6, gilliY + 0.01, -22.5);
  scene.add(guchchiMesh);

  // =====================================================================
  // 3. AAM KA BAGICHA (Mango Orchard) & NEEM TREES
  // =====================================================================
  const mangoTreeCoords: [number, number][] = [
    [25, -15.5], [30.5, -13.5], [27.5, -7.2],
    [35, -18.5], [37.5, -9.5], [33.5, -1.5],
    [21, -2.5], [19, -19.5]
  ];
  const neemTreeCoords: [number, number][] = [
    [-6.5, -4], [6.2, -7], [-8.5, -13], [8.5, -15],
    [-21, 3], [-28, -4], [-35, -24], [14, -29], [-12, -32]
  ];

  const mangoLeafAnchors: THREE.Vector3[] = [];
  const neemLeafAnchors: THREE.Vector3[] = [];

  for (const [tx, tz] of mangoTreeCoords) {
    const ty = getTerrainHeight(tx, tz);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.52, 3.2, 10)), barkMat);
    trunk.position.set(tx, ty + 1.55, tz);
    trunk.castShadow = true;
    scene.add(trunk);
    addColliderCylinder(colliderGeometries, 0.45, 0.55, 3.0, tx, ty + 1.5, tz);

    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + rand() * 0.5;
      const br = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 2.5, 8)), barkMat);
      br.position.set(tx + Math.cos(ang) * 0.95, ty + 3.4, tz + Math.sin(ang) * 0.95);
      br.rotation.z = -Math.cos(ang) * 0.65;
      br.rotation.x = Math.sin(ang) * 0.65;
      br.castShadow = true;
      scene.add(br);
      mangoLeafAnchors.push(new THREE.Vector3(tx + Math.cos(ang) * 1.85, ty + 4.35, tz + Math.sin(ang) * 1.85));
    }
    mangoLeafAnchors.push(new THREE.Vector3(tx, ty + 4.95, tz));
  }

  for (const [nx, nz] of neemTreeCoords) {
    const ny = getTerrainHeight(nx, nz);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.38, 3.8, 9)), barkMat);
    trunk.position.set(nx, ny + 1.85, nz);
    trunk.castShadow = true;
    scene.add(trunk);
    addColliderCylinder(colliderGeometries, 0.35, 0.42, 3.6, nx, ny + 1.8, nz);
    neemLeafAnchors.push(new THREE.Vector3(nx, ny + 4.8, nz));
    neemLeafAnchors.push(new THREE.Vector3(nx + 1.2, ny + 4.2, nz - 0.8));
    neemLeafAnchors.push(new THREE.Vector3(nx - 1.1, ny + 4.3, nz + 0.9));
  }

  // Hanging Target Mangoes & Hornet Nests in the first 3 hero orchard trees
  const mangoTargets: WorldHandles['mangoTargets'] = [];
  const hornetNests: WorldHandles['hornetNests'] = [];
  const kairiMat = new THREE.MeshStandardMaterial({ color: 0x6ba836, roughness: 0.45 });
  const ripeMangoMat = new THREE.MeshStandardMaterial({ color: 0xeba126, roughness: 0.38 });
  const nestMat = new THREE.MeshStandardMaterial({ color: 0x735b43, roughness: 0.94 });
  disposableMats.push(kairiMat, ripeMangoMat, nestMat);

  const heroTrees = mangoTreeCoords.slice(0, 3);
  heroTrees.forEach(([tx, tz], tIdx) => {
    const ty = getTerrainHeight(tx, tz);
    for (let m = 0; m < 5; m++) {
      const ang = (m / 5) * Math.PI * 2 + tIdx * 0.7;
      const dist = 1.65 + (m % 2) * 0.65;
      const anchorPos = new THREE.Vector3(
        tx + Math.cos(ang) * dist,
        ty + 3.25 + (m % 3) * 0.35,
        tz + Math.sin(ang) * dist
      );
      const isRipe = (m + tIdx) % 3 === 0;
      const mg = new THREE.Group();
      const fruit = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.14, 10, 10)),
        isRipe ? ripeMangoMat : kairiMat
      );
      fruit.scale.set(0.85, 1.25, 0.85);
      fruit.castShadow = true;
      const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 5)), barkMat);
      stem.position.y = 0.22;
      mg.add(fruit, stem);
      mg.position.copy(anchorPos);
      scene.add(mg);
      mangoTargets.push({
        group: mg,
        anchorPos,
        isRipe,
        phase: m * 1.3 + tIdx,
        treeRoot: new THREE.Vector3(tx, ty, tz)
      });
    }

    if (tIdx < 2) {
      const nestPos = new THREE.Vector3(tx - 1.4, ty + 3.6, tz + 1.1);
      const ng = new THREE.Group();
      const hive = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 10, 10)), nestMat);
      hive.scale.set(0.85, 1.3, 0.85);
      hive.castShadow = true;
      ng.add(hive);
      ng.position.copy(nestPos);
      scene.add(ng);
      hornetNests.push({ group: ng, anchorPos: nestPos });
    }
  });

  // =====================================================================
  // 4. INSTANCED FOLIAGE CANOPIES & SWAYING SUMMER GRASS
  // =====================================================================
  const buildFoliageInstanced = (
    anchors: THREE.Vector3[],
    texture: THREE.DataTexture,
    cardsPerAnchor: number,
    cardSize: number,
    amplitude: number
  ): void => {
    const cardGeo = trackGeo(new THREE.PlaneGeometry(cardSize, cardSize));
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      emissive: new THREE.Color(0x1f2d10),
      emissiveIntensity: 0.28
    });
    applyWindSwayShader(mat, windUniforms, amplitude, -cardSize * 0.4);
    disposableMats.push(mat);

    const total = anchors.length * cardsPerAnchor;
    const inst = new THREE.InstancedMesh(cardGeo, mat, total);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const a of anchors) {
      for (let k = 0; k < cardsPerAnchor; k++) {
        dummy.position.set(
          a.x + (rand() - 0.5) * cardSize * 0.75,
          a.y + (rand() - 0.5) * cardSize * 0.5,
          a.z + (rand() - 0.5) * cardSize * 0.75
        );
        dummy.rotation.set(
          (rand() - 0.5) * 0.8,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.8
        );
        const s = 0.8 + rand() * 0.5;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  };

  buildFoliageInstanced(banyanLeafAnchors, pbr.foliageBanyan, 10, 3.0, 0.04);
  buildFoliageInstanced(mangoLeafAnchors, pbr.foliageMango, 7, 2.3, 0.055);
  buildFoliageInstanced(neemLeafAnchors, pbr.foliageNeem, 8, 2.5, 0.065);

  // Cross-card summer grass tufts scattered outside kuchcha roads & pond water
  const grassPlaneA = trackGeo(new THREE.PlaneGeometry(0.92, 0.76));
  grassPlaneA.translate(0, 0.36, 0);
  // Point grass card normals softly upward so sunlit blades never turn dark when backlit
  const gNorm = grassPlaneA.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < gNorm.count; i++) {
    gNorm.setXYZ(i, 0, 1, 0);
  }
  const grassMat = new THREE.MeshStandardMaterial({
    map: pbr.grassClump,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.84,
    emissive: new THREE.Color(0x232d12),
    emissiveIntensity: 0.25
  });
  applyWindSwayShader(grassMat, windUniforms, 0.14, 0.0);
  disposableMats.push(grassMat);

  const grassTransforms: THREE.Matrix4[] = [];
  const gDummy = new THREE.Object3D();
  for (let i = 0; i < 1600; i++) {
    const gx = (rand() - 0.5) * 116;
    const gz = (rand() - 0.5) * 116;
    const gy = getTerrainHeight(gx, gz);
    if (gy < WATER_LEVEL + 0.12) continue;
    if (getDustRoadMask(gx, gz) > 0.32) continue;
    if (Math.hypot(gx, gz - 12) < 7.2) continue;
    if (Math.hypot(gx, gz + 26.5) < 5.0) continue;

    const yaw = rand() * Math.PI * 2;
    const s = 0.72 + rand() * 0.65;
    for (let c = 0; c < 2; c++) {
      gDummy.position.set(gx, gy - 0.04, gz);
      gDummy.rotation.set(0, yaw + c * (Math.PI * 0.5), 0);
      gDummy.scale.setScalar(s);
      gDummy.updateMatrix();
      grassTransforms.push(gDummy.matrix.clone());
    }
  }

  const grassInst = new THREE.InstancedMesh(grassPlaneA, grassMat, grassTransforms.length);
  grassTransforms.forEach((m, i) => grassInst.setMatrixAt(i, m));
  grassInst.instanceMatrix.needsUpdate = true;
  grassInst.receiveShadow = true;
  scene.add(grassInst);

  // =====================================================================
  // 5. TALAB GHAT (Village Pond at -26, -16)
  // =====================================================================
  const waterGeo = trackGeo(new THREE.CircleGeometry(14.5, 48));
  waterGeo.rotateX(-Math.PI * 0.5);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2e6d63,
    roughness: 0.08,
    metalness: 0.06,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    normalMap: pbr.pondNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    transparent: true,
    opacity: 0.9
  });
  disposableMats.push(waterMat);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(-26, WATER_LEVEL, -16);
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);

  // Stone Ghat steps descending on east pond bank
  for (let i = 0; i < 4; i++) {
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.28, 4.6)), stoneMat);
    const sx = -14.2 - i * 0.85;
    const sy = 0.1 - i * 0.24;
    step.position.set(sx, sy, -16);
    step.castShadow = true;
    step.receiveShadow = true;
    scene.add(step);
    addColliderBox(colliderGeometries, 1.1, 0.28, 4.6, sx, sy, -16);
  }

  // =====================================================================
  // 6. 5 HIDDEN 90s NOSTALGIA SECRETS (0/5)
  // =====================================================================
  const secretSpecs = [
    {
      id: 'phantom-cig',
      title: 'Phantom Sweet Cigarettes',
      hint: '90s chalk-mint candy box tucked near Nana’s charpai!',
      x: -3.4,
      z: 10.3,
      yOffset: 0.56,
      color: 0xf4f1e6
    },
    {
      id: 'chacha-comic',
      title: 'Chacha Chaudhary Comic',
      hint: 'Dog-eared Diamond Comics issue behind the Bargad trunk!',
      x: 0.4,
      z: -30.2,
      yOffset: 0.55,
      color: 0xe34a2f
    },
    {
      id: 'wooden-lattu',
      title: 'Painted Wooden Lattu',
      hint: 'Spinning top with cotton string in the mango orchard!',
      x: 36.2,
      z: -17.5,
      yOffset: 0.25,
      color: 0xd9862b
    },
    {
      id: 'matka-kulfi',
      title: 'Clay Matka Kulfi Cup',
      hint: 'Chilled pista kulfi kulhad by the Talab Ghat steps!',
      x: -14.6,
      z: -12.4,
      yOffset: 0.25,
      color: 0xc2653b
    },
    {
      id: 'vividh-radio',
      title: 'Vividh Bharati Transistor',
      hint: 'Pocket leather-cased radio tuned under the western neem!',
      x: -24.5,
      z: 4.5,
      yOffset: 0.25,
      color: 0x3b332e
    }
  ];

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffd570,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  });
  disposableMats.push(haloMat);

  const secrets: SecretItem[] = secretSpecs.map((spec) => {
    const collected = foundSecrets.has(spec.id);
    const sy = getTerrainHeight(spec.x, spec.z) + spec.yOffset;
    const g = new THREE.Group();
    g.position.set(spec.x, sy, spec.z);
    g.visible = !collected;

    const itemMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.22, 0.22)),
      new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: 0.45,
        emissive: 0x55380e,
        emissiveIntensity: 0.35
      })
    );
    itemMesh.castShadow = true;
    const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.32, 0.4, 24)), haloMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = -0.18;
    g.add(itemMesh, ring);
    scene.add(g);

    return {
      id: spec.id,
      title: spec.title,
      hint: spec.hint,
      mesh: g,
      position: new THREE.Vector3(spec.x, sy, spec.z),
      collected
    };
  });

  // =====================================================================
  // 7. PRE-PLACED v2+ FUTURE PLAYABLE ANCHORS
  // =====================================================================
  const futureAnchors: FuturePlayableAnchor[] = [
    {
      id: 'patang',
      name: 'Patang (Kite Flying)',
      versionTag: 'v2',
      anchor: new THREE.Vector3(6.9, baseY + 0.5, 10.2),
      radius: 2.3,
      teaserToast: 'Patang (Kite Flying) from Nana’s chhat arrives in v2!'
    },
    {
      id: 'atlas-cycle',
      name: 'Atlas Cycle & Tyre Roll',
      versionTag: 'v2',
      anchor: new THREE.Vector3(4.8, cycY, 7.2),
      radius: 2.2,
      teaserToast: 'Atlas Cycle & Tyre-Stick riding arrives in v2!'
    },
    {
      id: 'chabakal-handpump',
      name: 'Chabakal Handpump & Kulfi Cart',
      versionTag: 'v2',
      anchor: new THREE.Vector3(-6.2, pumpY, 3.4),
      radius: 2.2,
      teaserToast: 'Chabakal cool-down splash & Kulfi cart arrive in v2!'
    },
    {
      id: 'transistor-90s',
      name: '90s Transistor & TV Antenna',
      versionTag: 'v2',
      anchor: new THREE.Vector3(2.8, baseY + 0.5, 9.55),
      radius: 2.0,
      teaserToast: 'Tuning Vividh Bharati & Doordarshan antenna arrives in v2!'
    }
  ];

  return {
    colliderGeometries,
    secrets,
    futureAnchors,
    mangoTargets,
    hornetNests,
    update(elapsed: number) {
      windUniforms.uTime.value = elapsed;
      pbr.pondNormal.offset.set(elapsed * 0.025, elapsed * 0.018);

      // Gentle breeze sway on courtyard laundry
      clothMeshes.forEach((cm, idx) => {
        cm.rotation.z = Math.sin(elapsed * 2.4 + idx) * 0.09;
      });

      // Gentle float & spin on uncollected secrets
      for (const s of secrets) {
        if (!s.collected) {
          s.mesh.children[0].rotation.y = elapsed * 1.4;
          s.mesh.children[0].position.y = Math.sin(elapsed * 2.5) * 0.07;
        }
      }
    },
    dispose() {
      for (const m of disposableMats) m.dispose();
      for (const g of disposableGeos) g.dispose();
    }
  };
}
