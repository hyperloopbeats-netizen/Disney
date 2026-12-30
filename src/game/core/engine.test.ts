import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOG_BONUSES,
  CATALOG_UPGRADES,
  CATALOG_WEAPONS,
  TOTAL_CATALOG_COUNT,
} from './catalog';
import {
  verifyCheckpointTamper,
  verifyFeedbackBudgetAndDeterminism,
  verifyFormationAndAnatomy,
  verifyShieldWallGuardAndWedgeFlank,
} from './harnesses';
import { bankMatchResult, fitInventory, SALVAGE_VALUE } from './banking';
import { buildKeyTranslation, displayKey, KEY_ACTIONS, rebind, translateKey } from './keyBindings';
import { LedgerKernel, sha256Hex } from './ledger';
import { createDefaultSave } from './storage';
import { BreachLedgerSimulation } from './simulation';
import { STORY_ACTS } from './storyline';
import {
  CombatStance,
  CommanderClassId,
  FormationShape,
  LootItem,
  LootRarity,
  SquadArchetypeId,
  TeamId,
} from './types';

test('FIPS 180-4 SHA-256 matches known test vector', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

test('Harness 1: VerifyCheckpointTamper passes', () => {
  const res = verifyCheckpointTamper();
  assert.equal(res.passed, true, res.detail);
});

test('Harness 2: VerifyShieldWallGuardAndWedgeFlank passes', () => {
  const res = verifyShieldWallGuardAndWedgeFlank();
  assert.equal(res.passed, true, res.detail);
});

test('Harness 3: VerifyFeedbackBudgetAndDeterminism passes', () => {
  const res = verifyFeedbackBudgetAndDeterminism();
  assert.equal(res.passed, true, res.detail);
});

test('Harness 4: VerifyFormationAndAnatomy passes', () => {
  const res = verifyFormationAndAnatomy();
  assert.equal(res.passed, true, res.detail);
});

test('Simulation survives idle opening ticks and advances cleanly on combat orders', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: ['aegis_rebound', 'ashen_wedge'],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
  });

  sim.startGame();
  assert.equal(sim.phase, 'playing');

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  };

  for (let i = 0; i < 180; i++) {
    sim.step(1 / 60, idle);
  }
  assert.equal(sim.phase, 'playing', 'Commander must survive first 3 seconds without input');
  assert.ok(sim.commander.hp > 0);

  // Shift formations & stances
  sim.setFormation(FormationShape.Wedge);
  sim.setStance(CombatStance.Charging);
  const snapWedge = sim.getHudSnapshot();
  assert.equal(snapWedge.activeFormation, FormationShape.Wedge);
  assert.equal(snapWedge.activeStance, CombatStance.Charging);

  // Advance toward outer gate & cast Volley + Slam
  const forward = { ...idle, moveZ: -1, wantVolley: true, wantSlam: true };
  for (let i = 0; i < 240; i++) {
    sim.step(1 / 60, {
      ...forward,
      wantVolley: i === 0,
      wantSlam: i === 15,
      wantCleave: i % 35 === 0,
    });
  }
  assert.ok(sim.gateHp < sim.gateMaxHp || sim.kills > 0 || sim.commander.z < 11.5);

  // Clean rematch reset leaks nothing
  sim.reset(true);
  assert.equal(sim.tick, 0);
  assert.equal(sim.kills, 0);
  assert.equal(sim.feedback.count, 0);
  assert.equal(sim.lootDrops.length, 0);
  assert.equal(sim.gateHp, sim.gateMaxHp);
});

test('10x open map spawns 5 legions, permits flank bypass, and heals wounded troops at pubs', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
  });
  sim.startGame();

  const snap = sim.getHudSnapshot();
  assert.equal(snap.legionsTotal, 30, 'Should spawn 30 enemy legion groups');
  assert.equal(snap.monsterGroupsTotal, 10, 'Should spawn 10 large monster groups');
  assert.equal(snap.scatteredTotal, 100, 'Should spawn 100 scattered monsters');
  assert.ok(snap.pubs.length >= 3, 'Should provide at least 3 Recharge Pubs/Homes');
  assert.ok(snap.startingBase && snap.startingBase.radius > 0, 'Should include Starting Base Sanctum');

  // Verify wounded friendly soldier organically transitions recharge -> resting -> heals & rejoins
  const ally = sim.soldiers.find((s) => s.team === TeamId.IronDawn && s.state.isAlive);
  assert.ok(ally, 'Should have at least one alive allied soldier');
  const pub = snap.pubs[0];
  ally.hp = ally.maxHp * 0.25;
  ally.x = pub.x + 2;
  ally.z = pub.z + 2;

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  };
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idle);
  assert.ok(
    ally.behavior === 'recharge' || ally.behavior === 'resting',
    `Expected wounded soldier to enter recharge/resting, got ${ally.behavior}`,
  );
  assert.ok(ally.hp > ally.maxHp * 0.25, 'Expected soldier HP to regenerate inside pub hearth');

  // Verify open flank bypass beyond curtain wall |x| > 32
  sim.commander.x = 46;
  sim.commander.z = -5.5;
  for (let i = 0; i < 45; i++) sim.step(1 / 60, { ...idle, moveZ: -1 });
  assert.ok(sim.commander.z < -7.5, `Commander should walk north past curtain wall on open east flank, z=${sim.commander.z}`);
});

test('Procedural level generator is deterministic and spawns biomes, destructibles, and varied AI', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    levelSeed: 101,
  });
  const snapA = sim.getHudSnapshot();
  assert.ok(snapA.destructiblesTotal >= 20, 'Should generate destructible props');
  assert.ok(snapA.biomeName.length > 0, 'Should assign a biome theme');

  const hasArcher = sim.soldiers.some((s) => s.archetype === 'archer' && s.stationary);
  const hasMortar = sim.soldiers.some((s) => s.archetype === 'mortar' && s.stationary);
  const hasSwarmer = sim.soldiers.some((s) => s.archetype === 'swarmer');
  const hasBrute = sim.soldiers.some((s) => s.archetype === 'brute');
  assert.ok(hasArcher && hasMortar && hasSwarmer && hasBrute, 'Should spawn smart AI varieties');

  sim.loadNewLevel(203, true);
  const snapB = sim.getHudSnapshot();
  assert.notEqual(snapB.levelName, snapA.levelName, 'New seed should produce a new level');
  assert.equal(snapB.levelSeed, 203);
});

test('3-phase axe swing launches weaker enemies, shatters props, and upgrades apply live', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    initialScrap: 200,
    levelSeed: 101,
  });
  sim.startGame();

  // Purchase Hero Might + Troop Reinforce upgrades live
  const beforeSquad = sim.getHudSnapshot().squadMax;
  const beforeStr = sim.commander.strength;
  assert.equal(sim.applyUpgrade('hero_might').ok, true);
  assert.equal(sim.applyUpgrade('troop_reinforce').ok, true);
  assert.ok(sim.commander.strength > beforeStr, 'Hero Might should increase strength');
  assert.equal(sim.getHudSnapshot().squadMax, beforeSquad + 2, 'Reinforce should add 2 live soldiers');

  // Place a swarmer directly in front of Commander facing north (-Z) and test 3-phase Breach Slam
  const swarmer = sim.soldiers.find((s) => s.archetype === 'swarmer' && s.team !== TeamId.IronDawn)!;
  swarmer.x = sim.commander.x;
  swarmer.z = sim.commander.z - 2.2;
  swarmer.y = 0;
  swarmer.vy = 0;
  sim.commander.yaw = Math.PI; // -Z
  const startZ = swarmer.z;

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  };

  sim.step(1 / 60, { ...idle, wantSlam: true });
  assert.equal(sim.commander.swingPhase, 'windup', 'Swing should begin in windup phase');

  let sawStrike = false;
  let sawAirborne = false;
  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, idle);
    if ((sim.commander.swingPhase as string) === 'strike') sawStrike = true;
    if (swarmer.y > 0.2 || swarmer.knockdownTimer > 0) sawAirborne = true;
  }
  assert.ok(sawStrike, 'Swing should progress through active strike phase');
  assert.ok(sawAirborne, 'Strong Breach Slam should launch or knock down weaker enemy');
  assert.ok(swarmer.z < startZ - 0.5 || !swarmer.state.isAlive, 'Enemy should be knocked back north');

  // Place destructible barrel inside swing reach and shatter it
  const prop = sim.level.props.find((p) => !p.destroyed)!;
  prop.x = sim.commander.x;
  prop.z = sim.commander.z - 2.0;
  prop.hp = 15;
  sim.skillCd.cleave = 0;
  sim.commander.swingPhase = 'none';
  const scrapBefore = sim.scrap;
  sim.step(1 / 60, { ...idle, wantCleave: true });
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idle);
  assert.equal(prop.destroyed, true, 'Cleave should shatter destructible prop');
  assert.ok(sim.scrap > scrapBefore, 'Destroying prop should grant scrap');
});

test('Immediate formation gap-closing when an allied soldier dies', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
  });
  sim.startGame();
  const initialCount = sim.soldiers.filter((s) => s.team === TeamId.IronDawn && s.state.isAlive).length;
  const ally = sim.soldiers.find((s) => s.team === TeamId.IronDawn && s.state.isAlive)!;
  ally.hp = 1;
  sim.pendingHits.push({
    attackerId: 'enemy_test',
    targetUnitId: ally.state.unitId,
    shard: { x: 0, y: 0, epoch: 1 },
    hitZone: 1,
    channel: 2,
    baseDamage: 500,
    armorPenetration01: 1,
    impulseStrength: 5,
    impulseDir: { x: 0, y: 0, z: 1 },
    tick: sim.tick,
  });
  sim.step(1 / 60, {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  });
  const aliveNow = sim.soldiers.filter((s) => s.team === TeamId.IronDawn && s.state.isAlive).length;
  assert.equal(aliveNow, initialCount - 1);
  assert.equal(sim.squadSlots.filter((sl) => sl !== undefined).length >= aliveNow, true);
});

test('50-item catalog & storyline campaign are wired cleanly into simulation', () => {
  assert.equal(CATALOG_WEAPONS.length, 16);
  assert.equal(CATALOG_BONUSES.length, 17);
  assert.equal(CATALOG_UPGRADES.length, 17);
  assert.equal(TOTAL_CATALOG_COUNT, 50, 'Catalog must contain strictly 50 items');
  assert.equal(STORY_ACTS.length, 5, 'Campaign must contain 5 Acts');

  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    initialScrap: 500,
    levelSeed: 101,
  });
  sim.startGame();

  const baseDmg = sim.commander.strength;
  assert.equal(sim.buyOrEquipWeapon('wpn_breach_axe').ok, true);
  assert.equal(sim.buyBonus('bns_momentum').ok, true);
  assert.equal(sim.buyCatalogUpgrade('upg_hero_might').ok, true);
  assert.equal(sim.catalog.equippedWeaponId, 'wpn_breach_axe');
  assert.ok(sim.commander.strength > baseDmg, 'Weapon + bonus + upgrade should raise strength');

  // Storyline Act selection & dismiss
  sim.selectStoryAct(2);
  assert.equal(sim.story.currentAct, 2);
  sim.dismissActBanner();
  assert.equal(sim.getHudSnapshot().showActBanner, false);
});

test('Charge-swing scales power with hold duration and hits along right-stick direction', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    levelSeed: 101,
  });
  sim.startGame();

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
    chargeHeld: false,
    chargeDirX: 1,
    chargeDirZ: 0,
    chargeRelease: false,
  };

  // Place enemy directly EAST (+X) of commander
  const target = sim.soldiers.find((s) => s.team !== TeamId.IronDawn && s.state.isAlive && !s.stationary)!;
  target.x = sim.commander.x + 2.4;
  target.z = sim.commander.z;
  target.y = 0;
  target.vy = 0;
  const hpBefore = target.hp;
  const xBefore = target.x;

  // Hold charge along +X for 1.1s then release
  for (let i = 0; i < 66; i++) {
    sim.step(1 / 60, { ...idle, chargeHeld: true, chargeDirX: 1, chargeDirZ: 0 });
  }
  assert.ok(sim.charge01 > 0.75, `Expected high charge01 after hold, got ${sim.charge01}`);
  sim.step(1 / 60, { ...idle, chargeHeld: false, chargeDirX: 1, chargeDirZ: 0, chargeRelease: true });
  for (let i = 0; i < 35; i++) sim.step(1 / 60, idle);

  assert.ok(target.hp < hpBefore || !target.state.isAlive, 'Charged east swing should damage enemy to the east');
  assert.ok(target.x > xBefore + 0.5 || !target.state.isAlive, 'Charged east swing should knock enemy eastward');
});

test('Starting Base Sanctum fully recharges hero and revives fallen troops', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    levelSeed: 101,
  });
  sim.startGame();

  // Move commander inside Starting Base, hurt HP/Fury, kill one ally
  const base = sim.level.startingBase;
  sim.commander.x = base.x;
  sim.commander.z = base.z;
  sim.commander.hp = 100;
  sim.commanderFury = 5;
  const fallen = sim.soldiers.find((s) => s.team === TeamId.IronDawn && s.state.isAlive)!;
  const aliveBeforeKill = sim.soldiers.filter((s) => s.team === TeamId.IronDawn && s.state.isAlive).length;
  fallen.state.isAlive = false;
  fallen.hp = 0;

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  };

  for (let i = 0; i < 180; i++) sim.step(1 / 60, idle);
  const aliveAfterBase = sim.soldiers.filter((s) => s.team === TeamId.IronDawn && s.state.isAlive).length;
  assert.equal(sim.inStartingBase, true, 'Commander should be recognized inside Starting Base');
  assert.ok(sim.commander.hp > 350, `Expected Starting Base to recharge hero HP, got ${sim.commander.hp}`);
  assert.ok(sim.commanderFury > 60, `Expected Starting Base to recharge Fury, got ${sim.commanderFury}`);
  assert.ok(aliveAfterBase >= aliveBeforeKill, `Starting Base should replace fallen troops (${aliveAfterBase} < ${aliveBeforeKill})`);
});

test('Post-kill restore orbs restore hero HP, unit HP, or unit count', () => {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    levelSeed: 101,
  });
  sim.startGame();

  sim.commander.hp = 200;
  sim.restoreOrbs.push({
    id: 991,
    kind: 'hero_heal',
    x: sim.commander.x + 0.5,
    z: sim.commander.z,
    amount: 120,
    age: 0,
    maxAge: 20,
  });

  const ally = sim.soldiers.find((s) => s.team === TeamId.IronDawn && s.state.isAlive)!;
  ally.hp = ally.maxHp * 0.4;
  sim.restoreOrbs.push({
    id: 992,
    kind: 'unit_heal',
    x: sim.commander.x - 0.5,
    z: sim.commander.z,
    amount: 0.5,
    age: 0,
    maxAge: 20,
  });

  const idle = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    hasAim: false,
    wantCleave: false,
    wantSlam: false,
    wantRally: false,
    wantVolley: false,
    wantDodge: false,
    wantBraceHeld: false,
  };
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idle);

  assert.ok(sim.commander.hp > 200, 'Hero heal orb should restore commander HP');
  assert.ok(ally.hp > ally.maxHp * 0.4, 'Unit heal orb should restore squad HP');
});

test('Match rewards bank once as plain totals, not on every victory-screen tick', () => {
  const save = createDefaultSave();
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    initialScrap: save.scrap,
    levelSeed: 101,
  });
  sim.reset(true);
  sim.scrap += 320; // pretend the match earned 320 Scrap
  const snap = { ...sim.getHudSnapshot(), phase: 'victory' as const };

  const banked = bankMatchResult(save, snap, []).save;
  assert.equal(banked.scrap, save.scrap + 320);
  assert.equal(banked.highestRift, Math.max(save.highestRift, 2));

  // Banking the same finished match again must not add anything.
  const again = bankMatchResult(banked, snap, []).save;
  assert.equal(again.scrap, banked.scrap);
});

function botMatch(seconds: number): BreachLedgerSimulation {
  const sim = new BreachLedgerSimulation({
    playerTeam: TeamId.IronDawn,
    commanderClass: CommanderClassId.BastionWarden,
    squadArchetype: SquadArchetypeId.Shieldbearers,
    equippedAspects: [],
    equippedGear: {},
    riftTier: 1,
    lowGoreMode: false,
    bestScore: 0,
    levelSeed: 101,
  });
  sim.reset(true);
  for (let f = 0; f < seconds * 60 && sim.phase === 'playing'; f++) {
    const c = sim.commander;
    let best: { x: number; z: number } | null = null;
    let bd = Infinity;
    for (const e of sim.soldiers) {
      if (e.team === TeamId.IronDawn || !e.state.isAlive) continue;
      const d = Math.hypot(e.x - c.x, e.z - c.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    const mx = best && bd > 2.2 ? (best.x - c.x) / bd : 0;
    const mz = best && bd > 2.2 ? (best.z - c.z) / bd : 0;
    sim.step(1 / 60, {
      moveX: mx,
      moveZ: mz,
      aimX: best?.x ?? 0,
      aimZ: best?.z ?? 0,
      hasAim: Boolean(best),
      wantCleave: f % 20 === 0,
      wantSlam: f % 300 === 0,
      wantRally: false,
      wantVolley: f % 600 === 0,
      wantDodge: false,
      wantBraceHeld: false,
    });
  }
  return sim;
}

test('Same seed and same inputs play out the same match', () => {
  const a = botMatch(20);
  const b = botMatch(20);
  assert.ok(a.kills > 0, 'the bot should land kills in 20 seconds');
  assert.equal(a.kills, b.kills);
  assert.equal(a.ledger.headHash, b.ledger.headHash);
  assert.equal(a.scrap, b.scrap);
});

test('A ledger checkpoint still verifies after later kills', () => {
  const sim = botMatch(0);
  const head = sim.ledger.headHash;
  const payload = JSON.stringify({ scrap: sim.scrap });
  const digest = LedgerKernel.digestFor(head, payload);
  const later = botMatch(20);
  assert.notEqual(later.ledger.headHash, head, 'kills should move the chain head');
  assert.ok(LedgerKernel.verifyFor(head, payload, digest));
  assert.ok(!LedgerKernel.verifyFor(head, payload.replace(/\d+/, '999999'), digest));
});

test('Rebinding a key swaps with the action that used it', () => {
  const b = rebind({}, 'cleave', 'KeyE');
  const map = buildKeyTranslation(b);
  assert.equal(translateKey(map, 'KeyE'), 'KeyQ'); // E now cleaves
  assert.equal(translateKey(map, 'KeyQ'), 'KeyE'); // Q took over Breach Slam
  assert.equal(translateKey(map, 'Enter'), 'Enter');
  assert.equal(displayKey(b, 'Q'), 'E');
});

test('A full inventory salvages the weakest items for Scrap and keeps equipped ones', () => {
  const save = createDefaultSave();
  const equipped = Object.values(save.equippedGear)[0]!;
  const filler: LootItem[] = Array.from({ length: 45 }, (_, i) => ({
    ...equipped,
    id: `filler_${i}`,
    rarity: LootRarity.Common,
    power: i,
  }));
  const fit = fitInventory([...filler, equipped], new Set([equipped.id]));
  assert.equal(fit.inventory.length, 40);
  assert.ok(fit.inventory.some((it) => it.id === equipped.id));
  assert.equal(fit.salvaged.length, 6);
  assert.equal(fit.salvagedScrap, 6 * SALVAGE_VALUE[LootRarity.Common]);
});

test('Every action has its own default key, including the orders menu', () => {
  const codes = KEY_ACTIONS.map((a) => a.defaultCode);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(KEY_ACTIONS.some((a) => a.id === 'orders' && a.defaultCode === 'KeyG'));
});
