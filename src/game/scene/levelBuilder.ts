// Procedural Three.js Level Builder consuming GeneratedLevel from levelGenerator.ts.
// Dynamically constructs biome-tinted ground, roads, walls/bastions, burning Outer Gate,
// Recharge Pubs/Homes, Enemy Legion Camps, Braziers/Lights, and Destructible Siege Prop meshes.

import * as THREE from 'three';
import type { DestructiblePropState, GeneratedLevel } from '../core/types';
import { createHeraldicBannerTexture } from './spriteSheet';
import { ProceduralTextureSet } from './textures';

export interface BuiltLevelEnv {
  group: THREE.Group;
  gateLeafL: THREE.Mesh;
  gateLeafR: THREE.Mesh;
  gateMat: THREE.MeshStandardMaterial;
  gateInferno: THREE.Mesh;
  flames: THREE.Mesh[];
  flameLights: THREE.PointLight[];
  pubAuras: THREE.Mesh[];
  propMeshes: Map<string, THREE.Object3D>;
  smokePoints: THREE.Points;
  emberPoints: THREE.Points;
  dispose: () => void;
}

function addSpikeFence(
  parent: THREE.Group,
  x: number,
  z: number,
  len: number,
  rotY: number,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), ironMat);
  rail.position.y = 0.72;
  const rail2 = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.12), ironMat);
  rail2.position.y = 1.48;
  g.add(rail, rail2);

  const count = Math.max(3, Math.floor(len / 0.78));
  const postGeo = new THREE.CylinderGeometry(0.03, 0.06, 2.15, 6);
  for (let i = 0; i < count; i++) {
    const px = -len / 2 + (i / (count - 1)) * len;
    const sp = new THREE.Mesh(postGeo, ironMat);
    sp.position.set(px, 1.07, 0);
    g.add(sp);
  }
  parent.add(g);
}

function createDestructiblePropMesh(
  prop: DestructiblePropState,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
  tentMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(prop.x, 0, prop.z);
  g.rotation.y = prop.rotY;

  if (prop.kind === 'barrel') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.15, 9), woodMat);
    body.position.y = 0.58;
    const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 5, 10), ironMat);
    hoop1.rotation.x = Math.PI / 2;
    hoop1.position.y = 0.28;
    const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 5, 10), ironMat);
    hoop2.rotation.x = Math.PI / 2;
    hoop2.position.y = 0.88;
    g.add(body, hoop1, hoop2);
  } else if (prop.kind === 'crate') {
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 1.15), woodMat);
    c1.position.set(0, 0.52, 0);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 1.2), ironMat);
    band.position.y = 0.52;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.75), woodMat);
    c2.position.set(-0.12, 1.35, 0.1);
    c2.rotation.y = 0.4;
    g.add(c1, band, c2);
  } else if (prop.kind === 'barricade') {
    for (const side of [-1.15, 1.15]) {
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 0.24), woodMat);
      l1.position.set(side, 0.95, 0.55);
      l1.rotation.x = -0.38;
      const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 0.24), woodMat);
      l2.position.set(side, 0.95, -0.55);
      l2.rotation.x = 0.38;
      g.add(l1, l2);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.45), woodMat);
    beam.position.y = 1.15;
    const sp1 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.3, 5), ironMat);
    sp1.rotation.x = Math.PI * 0.38;
    sp1.position.set(-0.8, 1.4, 0.75);
    const sp2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.3, 5), ironMat);
    sp2.rotation.x = Math.PI * 0.38;
    sp2.position.set(0.8, 1.4, 0.75);
    g.add(beam, sp1, sp2);
  } else {
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.8, 4), tentMat);
    tent.position.y = 1.9;
    tent.rotation.y = Math.PI * 0.25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 6), woodMat);
    pole.position.y = 2.2;
    g.add(tent, pole);
  }
  return g;
}

function addScaffolding(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material,
  tiers = 3,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const h = tiers * 2.6;
  const postGeo = new THREE.BoxGeometry(0.26, h, 0.26);
  for (const px of [-1.8, 1.8]) {
    for (const pz of [-1.3, 1.3]) {
      const p = new THREE.Mesh(postGeo, woodMat);
      p.position.set(px, h / 2, pz);
      g.add(p);
    }
  }
  const deckGeo = new THREE.BoxGeometry(4.1, 0.16, 2.9);
  for (let t = 1; t <= tiers; t++) {
    const deck = new THREE.Mesh(deckGeo, woodMat);
    deck.position.y = t * 2.45;
    g.add(deck);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.14), woodMat);
    brace.position.set(0, t * 2.45 - 1.2, 1.3);
    brace.rotation.z = t % 2 === 0 ? 0.56 : -0.56;
    g.add(brace);
  }
  parent.add(g);
}

function addRechargePub(
  parent: THREE.Group,
  x: number,
  z: number,
  radius: number,
  kind: 'pub' | 'home' | 'lodge',
  tex: ProceduralTextureSet,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
  pubAuras: THREE.Mesh[],
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const house = new THREE.Group();
  house.position.set(0, 0, -5.8);

  const w = kind === 'pub' ? 9.2 : 7.6;
  const h = kind === 'pub' ? 5.2 : 4.4;
  const d = 5.6;

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.pubWallMap,
    emissive: 0x5c2f0a,
    emissiveIntensity: 0.48,
    roughness: 0.85,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  const roofMat = new THREE.MeshStandardMaterial({
    map: tex.roofShingleMap,
    roughness: 0.82,
    metalness: 0.08,
  });
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.32, d * 0.72), roofMat);
  roofL.position.set(0, h + 1.25, -d * 0.25);
  roofL.rotation.x = 0.65;
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.32, d * 0.72), roofMat);
  roofR.position.set(0, h + 1.25, d * 0.25);
  roofR.rotation.x = -0.65;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(w + 1.35, 0.36, 0.45), woodMat);
  ridge.position.set(0, h + 2.42, 0);
  house.add(roofL, roofR, ridge);

  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.8, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x45413d, roughness: 0.92 }),
  );
  chimney.position.set(w * 0.32, h + 1.9, -0.6);
  house.add(chimney);

  const doorGlow = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 2.4, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  doorGlow.position.set(0, 1.2, d / 2 + 0.06);
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.75, 0.28), woodMat);
  doorFrame.position.set(0, 1.35, d / 2);
  house.add(doorFrame, doorGlow);

  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 0.22), woodMat);
  signPost.position.set(2.4, 1.8, d / 2 + 1.6);
  const signArm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.14), ironMat);
  signArm.position.set(3.0, 3.25, d / 2 + 1.6);
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.85, 0.1),
    new THREE.MeshStandardMaterial({ color: 0xd99b38, emissive: 0x5c3405, emissiveIntensity: 0.45, roughness: 0.6 }),
  );
  signBoard.position.set(3.25, 2.65, d / 2 + 1.6);
  house.add(signPost, signArm, signBoard);
  g.add(house);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.55, radius, 40),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);
  pubAuras.push(ring);

  const innerFill = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 0.55, 36),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  innerFill.rotation.x = -Math.PI / 2;
  innerFill.position.y = 0.045;
  g.add(innerFill);

  parent.add(g);
}

export function buildProceduralLevelEnv(
  level: GeneratedLevel,
  tex: ProceduralTextureSet,
  isSoftwareGl: boolean,
): BuiltLevelEnv {
  const group = new THREE.Group();
  const theme = level.theme;

  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    bumpMap: tex.groundBump,
    bumpScale: 0.34,
    color: new THREE.Color(theme.groundHex),
    roughness: 0.9,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    bumpMap: tex.groundBump,
    bumpScale: 0.28,
    color: new THREE.Color(theme.roadHex),
    roughness: 0.82,
    metalness: 0.12,
  });
  for (const r of level.roads) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.width, r.length), roadMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = r.rotY;
    mesh.position.set(r.x, 0.024, r.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneWallMap,
    bumpMap: tex.stoneWallBump,
    bumpScale: 0.36,
    color: new THREE.Color(theme.wallHex),
    roughness: 0.86,
    metalness: 0.1,
  });
  const darkCapMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.capHex),
    roughness: 0.76,
    metalness: 0.2,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x452b1a,
    roughness: 0.88,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c24,
    metalness: 0.86,
    roughness: 0.36,
  });
  const tentMat = new THREE.MeshStandardMaterial({
    color: 0x471d2f,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });

  // Procedural low flank walls & tactical cover walls
  for (const w of level.walls) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w.width, w.height, w.depth), wallMat);
    box.position.set(w.x, w.height / 2, w.z);
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.22, 0.24, w.depth + 0.22), darkCapMat);
    cap.position.set(w.x, w.height + 0.12, w.z);
    group.add(cap);
  }
  addSpikeFence(group, -12.2, 1.5, 12.0, Math.PI / 2, ironMat);
  addSpikeFence(group, 12.2, 1.5, 12.0, Math.PI / 2, ironMat);

  // Main Citadel Curtain Wall with open flank passages beyond wallMaxX
  const wallSpan = level.wallMaxX - level.gateHalfOpening;
  const wallCenter = level.gateHalfOpening + wallSpan * 0.5;
  const wallHeight = 9.0;
  for (const side of [-1, 1]) {
    const wl = new THREE.Mesh(new THREE.BoxGeometry(wallSpan, wallHeight, 3.6), wallMat);
    wl.position.set(side * wallCenter, wallHeight / 2, level.gateZ);
    wl.castShadow = true;
    wl.receiveShadow = true;
    group.add(wl);
  }

  const towerGeo = new THREE.BoxGeometry(6.2, 14.5, 6.2);
  for (const tx of [-7.6, 7.6, -level.wallMaxX, level.wallMaxX]) {
    const t = new THREE.Mesh(towerGeo, wallMat);
    t.position.set(tx, 7.25, level.gateZ);
    t.castShadow = true;
    t.receiveShadow = true;
    group.add(t);
    for (let i = -2; i <= 2; i += 2) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.5, 1.15), darkCapMat);
      m.position.set(tx + i * 1.15, 15.2, level.gateZ + 2.5);
      group.add(m);
    }
  }
  for (const side of [-1, 1]) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.8, 7.5, 4), darkCapMat);
    spire.position.set(side * 16.5, 13.0, level.gateZ - 0.7);
    spire.rotation.y = Math.PI * 0.25;
    group.add(spire);
  }

  // Gate arch, portcullis teeth & inferno glow
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.2, 3.0, 4.2), wallMat);
  lintel.position.set(0, 8.2, level.gateZ);
  group.add(lintel);

  const archRing = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.78, 8, 20, Math.PI), darkCapMat);
  archRing.position.set(0, 2.55, level.gateZ + 2.05);
  group.add(archRing);

  const toothGeo = new THREE.ConeGeometry(0.18, 2.6, 4);
  for (let tx = -3.6; tx <= 3.6; tx += 0.9) {
    const tooth = new THREE.Mesh(toothGeo, ironMat);
    tooth.rotation.x = Math.PI;
    tooth.position.set(tx, 6.2 - (Math.abs(tx) > 2 ? 0.55 : 0), level.gateZ + 1.15);
    group.add(tooth);
  }

  const infernoCanvas = document.createElement('canvas');
  infernoCanvas.width = 256;
  infernoCanvas.height = 256;
  const iCtx = infernoCanvas.getContext('2d')!;
  const ig = iCtx.createRadialGradient(128, 200, 14, 128, 152, 148);
  ig.addColorStop(0, 'rgba(255, 245, 180, 1)');
  ig.addColorStop(0.28, 'rgba(255, 130, 28, 0.94)');
  ig.addColorStop(0.62, 'rgba(185, 38, 10, 0.65)');
  ig.addColorStop(1, 'rgba(18, 10, 14, 0)');
  iCtx.fillStyle = ig;
  iCtx.fillRect(0, 0, 256, 256);
  const infernoTex = new THREE.CanvasTexture(infernoCanvas);
  const gateInferno = new THREE.Mesh(
    new THREE.PlaneGeometry(10.2, 8.2),
    new THREE.MeshBasicMaterial({
      map: infernoTex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  gateInferno.position.set(0, 3.6, level.gateZ + 0.65);
  group.add(gateInferno);

  const gateMat = new THREE.MeshStandardMaterial({
    map: tex.timberGateMap,
    emissive: 0x9a3412,
    emissiveIntensity: 0.42,
    roughness: 0.78,
    metalness: 0.16,
  });
  const leafGeo = new THREE.BoxGeometry(3.85, 6.2, 0.72);
  const gateLeafL = new THREE.Mesh(leafGeo, gateMat);
  gateLeafL.position.set(-2.95, 3.1, level.gateZ);
  gateLeafL.rotation.y = 0.22;
  const gateLeafR = new THREE.Mesh(leafGeo, gateMat);
  gateLeafR.position.set(2.95, 3.1, level.gateZ);
  gateLeafR.rotation.y = -0.22;
  group.add(gateLeafL, gateLeafR);

  // Heraldic banners
  const bannerTex = createHeraldicBannerTexture();
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  for (const [bx, by, bz, sc] of [
    [-7.6, 7.6, level.gateZ + 3.22, 1.05],
    [7.6, 7.6, level.gateZ + 3.22, 1.05],
    [-16.5, 5.8, level.gateZ + 1.92, 0.85],
    [16.5, 5.8, level.gateZ + 1.92, 0.85],
    [-level.wallMaxX, 7.6, level.gateZ + 3.22, 0.95],
    [level.wallMaxX, 7.6, level.gateZ + 3.22, 0.95],
  ] as Array<[number, number, number, number]>) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * sc, 5.2 * sc), bannerMat);
    b.position.set(bx, by, bz);
    group.add(b);
  }

  addScaffolding(group, -14.8, 3.0, 0.12, woodMat, 3);
  addScaffolding(group, 15.2, 2.2, -0.18, woodMat, 2);

  // Recharge Pubs / Homes
  const pubAuras: THREE.Mesh[] = [];
  for (const pub of level.pubs) {
    addRechargePub(group, pub.x, pub.z, pub.radius, pub.kind, tex, woodMat, ironMat, pubAuras);
  }

  // Starting Base Sanctum Bastion — FULL RECHARGE sanctuary!
  {
    const sb = level.startingBase;
    const baseGroup = new THREE.Group();
    baseGroup.position.set(sb.x, 0, sb.z);

    // Paved sanctuary plinth
    const floorDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(sb.radius, sb.radius + 0.6, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0x3b352c, roughness: 0.85, metalness: 0.12 }),
    );
    floorDisc.position.y = 0.08;
    floorDisc.receiveShadow = true;
    baseGroup.add(floorDisc);

    // Outer pulsing golden healing ring
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(sb.radius - 0.85, sb.radius + 0.15, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.22;
    baseGroup.add(baseRing);
    pubAuras.push(baseRing);

    // Radiant golden wellspring fountain at center
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 0.85, 12), wallMat);
    basin.position.y = 0.55;
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 1.9, 0.16, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 }),
    );
    water.position.y = 0.94;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 2.8, 8), darkCapMat);
    spire.position.y = 1.9;
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshBasicMaterial({ color: 0xfde047 }),
    );
    beacon.position.y = 3.7;
    baseGroup.add(basin, water, spire, beacon);

    // Twin bastion guard pillars & banners flanking the northern entrance
    for (const sx of [-6.8, 6.8]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.4, 2.2), wallMat);
      pillar.position.set(sx, 2.7, -5.2);
      pillar.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 2.6), darkCapMat);
      cap.position.set(sx, 5.65, -5.2);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 3.6), bannerMat);
      banner.position.set(sx, 3.6, -4.02);
      baseGroup.add(pillar, cap, banner);
    }

    group.add(baseGroup);
  }

  // Legion camp war banners & spike fences (limit decorative clutter for 30+10 groups to stay fast!)
  for (let ci = 0; ci < level.camps.length; ci++) {
    const camp = level.camps[ci];
    if (camp.id === 'enemy_group_01') continue;
    const g = new THREE.Group();
    g.position.set(camp.x, 0, camp.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, camp.groupKind === 'monster_group' ? 9.2 : 6.8, 6), woodMat);
    pole.position.set(0, camp.groupKind === 'monster_group' ? 4.6 : 3.4, -2.2);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, camp.groupKind === 'monster_group' ? 4.6 : 3.8),
      camp.groupKind === 'monster_group' ? tentMat : bannerMat,
    );
    flag.position.set(1.2, camp.groupKind === 'monster_group' ? 6.0 : 4.5, -2.2);
    g.add(pole, flag);
    if (ci < 12) {
      addSpikeFence(g, -6.2, 4.2, 5.2, 0.4, ironMat);
    }
    group.add(g);
  }

  // Keep silhouette behind boss camp
  const keep = new THREE.Mesh(new THREE.BoxGeometry(24, 22, 12), wallMat);
  keep.position.set(0, 11, -76);
  group.add(keep);
  for (const sx of [-9, 0, 9]) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(sx === 0 ? 4.8 : 3.4, sx === 0 ? 15 : 11, 4), darkCapMat);
    sp.position.set(sx, sx === 0 ? 29.5 : 27.5, -76);
    sp.rotation.y = Math.PI * 0.25;
    group.add(sp);
  }

  // Destructible Siege Props tracked by ID!
  const propMeshes = new Map<string, THREE.Object3D>();
  for (const prop of level.props) {
    const pm = createDestructiblePropMesh(prop, woodMat, ironMat, tentMat);
    pm.visible = !prop.destroyed;
    group.add(pm);
    propMeshes.set(prop.id, pm);
  }

  // Outer perimeter cliffs
  const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.capHex).multiplyScalar(0.85), roughness: 0.95 });
  for (const [rx, rz, rs] of [
    [-92, -60, 14], [-96, -15, 16], [-94, 30, 13], [-86, 68, 12],
    [92, -60, 15], [96, -15, 16], [94, 30, 14], [86, 68, 12],
    [-45, -96, 16], [0, -100, 18], [45, -96, 16],
    [-50, 78, 12], [50, 78, 12],
  ]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
    rock.position.set(rx, rs * 0.35, rz);
    rock.scale.set(1.3, 0.85, 1.2);
    group.add(rock);
  }

  // Procedural braziers & fire pits with radiant layered flame textures
  const flameColor = new THREE.Color(theme.fireHex);
  const flameCardCanvas = document.createElement('canvas');
  flameCardCanvas.width = 128;
  flameCardCanvas.height = 128;
  const fcCtx = flameCardCanvas.getContext('2d')!;
  const fg = fcCtx.createRadialGradient(64, 92, 6, 64, 68, 62);
  fg.addColorStop(0, 'rgba(255, 250, 200, 1)');
  fg.addColorStop(0.28, 'rgba(255, 196, 56, 0.95)');
  fg.addColorStop(0.58, 'rgba(255, 92, 18, 0.62)');
  fg.addColorStop(1, 'rgba(255, 40, 0, 0)');
  fcCtx.fillStyle = fg;
  fcCtx.beginPath();
  fcCtx.moveTo(64, 4);
  fcCtx.quadraticCurveTo(106, 56, 98, 98);
  fcCtx.quadraticCurveTo(64, 126, 30, 98);
  fcCtx.quadraticCurveTo(22, 56, 64, 4);
  fcCtx.fill();
  const flameCardTex = new THREE.CanvasTexture(flameCardCanvas);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    map: flameCardTex,
    color: flameColor,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    map: flameCardTex,
    color: 0xfff0a0,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coalBedMat = new THREE.MeshBasicMaterial({
    color: 0xff5a12,
    transparent: true,
    opacity: 0.85,
  });
  const emberGlowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    color: flameColor,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const flames: THREE.Mesh[] = [];
  const flameLights: THREE.PointLight[] = [];
  const flameCardGeo = new THREE.PlaneGeometry(1.15, 1.65);
  const flameCoreGeo = new THREE.PlaneGeometry(0.75, 1.2);
  const coalDiscGeo = new THREE.CircleGeometry(0.72, 10);
  coalDiscGeo.rotateX(-Math.PI / 2);
  const charredLogGeo = new THREE.CylinderGeometry(0.11, 0.12, 1.45, 6);
  charredLogGeo.rotateZ(Math.PI / 2);
  const pitRingGeo = new THREE.TorusGeometry(0.85, 0.16, 6, 12);
  pitRingGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < level.braziers.length; i++) {
    const b = level.braziers[i];
    if (!b.isPit) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 1.15), wallMat);
      ped.position.set(b.x, 0.68, b.z);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.38, 0.45, 8), ironMat);
      bowl.position.set(b.x, 1.56, b.z);
      const coals = new THREE.Mesh(coalDiscGeo, coalBedMat);
      coals.scale.setScalar(0.85);
      coals.position.set(b.x, 1.8, b.z);
      group.add(ped, bowl, coals);
    } else {
      const ring = new THREE.Mesh(pitRingGeo, darkCapMat);
      ring.position.set(b.x, 0.14, b.z);
      const coals = new THREE.Mesh(coalDiscGeo, coalBedMat);
      coals.position.set(b.x, 0.12, b.z);
      const logA = new THREE.Mesh(charredLogGeo, woodMat);
      logA.position.set(b.x, 0.22, b.z);
      logA.rotation.y = 0.48;
      const logB = new THREE.Mesh(charredLogGeo, woodMat);
      logB.position.set(b.x, 0.28, b.z);
      logB.rotation.y = -0.62;
      group.add(ring, coals, logA, logB);
    }
    const sc = b.isPit ? 1.45 : 0.96;
    const baseH = b.isPit ? 0.18 : 1.72;
    const flame = new THREE.Mesh(flameCardGeo, flameOuterMat);
    flame.scale.set(sc, sc, sc);
    flame.userData.baseScale = sc;
    flame.position.set(b.x, baseH + 0.72 * sc, b.z);
    flame.rotation.y = -0.35;
    const flameCross = new THREE.Mesh(flameCardGeo, flameOuterMat);
    flameCross.scale.set(sc * 0.92, sc * 0.92, sc);
    flameCross.position.set(b.x, baseH + 0.66 * sc, b.z);
    flameCross.rotation.y = 1.22;
    const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    core.scale.set(sc, sc, sc);
    core.position.set(b.x, baseH + 0.56 * sc, b.z);
    core.rotation.y = 0.3;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(b.isPit ? 9.5 : 6.2, b.isPit ? 9.5 : 6.2), emberGlowMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(b.x, 0.04, b.z);
    group.add(flame, flameCross, core, pool);
    flames.push(flame);

    if (!isSoftwareGl && b.hasLight && flameLights.length < 6) {
      const pl = new THREE.PointLight(flameColor, b.isPit ? 32 : 24, b.isPit ? 24 : 20, 1.55);
      pl.position.set(b.x, baseH + 0.8, b.z);
      group.add(pl);
      flameLights.push(pl);
    }
  }
  if (!isSoftwareGl) {
    const gateLight = new THREE.PointLight(flameColor, 54, 34, 1.4);
    gateLight.position.set(0, 4.2, level.gateZ + 1.3);
    group.add(gateLight);
    flameLights.push(gateLight);
  }

  // Smoke & embers
  const smokeCount = isSoftwareGl ? 36 : 84;
  const smokePos = new Float32Array(smokeCount * 3);
  for (let i = 0; i < smokeCount; i++) {
    smokePos[i * 3] = ((i * 29) % 120) - 60;
    smokePos[i * 3 + 1] = 1.4 + ((i * 1.9) % 12.0);
    smokePos[i * 3 + 2] = ((i * 23) % 100) - 58;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const stCtx = smokeCanvas.getContext('2d')!;
  const sg = stCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  sg.addColorStop(0, 'rgba(65, 58, 56, 0.34)');
  sg.addColorStop(0.55, 'rgba(35, 32, 36, 0.14)');
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  stCtx.fillStyle = sg;
  stCtx.fillRect(0, 0, 64, 64);
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);
  const smokePoints = new THREE.Points(
    smokeGeo,
    new THREE.PointsMaterial({
      map: smokeTex,
      size: 7.5,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      color: 0xb9aea8,
    }),
  );
  group.add(smokePoints);

  const emberCount = isSoftwareGl ? 75 : 220;
  const emberPos = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = ((i * 31.7) % 130) - 65;
    emberPos[i * 3 + 1] = (i * 0.85) % 13;
    emberPos[i * 3 + 2] = ((i * 19.3) % 110) - 60;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberPoints = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: flameColor,
      size: 0.3,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(emberPoints);

  return {
    group,
    gateLeafL,
    gateLeafR,
    gateMat,
    gateInferno,
    flames,
    flameLights,
    pubAuras,
    propMeshes,
    smokePoints,
    emberPoints,
    dispose: () => {
      bannerTex.dispose();
      infernoTex.dispose();
      smokeTex.dispose();
      smokeGeo.dispose();
      emberGeo.dispose();
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat?.dispose();
        }
      });
    },
  };
}
