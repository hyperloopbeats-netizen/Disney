// Pure TypeScript Deterministic Procedural Level Generator for BreachLedger.
// Generates: Starting Base Sanctum, 30 enemy legion groups, 10 large monster groups,
// 100 scattered roaming monsters, Recharge Pubs, roads, walls, braziers & destructible props.

import type {
  DestructiblePropKind,
  DestructiblePropState,
  GeneratedLevel,
  LevelBiomeTheme,
  LevelBrazier,
  LevelCampDef,
  LevelRoadSegment,
  LevelWallSegment,
  RechargePub,
  ScatteredMonsterSpawn,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BIOME_THEMES: LevelBiomeTheme[] = [
  {
    id: 'ashen_courtyard',
    name: 'Ashen Courtyard',
    skyHex: '#151922',
    fogHex: '#191c26',
    fogDensity: 0.0085,
    groundHex: '#3f3b35',
    roadHex: '#504a42',
    wallHex: '#5a5f6b',
    capHex: '#282d38',
    hemiSkyHex: '#94acd4',
    hemiGroundHex: '#3b2618',
    keyLightHex: '#ffc578',
    moonLightHex: '#9bbbf0',
    fireHex: '#ff6414',
  },
  {
    id: 'bloodmoon_ramparts',
    name: 'Bloodmoon Ramparts',
    skyHex: '#1f1016',
    fogHex: '#241219',
    fogDensity: 0.009,
    groundHex: '#433230',
    roadHex: '#523b37',
    wallHex: '#5a4d54',
    capHex: '#2c1f27',
    hemiSkyHex: '#d48aa2',
    hemiGroundHex: '#3b1818',
    keyLightHex: '#ff966e',
    moonLightHex: '#e09bb6',
    fireHex: '#ff3b14',
  },
  {
    id: 'sunken_ironworks',
    name: 'Sunken Ironworks',
    skyHex: '#0f171d',
    fogHex: '#121d24',
    fogDensity: 0.0088,
    groundHex: '#343b3e',
    roadHex: '#444c50',
    wallHex: '#4b5b63',
    capHex: '#1e282e',
    hemiSkyHex: '#84c2cc',
    hemiGroundHex: '#1e2a24',
    keyLightHex: '#ffd18c',
    moonLightHex: '#84c5d6',
    fireHex: '#ff8a14',
  },
];

const ENEMY_GROUP_NAMES = [
  'Outer Gate Vanguard', 'Ironspike Raiders', 'Ashen Pike Cohort', 'Crimson Flankers',
  'Bleakwall Wardens', 'Cinder Shield Line', 'Bonehill Stalkers', 'Dreadgate Levy',
  'Ravencrest Halberds', 'Sootbound Breachers', 'Gloomford Phalanx', 'Rustblade Mob',
  'Highwatch Guard', 'Hollow Trenchers', 'Shattered Banner', 'Vulture Wing',
  'Grimhold Pikemen', 'Emberwall Crew', 'Duskfang Pack', 'Charred Cohort',
  'Ironchain Guard', 'Blackthorn Spears', 'Sundered Lancers', 'Bloodiron Watch',
  'Ashpit Marauders', 'Frostveil Line', 'Hexborne Guard', 'Mirehold Infantry',
  'Citadel Garrison', 'Abyssal Keep Guard',
];

const MONSTER_GROUP_NAMES = [
  'Ogre Crushers', 'Siege Troll Pack', 'Dread Behemoths', 'Ashen Colossi',
  'Rift Giants', 'Blight Brutepack', 'Ironhide Terrors', 'Bonecrusher Herd',
  'Magma Goliaths', 'Abyssal Titans',
];

export function generateLevel(seed: number, riftTier = 1): GeneratedLevel {
  const safeSeed = Math.max(1, Math.floor(Math.abs(seed)) || 101);
  const rng = mulberry32(safeSeed);
  const theme = BIOME_THEMES[Math.abs(safeSeed) % BIOME_THEMES.length];

  const mapHalfW = 144;
  const mapMinZ = -132;
  const mapMaxZ = 96;
  const gateZ = -8.5;
  const gateHalfOpening = 4.5;
  const wallMaxX = 24;

  // Starting Base Sanctum directly behind player spawn — FULL RECHARGE!
  const startingBase = {
    name: 'IronDawn Sanctum Bastion',
    x: 0,
    z: 22.5,
    radius: 10.5,
  };

  // 1. Cobble road network fanning out from Starting Base across the expanded theater
  const roads: LevelRoadSegment[] = [
    { width: 12.5, length: 226, x: 0, z: -18, rotY: 0 }, // Grand north-south spine
    { width: 10.0, length: 210, x: 0, z: 36, rotY: Math.PI / 2 }, // Southern base ring
    { width: 9.0, length: 210, x: 0, z: -48, rotY: Math.PI / 2 }, // Mid northern breach road
    { width: 8.5, length: 190, x: 0, z: -96, rotY: Math.PI / 2 }, // Outer monster wastes road
    { width: 7.5, length: 130, x: -64, z: -26, rotY: 0.14 }, // West flank highway
    { width: 7.5, length: 130, x: 64, z: -26, rotY: -0.14 }, // East flank highway
    { width: 7.0, length: 110, x: -102, z: -20, rotY: -0.08 }, // Far west perimeter track
    { width: 7.0, length: 110, x: 102, z: -20, rotY: 0.08 }, // Far east perimeter track
  ];

  // 2. Courtyard flank walls + scattered tactical stone cover
  const walls: LevelWallSegment[] = [
    { x: -14.8, z: 2.0, width: 1.5, depth: 18.0, height: 2.25, kind: 'low' },
    { x: 14.8, z: 2.0, width: 1.5, depth: 18.0, height: 2.25, kind: 'low' },
  ];
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const wx = side * (36 + rng() * 68);
    const wz = -104 + rng() * 144;
    if (Math.abs(wz - gateZ) < 10) continue;
    if (Math.hypot(wx - startingBase.x, wz - startingBase.z) < 20) continue;
    walls.push({
      x: wx,
      z: wz,
      width: 6.0 + rng() * 4.5,
      depth: 1.55,
      height: 2.15 + rng() * 1.1,
      kind: 'low',
    });
  }

  // 3. Recharge Pubs / Homes along the theater flanks
  const pubs: RechargePub[] = [
    { id: 'pub_hearth_west', name: 'Iron Hearth Pub', kind: 'pub', x: -30, z: 24, radius: 7.8 },
    { id: 'pub_banner_east', name: 'Bannerman Lodge', kind: 'lodge', x: 32, z: 18, radius: 7.6 },
    { id: 'pub_north_refuge', name: 'Shattered Keep Home', kind: 'home', x: -64, z: -56, radius: 7.6 },
    { id: 'pub_east_watch', name: 'Emberwatch Inn', kind: 'pub', x: 68, z: -62, radius: 7.6 },
  ];

  // 4. Populate EXACTLY 30 Enemy Groups (`groupKind: 'enemy_group'`)
  const camps: LevelCampDef[] = [];
  const tierExtra = Math.max(0, Math.min(2, riftTier - 1));

  // Group 1: Outer Gate Vanguard right ahead of the player so action starts immediately!
  camps.push({
    id: 'enemy_group_01',
    name: ENEMY_GROUP_NAMES[0],
    x: 0,
    z: -3.2,
    aggroRadius: 24,
    shields: 3,
    pikes: 2,
    raiders: 2,
    archers: 1,
    mortars: 0,
    swarmers: 2,
    brutes: 1,
    groupKind: 'enemy_group',
  });

  // Groups 2..29 arranged in rich concentric campaign sectors (south/east/west/north)
  for (let i = 1; i < 29; i++) {
    const ring = i < 9 ? 0 : i < 19 ? 1 : 2;
    const angle = ((i * 2.39996) + rng() * 0.35) % (Math.PI * 2); // golden-angle spread
    const dist = ring === 0 ? 34 + rng() * 18 : ring === 1 ? 58 + rng() * 24 : 84 + rng() * 28;
    let cx = Math.cos(angle) * dist * 1.15;
    let cz = -22 + Math.sin(angle) * dist * 0.85;
    cx = Math.max(-mapHalfW + 18, Math.min(mapHalfW - 18, cx));
    cz = Math.max(mapMinZ + 18, Math.min(mapMaxZ - 18, cz));
    // Keep starting base clearly safe
    if (Math.hypot(cx - startingBase.x, cz - startingBase.z) < 26) {
      cz -= 36;
    }
    if (Math.abs(cz - gateZ) < 7 && Math.abs(cx) < wallMaxX + 4) {
      cx = cx >= 0 ? wallMaxX + 10 : -wallMaxX - 10;
    }
    camps.push({
      id: `enemy_group_${String(i + 1).padStart(2, '0')}`,
      name: ENEMY_GROUP_NAMES[i % ENEMY_GROUP_NAMES.length],
      x: cx,
      z: cz,
      aggroRadius: 23,
      shields: 1 + (i % 2),
      pikes: i % 3 === 0 ? 2 : 1,
      raiders: 1 + (i % 2),
      archers: i % 2 === 0 ? 1 : 0,
      mortars: i % 5 === 0 ? 1 : 0,
      swarmers: 1 + (i % 2),
      brutes: i % 4 === 0 ? 1 : 0,
      groupKind: 'enemy_group',
    });
  }

  // Group 30: Abyssal Keep Boss Citadel
  camps.push({
    id: 'enemy_group_30',
    name: ENEMY_GROUP_NAMES[29],
    x: 0,
    z: -102,
    aggroRadius: 34,
    shields: 3,
    pikes: 2,
    raiders: 1,
    archers: 2,
    mortars: 1,
    swarmers: 2 + tierExtra,
    brutes: 1,
    groupKind: 'enemy_group',
    hasBoss: true,
  });

  // 5. Populate EXACTLY 10 Large Monster Groups (`groupKind: 'monster_group'`)
  for (let m = 0; m < 10; m++) {
    const angle = (m / 10) * Math.PI * 2 + 0.35 + (rng() - 0.5) * 0.25;
    const radX = 56 + (m % 2) * 46;
    const radZ = 48 + (m % 3) * 26;
    let mx = Math.cos(angle) * radX;
    let mz = -34 + Math.sin(angle) * radZ;
    mx = Math.max(-mapHalfW + 20, Math.min(mapHalfW - 20, mx));
    mz = Math.max(mapMinZ + 20, Math.min(mapMaxZ - 22, mz));
    if (Math.hypot(mx - startingBase.x, mz - startingBase.z) < 30) {
      mz = -38;
    }
    camps.push({
      id: `monster_group_${String(m + 1).padStart(2, '0')}`,
      name: MONSTER_GROUP_NAMES[m],
      x: mx,
      z: mz,
      aggroRadius: 27,
      shields: 0,
      pikes: 0,
      raiders: 0,
      archers: 0,
      mortars: 0,
      swarmers: 2,
      brutes: m % 3 === 0 ? 1 : 0,
      monsters: m % 4 === 0 ? 2 : 1, // towering Behemoths!
      groupKind: 'monster_group',
    });
  }

  // 6. Populate EXACTLY 100 Scattered Monsters patrolling the entire theater
  const scatteredMonsters: ScatteredMonsterSpawn[] = [];
  const variants: ScatteredMonsterSpawn['variant'][] = ['hound', 'ghoul', 'stalker', 'imp', 'brute'];
  for (let i = 0; i < 100; i++) {
    let sx = (rng() - 0.5) * (mapHalfW * 2 - 22);
    let sz = mapMinZ + 12 + rng() * (mapMaxZ - mapMinZ - 22);
    // Keep Starting Base Sanctum safe while putting a few scouts within sight!
    if (Math.hypot(sx - startingBase.x, sz - startingBase.z) < 16) {
      sz = startingBase.z - 22 - rng() * 14;
    }
    if (Math.abs(sz - gateZ) < 4.5 && Math.abs(sx) < wallMaxX + 2) {
      sz -= 8;
    }
    scatteredMonsters.push({
      id: `scattered_${String(i + 1).padStart(3, '0')}`,
      x: sx,
      z: sz,
      variant: variants[Math.floor(rng() * variants.length)],
    });
  }

  // 7. Destructible siege props
  const props: DestructiblePropState[] = [];
  let propIdx = 1;
  const addProp = (kind: DestructiblePropKind, x: number, z: number, rotY = 0) => {
    const maxHp =
      kind === 'barricade' ? 160 : kind === 'tent' ? 140 : kind === 'crate' ? 80 : 60;
    const radius =
      kind === 'barricade' ? 1.85 : kind === 'tent' ? 2.2 : kind === 'crate' ? 0.95 : 0.72;
    props.push({
      id: `prop_${propIdx++}`,
      kind,
      x,
      z,
      rotY,
      radius,
      hp: maxHp,
      maxHp,
      destroyed: false,
      hitFlash: 0,
    });
  };

  // Signature destructibles flanking the opening courtyard
  addProp('barrel', -4.2, 4.8, 0.3);
  addProp('crate', -5.6, 5.4, 0.15);
  addProp('barrel', 4.6, 4.6, -0.4);
  addProp('crate', 5.8, 5.2, -0.2);
  addProp('barricade', -7.8, 1.8, 0.45);
  addProp('barricade', 7.8, 1.6, -0.42);
  addProp('crate', -9.2, 12.6, 0.35);
  addProp('barrel', 9.2, 12.6, -0.2);

  const kinds: DestructiblePropKind[] = ['barrel', 'crate', 'barricade', 'tent'];
  for (let i = 0; i < 32; i++) {
    const px = (rng() - 0.5) * (mapHalfW * 1.65);
    const pz = mapMinZ + 20 + rng() * (mapMaxZ - mapMinZ - 32);
    if (Math.abs(pz - gateZ) < 5.5 && Math.abs(px) < wallMaxX + 2) continue;
    if (Math.hypot(px - startingBase.x, pz - startingBase.z) < 13) continue;
    if (pubs.some((p) => Math.hypot(px - p.x, pz - p.z) < p.radius + 1.5)) continue;
    addProp(kinds[Math.floor(rng() * kinds.length)], px, pz, rng() * Math.PI * 2);
  }

  // 8. Lighting Braziers & Fire Pits
  const braziers: LevelBrazier[] = [
    // Opening courtyard
    { x: -5.6, z: -2.8, isPit: false, hasLight: true },
    { x: 5.6, z: -2.8, isPit: false, hasLight: true },
    { x: -6.6, z: 8.2, isPit: false, hasLight: true },
    { x: 6.6, z: 8.2, isPit: false, hasLight: true },
    { x: -18.8, z: -1.8, isPit: true, hasLight: true },
    { x: 18.8, z: 6.4, isPit: true, hasLight: true },
    // Starting Base Sanctum beacons
    { x: -8.6, z: startingBase.z - 5.2, isPit: false, hasLight: false },
    { x: 8.6, z: startingBase.z - 5.2, isPit: false, hasLight: false },
    { x: -8.6, z: startingBase.z + 5.2, isPit: false, hasLight: false },
    { x: 8.6, z: startingBase.z + 5.2, isPit: false, hasLight: false },
    // Pub hearths
    ...pubs.map((p) => ({ x: p.x + 2.8, z: p.z - 2.2, isPit: false, hasLight: false })),
    // Monster camp pyres
    ...camps
      .filter((c) => c.groupKind === 'monster_group')
      .map((c) => ({ x: c.x, z: c.z + 2.8, isPit: true, hasLight: false })),
  ];

  return {
    seed: safeSeed,
    name: `${theme.name} #${safeSeed % 997}`,
    theme,
    mapHalfW,
    mapMinZ,
    mapMaxZ,
    gateZ,
    gateHalfOpening,
    wallMaxX,
    startingBase,
    roads,
    walls,
    pubs,
    camps,
    scatteredMonsters,
    props,
    braziers,
  };
}
