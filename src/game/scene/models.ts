// Composite dark-gothic 3D rigs & 10.5x expanded siege world environment for BreachLedger.
// Features sculpted medieval armor matching the halberdier sprite reference, 3 Tudor Recharge Pubs/Homes,
// 5 Enemy Legion Camps, market stall canopy, wooden siege rams, scaffolding, spike fencing, and burning Outer Gate.

import * as THREE from 'three';
import { TeamId } from '../core/types';
import { GATE_Z, LEGION_CAMPS, RECHARGE_PUBS } from '../core/worldMap';
import { createCommanderAuraTexture, createHeraldicBannerTexture } from './spriteSheet';
import { ProceduralTextureSet } from './textures';

/** Shared sculpted pointed heater shield ExtrudeGeometry centered around (0, 0, 0) facing +Z */
export function createHeaterShieldGeometry(width = 0.56, height = 0.92, depth = 0.08): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, hh);
  shape.lineTo(hw, hh);
  shape.lineTo(hw, hh * 0.08);
  shape.quadraticCurveTo(hw * 0.92, -hh * 0.62, 0, -hh);
  shape.quadraticCurveTo(-hw * 0.92, -hh * 0.62, -hw, hh * 0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Normalize UVs cleanly onto [0..1] front face so the quartered crest maps perfectly
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + hw) / width, (y + hh) / height);
  }
  uv.needsUpdate = true;
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/** Shared sculpted medieval halberd head (crescent axe blade + rear fluke + top spear spike) in Y-Z plane */
export function createHalberdHeadGeometry(scale = 1): THREE.ExtrudeGeometry {
  const s = scale;
  const shape = new THREE.Shape();
  // Spear tip at top (+Y)
  shape.moveTo(0, 0.56 * s);
  shape.lineTo(0.065 * s, 0.24 * s);
  // Front crescent axe blade (+X)
  shape.quadraticCurveTo(0.14 * s, 0.21 * s, 0.27 * s, 0.26 * s);
  shape.quadraticCurveTo(0.38 * s, 0.06 * s, 0.28 * s, -0.18 * s);
  shape.quadraticCurveTo(0.14 * s, -0.11 * s, 0.05 * s, -0.09 * s);
  shape.lineTo(0.05 * s, -0.22 * s);
  shape.lineTo(-0.05 * s, -0.22 * s);
  // Rear piercing fluke spike (-X)
  shape.lineTo(-0.05 * s, -0.04 * s);
  shape.lineTo(-0.22 * s, 0.06 * s);
  shape.lineTo(-0.05 * s, 0.14 * s);
  shape.lineTo(-0.065 * s, 0.24 * s);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045 * s,
    bevelEnabled: true,
    bevelThickness: 0.01 * s,
    bevelSize: 0.008 * s,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.0225 * s);
  // Rotate so the blade face aligns cleanly forward (+Z) along the soldier's swing plane
  geo.rotateY(Math.PI / 2);
  return geo;
}

/** Shared flared kettle/sallet helmet LatheGeometry matching the sprite silhouette */
export function createKettleHelmGeometry(scale = 1): THREE.LatheGeometry {
  const s = scale;
  const pts = [
    new THREE.Vector2(0.18 * s, -0.11 * s),
    new THREE.Vector2(0.32 * s, -0.11 * s), // flared kettle brim outer lip
    new THREE.Vector2(0.28 * s, -0.07 * s),
    new THREE.Vector2(0.22 * s, -0.01 * s),
    new THREE.Vector2(0.20 * s, 0.11 * s),
    new THREE.Vector2(0.12 * s, 0.21 * s),
    new THREE.Vector2(0.01 * s, 0.24 * s),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

export interface CommanderRig {
  group: THREE.Group;
  weaponPivot: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  capeMesh: THREE.Mesh;
  armorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  bladeGlowMat: THREE.MeshBasicMaterial;
  selectionRing: THREE.Mesh;
  auraDisc: THREE.Mesh;
  dispose: () => void;
}

export function createCommanderRig(
  team: TeamId,
  shadowTex: THREE.Texture,
  shieldCrestTex?: THREE.Texture,
): CommanderRig {
  const group = new THREE.Group();
  const isIron = team === TeamId.IronDawn;

  const armorMat = new THREE.MeshStandardMaterial({
    color: isIron ? 0x6c7584 : 0x2a2438,
    metalness: 0.88,
    roughness: 0.32,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x20222b,
    metalness: 0.78,
    roughness: 0.44,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isIron ? 0xc89232 : 0x7c3aed,
    metalness: 0.86,
    roughness: 0.24,
    emissive: isIron ? 0x2b1603 : 0x210a44,
    emissiveIntensity: 0.28,
  });
  const clothRedMat = new THREE.MeshStandardMaterial({
    color: isIron ? 0x7b161b : 0x3b1760,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const clothBlueMat = new THREE.MeshStandardMaterial({
    color: isIron ? 0x1e3c68 : 0x1a1328,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3e2616,
    roughness: 0.88,
    metalness: 0.06,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99676,
    roughness: 0.76,
    metalness: 0.02,
  });
  const auraTex = createCommanderAuraTexture();
  const bladeGlowMat = new THREE.MeshBasicMaterial({
    map: auraTex,
    color: isIron ? 0x7dd3fc : 0xc084fc,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Contact shadow disc
  const sh = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 24),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.025;
  group.add(sh);

  // Glowing golden-amber tactical rune aura disc beneath Commander
  const auraDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.8),
    new THREE.MeshBasicMaterial({
      map: auraTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  auraDisc.rotation.x = -Math.PI / 2;
  auraDisc.position.y = 0.045;
  group.add(auraDisc);

  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(1.12, 1.24, 32),
    new THREE.MeshBasicMaterial({
      color: isIron ? 0xf6c465 : 0xc084fc,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.055;
  group.add(selectionRing);

  // Articulated Steel Greaves & Boots
  const legGeo = new THREE.CylinderGeometry(0.16, 0.14, 0.88, 8);
  const bootGeo = new THREE.BoxGeometry(0.28, 0.2, 0.42);
  const legL = new THREE.Mesh(legGeo, armorMat);
  legL.position.set(-0.24, 0.48, 0);
  const bootL = new THREE.Mesh(bootGeo, leatherMat);
  bootL.position.set(0, -0.38, 0.07);
  legL.add(bootL);
  const kneeL = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), accentMat);
  kneeL.position.set(0, 0.02, 0.07);
  legL.add(kneeL);
  legL.castShadow = true;

  const legR = new THREE.Mesh(legGeo, armorMat);
  legR.position.set(0.24, 0.48, 0);
  const bootR = new THREE.Mesh(bootGeo, leatherMat);
  bootR.position.set(0, -0.38, 0.07);
  legR.add(bootR);
  const kneeR = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), accentMat);
  kneeR.position.set(0, 0.02, 0.07);
  legR.add(kneeR);
  legR.castShadow = true;
  group.add(legL, legR);

  // Quartered Blue/Red Tunic Skirt matching the halberdier sprite
  const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.56), clothRedMat);
  skirtL.position.set(-0.2, 0.84, 0);
  const skirtR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.56), clothBlueMat);
  skirtR.position.set(0.2, 0.84, 0);
  const skirtHem = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.6), accentMat);
  skirtHem.position.set(0, 0.62, 0);
  group.add(skirtL, skirtR, skirtHem);

  // Sculpted Breastplate Cuirass with quartered surcoat inlay
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.42, 0.92, 10), armorMat);
  torso.position.y = 1.44;
  torso.castShadow = true;
  group.add(torso);

  const surcoatL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.14), clothBlueMat);
  surcoatL.position.set(-0.16, 1.38, 0.42);
  const surcoatR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 0.14), clothRedMat);
  surcoatR.position.set(0.16, 1.38, 0.42);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.47, 0.15, 10), leatherMat);
  belt.position.y = 1.04;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.12), accentMat);
  buckle.position.set(0, 1.04, 0.44);
  const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.52, 0.2, 10), accentMat);
  gorget.position.y = 1.86;
  group.add(surcoatL, surcoatR, belt, buckle, gorget);

  // Layered Curved Gothic Pauldrons + Vambrace Arms
  const pauldronGeo = new THREE.SphereGeometry(0.34, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pL = new THREE.Mesh(pauldronGeo, armorMat);
  pL.position.set(-0.6, 1.78, 0);
  pL.rotation.z = 0.55;
  const pR = new THREE.Mesh(pauldronGeo, armorMat);
  pR.position.set(0.6, 1.78, 0);
  pR.rotation.z = -0.55;
  const pLRim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 6, 12), accentMat);
  pLRim.position.set(-0.62, 1.74, 0);
  pLRim.rotation.y = Math.PI / 2;
  pLRim.rotation.x = 0.55;
  const pRRim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 6, 12), accentMat);
  pRRim.position.set(0.62, 1.74, 0);
  pRRim.rotation.y = Math.PI / 2;
  pRRim.rotation.x = -0.55;
  group.add(pL, pR, pLRim, pRRim);

  const armGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.72, 8);
  const armL = new THREE.Mesh(armGeo, armorMat);
  armL.position.set(-0.66, 1.4, 0.12);
  armL.rotation.x = -0.45;
  const armR = new THREE.Mesh(armGeo, armorMat);
  armR.position.set(0.66, 1.4, 0.12);
  armR.rotation.x = -0.45;
  group.add(armL, armR);

  // Face + Flared Steel Kettle Helmet with Gold Crest & Plume
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), skinMat);
  face.position.set(0, 2.18, 0.04);
  const beard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.24), darkIronMat);
  beard.position.set(0, 2.04, 0.12);
  const helmGeo = createKettleHelmGeometry(1.26);
  const helm = new THREE.Mesh(helmGeo, armorMat);
  helm.position.set(0, 2.34, 0);
  helm.castShadow = true;
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.62), accentMat);
  crest.position.set(0, 2.66, -0.04);
  const plume = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.38), clothRedMat);
  plume.position.set(0, 2.46, -0.42);
  plume.rotation.x = 0.45;
  group.add(face, beard, helm, crest, plume);

  // Billowing Crimson Cape
  const capeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.5, 0.06), clothRedMat);
  capeMesh.position.set(0, 1.2, -0.42);
  capeMesh.rotation.x = 0.24;
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.12), accentMat);
  clasp.position.set(0, 1.88, -0.34);
  group.add(capeMesh, clasp);

  // Sculpted Pointed Heater Shield with painted Quartered Red/Gold Crest Texture
  const shieldGeo = createHeaterShieldGeometry(0.76, 1.24, 0.1);
  const shieldMat = shieldCrestTex
    ? new THREE.MeshStandardMaterial({ map: shieldCrestTex, metalness: 0.38, roughness: 0.48 })
    : armorMat;
  const shield = new THREE.Mesh(shieldGeo, shieldMat);
  shield.position.set(-0.74, 1.32, 0.36);
  shield.rotation.y = 0.38;
  group.add(shield);

  // Sculpted Crescent-Blade Halberd with wooden shaft & faint cyan-gold glowing edge
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.74, 1.48, 0.18);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.046, 3.1, 8),
    new THREE.MeshStandardMaterial({ color: 0x452b1c, roughness: 0.82 }),
  );
  shaft.position.set(0, 0.45, 0.92);
  shaft.rotation.x = Math.PI * 0.38;

  const headGeo = createHalberdHeadGeometry(1.55);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xe6eef5,
    metalness: 0.94,
    roughness: 0.16,
    emissive: isIron ? 0x38bdf8 : 0xa855f7,
    emissiveIntensity: 0.55,
  });
  const halberdHead = new THREE.Mesh(headGeo, headMat);
  halberdHead.position.set(0, 1.0, 2.24);
  halberdHead.rotation.x = Math.PI * 0.38;

  const bladeHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.15), bladeGlowMat);
  bladeHalo.position.set(0, 1.02, 2.28);
  bladeHalo.rotation.y = Math.PI / 2;

  weaponPivot.add(shaft, halberdHead, bladeHalo);
  group.add(weaponPivot);

  return {
    group,
    weaponPivot,
    legL,
    legR,
    capeMesh,
    armorMat,
    accentMat,
    bladeGlowMat,
    selectionRing,
    auraDisc,
    dispose: () => {
      auraTex.dispose();
      shieldGeo.dispose();
      headGeo.dispose();
      helmGeo.dispose();
    },
  };
}

export interface BossRig {
  group: THREE.Group;
  weaponPivot: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  telegraphMesh: THREE.Mesh;
}

export function createBossRig(shadowTex: THREE.Texture): BossRig {
  const group = new THREE.Group();
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x1c1724,
    metalness: 0.84,
    roughness: 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x7e22ce,
    metalness: 0.72,
    roughness: 0.25,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0xa21caf,
    emissiveIntensity: 1.7,
    roughness: 0.2,
    metalness: 0.1,
  });

  const sh = new THREE.Mesh(
    new THREE.CircleGeometry(2.5, 24),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.03;
  group.add(sh);

  const legGeo = new THREE.BoxGeometry(0.7, 1.6, 0.75);
  const lL = new THREE.Mesh(legGeo, armorMat);
  lL.position.set(-0.52, 0.8, 0);
  const lR = new THREE.Mesh(legGeo, armorMat);
  lR.position.set(0.52, 0.8, 0);
  group.add(lL, lR);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.95, 1.25), armorMat);
  torso.position.y = 2.48;
  torso.castShadow = true;
  group.add(torso);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), coreMat);
  core.position.set(0, 2.55, 0.6);
  group.add(core);

  const pGeo = new THREE.ConeGeometry(0.72, 1.28, 6);
  const pL = new THREE.Mesh(pGeo, trimMat);
  pL.position.set(-1.45, 3.2, 0);
  pL.rotation.z = 0.9;
  const pR = new THREE.Mesh(pGeo, trimMat);
  pR.position.set(1.45, 3.2, 0);
  pR.rotation.z = -0.9;
  group.add(pL, pR);

  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.9, 0.82), armorMat);
  helm.position.y = 3.72;
  const hornGeo = new THREE.ConeGeometry(0.18, 1.15, 6);
  const hL = new THREE.Mesh(hornGeo, coreMat);
  hL.position.set(-0.5, 4.32, 0.1);
  hL.rotation.z = 0.45;
  const hR = new THREE.Mesh(hornGeo, coreMat);
  hR.position.set(0.5, 4.32, 0.1);
  hR.rotation.z = -0.45;
  group.add(helm, hL, hR);

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(1.35, 2.65, 0.25);
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 4.2, 8), armorMat);
  haft.position.set(0, 0.45, 1.6);
  haft.rotation.x = Math.PI * 0.42;
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), trimMat);
  head.position.set(0, 0.98, 3.4);
  weaponPivot.add(haft, head);
  group.add(weaponPivot);

  const coneGeo = new THREE.CircleGeometry(6.2, 24, -Math.PI * 0.36, Math.PI * 0.72);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2);
  const telegraphMesh = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: 0xc026d3,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  telegraphMesh.position.y = 0.08;
  telegraphMesh.visible = false;
  group.add(telegraphMesh);

  group.visible = false;
  return { group, weaponPivot, armorMat, coreMat, telegraphMesh };
}

export interface CitadelEnv {
  group: THREE.Group;
  gateLeafL: THREE.Mesh;
  gateLeafR: THREE.Mesh;
  gateMat: THREE.MeshStandardMaterial;
  gateInferno: THREE.Mesh;
  flames: THREE.Mesh[];
  flameLights: THREE.PointLight[];
  pubAuras: THREE.Mesh[];
  smokePoints: THREE.Points;
  emberPoints: THREE.Points;
  dispose: () => void;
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

  const count = Math.max(3, Math.floor(len / 0.75));
  const postGeo = new THREE.CylinderGeometry(0.03, 0.06, 2.15, 6);
  for (let i = 0; i < count; i++) {
    const px = -len / 2 + (i / (count - 1)) * len;
    const sp = new THREE.Mesh(postGeo, ironMat);
    sp.position.set(px, 1.07, 0);
    g.add(sp);
  }
  parent.add(g);
}

function addBarrelsAndCrates(
  parent: THREE.Group,
  x: number,
  z: number,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 1.1), woodMat);
  crate1.position.set(-0.7, 0.5, -0.3);
  crate1.rotation.y = 0.2;
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.8, 0.85), woodMat);
  crate2.position.set(-0.65, 1.4, -0.25);
  crate2.rotation.y = -0.35;
  const bGeo = new THREE.CylinderGeometry(0.36, 0.36, 1.05, 8);
  const hoopGeo = new THREE.TorusGeometry(0.36, 0.03, 4, 8);
  hoopGeo.rotateX(Math.PI / 2);
  for (const [bx, bz] of [
    [0.45, 0.25],
    [0.95, -0.32],
  ]) {
    const b = new THREE.Mesh(bGeo, woodMat);
    b.position.set(bx, 0.52, bz);
    const h1 = new THREE.Mesh(hoopGeo, ironMat);
    h1.position.set(bx, 0.28, bz);
    const h2 = new THREE.Mesh(hoopGeo, ironMat);
    h2.position.set(bx, 0.78, bz);
    g.add(b, h1, h2);
  }
  g.add(crate1, crate2);
  parent.add(g);
}

function addSiegeRamBarricade(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  // A-frame trestle legs
  for (const side of [-1.2, 1.2]) {
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.5, 0.24), woodMat);
    l1.position.set(side, 1.05, 0.55);
    l1.rotation.x = -0.38;
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.5, 0.24), woodMat);
    l2.position.set(side, 1.05, -0.55);
    l2.rotation.x = 0.38;
    g.add(l1, l2);
  }
  // Heavy ram log with iron cap
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.4, 8), woodMat);
  beam.rotation.z = Math.PI / 2;
  beam.position.y = 1.2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 6), ironMat);
  cap.rotation.z = -Math.PI / 2;
  cap.position.set(2.35, 1.2, 0);
  g.add(beam, cap);
  parent.add(g);
}

function addMarketStall(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  woodMat: THREE.Material,
  canopyColor: number,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const postGeo = new THREE.BoxGeometry(0.18, 2.7, 0.18);
  for (const px of [-2.0, 2.0]) {
    for (const pz of [-1.1, 1.1]) {
      const p = new THREE.Mesh(postGeo, woodMat);
      p.position.set(px, 1.35, pz);
      g.add(p);
    }
  }
  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 1.15), woodMat);
  counter.position.set(0, 0.48, 0.4);
  const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.9, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 2.9), canopyMat);
  canopy.position.set(0, 2.68, 0);
  canopy.rotation.x = 0.22;
  g.add(counter, canopy);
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

  // Offset the cottage structure behind the center of the glowing hearth ring so soldiers can comfortably gather in the ring!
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

  // Pitched shingle gable roof (2 sloped planes + ridge beam)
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

  // Stone chimney with warm ember glow
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.8, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x45413d, roughness: 0.92 }),
  );
  chimney.position.set(w * 0.32, h + 1.9, -0.6);
  house.add(chimney);

  // Warm glowing tavern door facing the hearth courtyard
  const doorGlow = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 2.4, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  doorGlow.position.set(0, 1.2, d / 2 + 0.06);
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.75, 0.28), woodMat);
  doorFrame.position.set(0, 1.35, d / 2);
  house.add(doorFrame, doorGlow);

  // Hanging tavern pub sign post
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

  // Barrels & warm brazier beside porch
  addBarrelsAndCrates(house, -w * 0.42, d / 2 + 1.1, woodMat, ironMat);
  g.add(house);

  // Glowing golden-emerald Hearth Recharge Aura Ring directly on the ground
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

function addLegionCamp(
  parent: THREE.Group,
  x: number,
  z: number,
  isBossKeep: boolean,
  woodMat: THREE.Material,
  bannerMat: THREE.Material,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const tentMat = new THREE.MeshStandardMaterial({
    color: isBossKeep ? 0x2e1342 : 0x3d1c24,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const tentCount = isBossKeep ? 3 : 2;
  for (let i = 0; i < tentCount; i++) {
    const ang = (i / tentCount) * Math.PI * 1.4 - 0.8;
    const tx = Math.cos(ang) * (isBossKeep ? 11 : 7.5);
    const tz = -5 - Math.abs(Math.sin(ang)) * 4;
    const tent = new THREE.Mesh(new THREE.ConeGeometry(isBossKeep ? 3.2 : 2.5, isBossKeep ? 4.8 : 3.8, 4), tentMat);
    tent.position.set(tx, isBossKeep ? 2.4 : 1.9, tz);
    tent.rotation.y = Math.PI * 0.25;
    g.add(tent);
  }

  // Camp war banner pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 7.2, 6), woodMat);
  pole.position.set(0, 3.6, -2.5);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.8), bannerMat);
  flag.position.set(1.3, 4.8, -2.5);
  g.add(pole, flag);

  addSpikeFence(g, -6.5, 4.5, 6.0, 0.4, ironMat);
  addSpikeFence(g, 6.5, 4.5, 6.0, -0.4, ironMat);
  parent.add(g);
}

function addDebrisCluster(
  parent: THREE.Group,
  x: number,
  z: number,
  seed: number,
  woodMat: THREE.Material,
  stoneMat: THREE.Material,
  ironMat: THREE.Material,
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.8 + (i % 2) * 0.8, 0.1, 0.24), woodMat);
    p.position.set(Math.sin(seed + i * 2) * 0.9, 0.06 + i * 0.04, Math.cos(seed + i) * 0.6);
    p.rotation.y = seed + i * 1.1;
    p.rotation.z = (i - 1) * 0.12;
    g.add(p);
  }
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + (i % 2) * 0.16, 0), stoneMat);
    r.position.set(Math.cos(seed + i * 3) * 0.8, 0.2, Math.sin(seed + i * 2) * 0.8);
    r.scale.set(1.3, 0.65, 1.0);
    g.add(r);
  }
  const sh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.95), ironMat);
  sh.position.set(0.3, 0.08, -0.35);
  sh.rotation.y = seed * 0.7;
  sh.rotation.x = 0.08;
  g.add(sh);
  parent.add(g);
}

export function createCitadelEnvironment(tex: ProceduralTextureSet, isSoftwareGl: boolean): CitadelEnv {
  const group = new THREE.Group();

  // Massive 10.5x expanded dark weathered flagstone terrain (260x260 covering MAP_HALF_W=90)
  const groundMat = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    bumpMap: tex.groundBump,
    bumpScale: 0.34,
    color: 0x565561,
    roughness: 0.9,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Interconnected grand cobblestone road network linking Hamlet, 3 Pubs, Outer Gate, Flank Breaches & Keep
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    bumpMap: tex.groundBump,
    bumpScale: 0.28,
    color: 0x77737e,
    roughness: 0.82,
    metalness: 0.12,
  });
  const addRoad = (w: number, l: number, x: number, z: number, rotY = 0) => {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, l), roadMat);
    r.rotation.x = -Math.PI / 2;
    r.rotation.z = rotY;
    r.position.set(x, 0.024, z);
    r.receiveShadow = true;
    group.add(r);
  };
  addRoad(9.0, 148, 0, -10); // Main N-S causeway from Ironhaven Hamlet through Outer Gate to Keep
  addRoad(136, 7.6, 0, 20); // Southern hamlet / pub road linking West Raiders, Gilded Flagon & Hearthstone Lodge
  addRoad(124, 7.2, 0, -34); // Inner citadel road linking Crimson Reavers, Keep & Ashen Pikemen
  addRoad(7.4, 96, -46, -12); // West flank siege bypass road (around curtain wall!)
  addRoad(7.4, 96, 46, -12); // East flank siege bypass road (around curtain wall!)

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneWallMap,
    bumpMap: tex.stoneWallBump,
    bumpScale: 0.36,
    color: 0x787682,
    roughness: 0.86,
    metalness: 0.1,
  });
  const darkCapMat = new THREE.MeshStandardMaterial({
    color: 0x1e2028,
    roughness: 0.76,
    metalness: 0.2,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x3b2619,
    roughness: 0.9,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x181920,
    metalness: 0.86,
    roughness: 0.36,
  });
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0x3a3940,
    roughness: 0.92,
  });

  // Low courtyard flank retaining walls outside central combat lane
  for (const side of [-1, 1]) {
    const lowWall = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.65, 22), wallMat);
    lowWall.position.set(side * 12.2, 0.82, 5.5);
    lowWall.castShadow = true;
    lowWall.receiveShadow = true;
    group.add(lowWall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.24, 22.2), darkCapMat);
    cap.position.set(side * 12.2, 1.72, 5.5);
    group.add(cap);

    addSpikeFence(group, side * 12.2, 1.5, 12.0, Math.PI / 2, ironMat);
  }

  // Main Citadel Curtain Wall along z = -6.5 spanning [-32..-4.6] & [4.6..32] (OPEN FLANKS beyond |x| > 32!)
  const wallHeight = 9.0;
  const wallL = new THREE.Mesh(new THREE.BoxGeometry(27.4, wallHeight, 3.6), wallMat);
  wallL.position.set(-18.3, wallHeight / 2, GATE_Z);
  wallL.castShadow = true;
  wallL.receiveShadow = true;
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(27.4, wallHeight, 3.6), wallMat);
  wallR.position.set(18.3, wallHeight / 2, GATE_Z);
  wallR.castShadow = true;
  wallR.receiveShadow = true;
  group.add(wallL, wallR);

  // Twin Towering Gothic Gatehouse Bastions + Flank End Towers framing open flank passages
  const towerGeo = new THREE.BoxGeometry(6.2, 14.5, 6.2);
  for (const tx of [-7.6, 7.6, -32, 32]) {
    const t = new THREE.Mesh(towerGeo, wallMat);
    t.position.set(tx, 7.25, GATE_Z);
    t.castShadow = true;
    t.receiveShadow = true;
    group.add(t);
    for (let i = -2; i <= 2; i += 2) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.5, 1.15), darkCapMat);
      m.position.set(tx + i * 1.15, 15.2, GATE_Z + 2.5);
      group.add(m);
    }
  }
  for (const side of [-1, 1]) {
    const tallSpire = new THREE.Mesh(new THREE.ConeGeometry(2.8, 7.5, 4), darkCapMat);
    tallSpire.position.set(side * 16.5, 13.0, GATE_Z - 0.7);
    tallSpire.rotation.y = Math.PI * 0.25;
    group.add(tallSpire);
  }
  for (let mx = -28; mx <= 28; mx += 3.5) {
    if (Math.abs(mx) < 10) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.4, 1.1), darkCapMat);
    m.position.set(mx, wallHeight + 0.7, GATE_Z + 1.5);
    group.add(m);
  }

  // Gothic arched stone lintel & portcullis teeth
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.2, 3.0, 4.2), wallMat);
  lintel.position.set(0, 8.2, GATE_Z);
  lintel.castShadow = true;
  group.add(lintel);

  const archRing = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.78, 8, 20, Math.PI), darkCapMat);
  archRing.position.set(0, 2.55, GATE_Z + 2.05);
  group.add(archRing);

  const toothGeo = new THREE.ConeGeometry(0.18, 2.6, 4);
  for (let tx = -3.6; tx <= 3.6; tx += 0.9) {
    const tooth = new THREE.Mesh(toothGeo, ironMat);
    tooth.rotation.x = Math.PI;
    tooth.position.set(tx, 6.2 - (Math.abs(tx) > 2 ? 0.55 : 0), GATE_Z + 1.15);
    group.add(tooth);
  }

  // Roaring Inferno Glow Plane inside the splintered Outer Gate archway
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
  gateInferno.position.set(0, 3.6, GATE_Z + 0.65);
  group.add(gateInferno);

  // Destructible splintered timber Siege Gate leaves
  const gateMat = new THREE.MeshStandardMaterial({
    map: tex.timberGateMap,
    emissive: 0x9a3412,
    emissiveIntensity: 0.42,
    roughness: 0.78,
    metalness: 0.16,
  });
  const leafGeo = new THREE.BoxGeometry(3.85, 6.2, 0.72);
  const gateLeafL = new THREE.Mesh(leafGeo, gateMat);
  gateLeafL.position.set(-2.95, 3.1, GATE_Z);
  gateLeafL.rotation.y = 0.22;
  gateLeafL.castShadow = true;
  const gateLeafR = new THREE.Mesh(leafGeo, gateMat);
  gateLeafR.position.set(2.95, 3.1, GATE_Z);
  gateLeafR.rotation.y = -0.22;
  gateLeafR.castShadow = true;
  group.add(gateLeafL, gateLeafR);

  // Torn Purple Heraldic Banners on towers & curtain walls
  const bannerTex = createHeraldicBannerTexture();
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  for (const [bx, by, bz, sc] of [
    [-7.6, 7.6, GATE_Z + 3.22, 1.05],
    [7.6, 7.6, GATE_Z + 3.22, 1.05],
    [-16.5, 5.8, GATE_Z + 1.92, 0.85],
    [16.5, 5.8, GATE_Z + 1.92, 0.85],
    [-32, 7.6, GATE_Z + 3.22, 0.95],
    [32, 7.6, GATE_Z + 3.22, 0.95],
  ] as Array<[number, number, number, number]>) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * sc, 5.2 * sc), bannerMat);
    b.position.set(bx, by, bz);
    group.add(b);
  }

  // Flanking wooden siege scaffolding towers, market stall canopies, rams & supply crates (from user's images!)
  addScaffolding(group, -14.8, 3.0, 0.12, woodMat, 3);
  addScaffolding(group, 15.2, 2.2, -0.18, woodMat, 2);
  addScaffolding(group, -38.0, -14.0, 0.25, woodMat, 2);
  addScaffolding(group, 38.0, 8.0, -0.35, woodMat, 2);

  addMarketStall(group, 16.5, 16.5, -0.35, woodMat, 0x4f2b68); // Purple canopy from rear-view image!
  addMarketStall(group, -28.0, 26.0, 0.4, woodMat, 0x7a2429);
  addSiegeRamBarricade(group, -16.0, 14.0, 0.45, woodMat, ironMat);
  addSiegeRamBarricade(group, 14.5, 11.2, -0.55, woodMat, ironMat);
  addBarrelsAndCrates(group, -10.5, 15.2, woodMat, ironMat);
  addBarrelsAndCrates(group, 11.2, 16.8, woodMat, ironMat);
  addBarrelsAndCrates(group, -38.0, 6.0, woodMat, ironMat);

  // Scattered debris piles, broken beams & fallen shields
  addDebrisCluster(group, -9.8, 1.5, 1.2, woodMat, rubbleMat, ironMat);
  addDebrisCluster(group, 9.6, 0.8, 2.9, woodMat, rubbleMat, ironMat);
  addDebrisCluster(group, -9.4, 11.2, 4.1, woodMat, rubbleMat, ironMat);
  addDebrisCluster(group, 9.2, 10.6, 5.5, woodMat, rubbleMat, ironMat);
  addDebrisCluster(group, -42.0, -2.0, 0.7, woodMat, rubbleMat, ironMat);
  addDebrisCluster(group, 42.0, 1.5, 3.3, woodMat, rubbleMat, ironMat);

  // 3 Detailed Medieval Recharge Pubs / Homes (safe hearth zones where wounded soldiers organically heal!)
  const pubAuras: THREE.Mesh[] = [];
  for (const pub of RECHARGE_PUBS) {
    addRechargePub(group, pub.x, pub.z, pub.radius, pub.kind, tex, woodMat, ironMat, pubAuras);
  }

  // 5 Distinct Enemy Legion Camps across the 10x expanded open world
  for (const camp of LEGION_CAMPS) {
    if (camp.id === 'legion_gate_vanguard') continue;
    addLegionCamp(group, camp.x, camp.z, Boolean(camp.hasBoss), woodMat, bannerMat, ironMat);
  }

  // Inner Citadel Keep fortress skyline far behind the boss camp
  const keep = new THREE.Mesh(new THREE.BoxGeometry(24, 22, 12), wallMat);
  keep.position.set(0, 11, -76);
  group.add(keep);
  for (const sx of [-9, 0, 9]) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(sx === 0 ? 4.8 : 3.4, sx === 0 ? 15 : 11, 4), darkCapMat);
    sp.position.set(sx, sx === 0 ? 29.5 : 27.5, -76);
    sp.rotation.y = Math.PI * 0.25;
    group.add(sp);
  }

  // Outer perimeter natural cliff boulders framing the giant 180x170m world horizon
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x161820, roughness: 0.95 });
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

  // Lit Iron Braziers + Side Burning Wreckage Fire Pits across the world
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xff6210, transparent: true, opacity: 0.94 });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe280 });
  const emberGlowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    color: 0xff6b1a,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const brazierCoords: Array<[number, number, boolean]> = [
    [-5.6, -2.8, false], [5.6, -2.8, false],
    [-6.6, 8.2, false], [6.6, 8.2, false],
    [-14.5, -1.8, true], [14.8, 7.6, true],
    [-18, 28.5, false], [-50, 1.5, false], [48, 17, false], // Warm pub hearth beacons!
    [-44, 22, true], [44, -18, true], [-36, -48, true], [0, -52, true], // Legion camp fires
  ];
  const flames: THREE.Mesh[] = [];
  const flameLights: THREE.PointLight[] = [];

  for (let i = 0; i < brazierCoords.length; i++) {
    const [bx, bz, isPit] = brazierCoords[i];
    if (!isPit) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 1.15), wallMat);
      ped.position.set(bx, 0.68, bz);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.38, 0.45, 8), ironMat);
      bowl.position.set(bx, 1.56, bz);
      group.add(ped, bowl);
    }
    const sc = isPit ? 2.4 : 1.0;
    const baseH = isPit ? 0.8 : 2.15;
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.42 * sc, 0), flameOuterMat);
    flame.scale.set(0.95, 1.55, 0.95);
    flame.position.set(bx, baseH, bz);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24 * sc, 0), flameCoreMat);
    core.scale.set(0.85, 1.35, 0.85);
    core.position.set(bx, baseH - 0.15, bz);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(isPit ? 9.5 : 6.2, isPit ? 9.5 : 6.2), emberGlowMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(bx, 0.04, bz);
    group.add(flame, core, pool);
    flames.push(flame);

    if (!isSoftwareGl && i < 6) {
      const pl = new THREE.PointLight(0xff7d26, isPit ? 32 : 24, isPit ? 24 : 20, 1.55);
      pl.position.set(bx, baseH + 0.8, bz);
      group.add(pl);
      flameLights.push(pl);
    }
  }

  if (!isSoftwareGl) {
    const gateLight = new THREE.PointLight(0xff6b1a, 52, 32, 1.4);
    gateLight.position.set(0, 4.2, -5.2);
    group.add(gateLight);
    flameLights.push(gateLight);
  }

  // Scaled billowing smoke plumes across the courtyard & legion camps
  const smokeCount = isSoftwareGl ? 36 : 84;
  const smokePos = new Float32Array(smokeCount * 3);
  for (let i = 0; i < smokeCount; i++) {
    smokePos[i * 3] = ((i * 29) % 120) - 60;
    smokePos[i * 3 + 1] = 1.4 + ((i * 1.9) % 12.0);
    smokePos[i * 3 + 2] = ((i * 23) % 100) - 58;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeTexCanvas = document.createElement('canvas');
  smokeTexCanvas.width = 64;
  smokeTexCanvas.height = 64;
  const stCtx = smokeTexCanvas.getContext('2d')!;
  const sg = stCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  sg.addColorStop(0, 'rgba(65, 58, 56, 0.34)');
  sg.addColorStop(0.55, 'rgba(35, 32, 36, 0.14)');
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  stCtx.fillStyle = sg;
  stCtx.fillRect(0, 0, 64, 64);
  const smokeTex = new THREE.CanvasTexture(smokeTexCanvas);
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

  // Drifting glowing orange embers across the expanded map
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
      color: 0xffa64d,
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
    smokePoints,
    emberPoints,
    dispose: () => {
      bannerTex.dispose();
      infernoTex.dispose();
      smokeTex.dispose();
      smokeGeo.dispose();
      emberGeo.dispose();
    },
  };
}
