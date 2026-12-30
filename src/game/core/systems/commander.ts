// The player's commander: movement, dodge, swings, slams and knockback physics.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { AnatomyCqcMap } from '../anatomy';
import { computeCatalogStats } from '../catalog';
import { getAspectById, getCommanderClass, getSquadArchetype } from '../content';
import { CombatStance, DamageChannel, HitZone } from '../types';
import { computeUpgradeBonuses } from '../upgrades';
import { GRAVITY, clamp, lerpAngle } from '../mathUtils';
import type { BreachLedgerSimulation, SimSoldier, SimInputState } from '../simulation';

export function applyKnockbackPhysics(sim: BreachLedgerSimulation, u: SimSoldier, dt: number): boolean {
  let displaced = false;

  // Horizontal momentum slide + flying collision with destructible props!
  if (Math.abs(u.knockVx) > 0.08 || Math.abs(u.knockVz) > 0.08) {
    const prevZ = u.z;
    const nextX = u.x + u.knockVx * dt;
    const nextZ = u.z + u.knockVz * dt;
    const speed = Math.hypot(u.knockVx, u.knockVz);

    // Flying body slams into destructible crates/barrels/barricades and shatters them!
    if (speed > 4.2 && u !== sim.commander) {
      for (const p of sim.level.props) {
        if (p.destroyed) continue;
        if (Math.hypot(nextX - p.x, nextZ - p.z) < p.radius + 0.9) {
          sim.damageProp(p, speed * 9.5, u.x, u.z);
        }
      }
    }

    const [cx, cz] = sim.clampToLevel(nextX, nextZ, prevZ, u.archetype === 'boss' ? 1.4 : 0.55);
    u.x = cx;
    u.z = cz;
    const drag = u.y > 0.05 ? 2.4 : 7.5;
    const damp = Math.exp(-drag * dt);
    u.knockVx *= damp;
    u.knockVz *= damp;
    displaced = true;
  } else {
    u.knockVx = 0;
    u.knockVz = 0;
  }

  // Airborne vertical trajectory (launches & ground bounce!)
  if (u.y > 0 || u.vy !== 0) {
    u.vy -= GRAVITY * dt;
    u.y += u.vy * dt;
    if (u.y <= 0) {
      u.y = 0;
      if (Math.abs(u.vy) > 4.8) {
        // Ground slam bounce + dust/sparks!
        u.vy = -u.vy * 0.28;
        sim.spawnRing(u.x, u.z, 1.8, '#d6c7b2', 0.28);
        sim.trauma = Math.min(1, sim.trauma + 0.08);
      } else {
        u.vy = 0;
      }
    }
    displaced = true;
  }

  if (u.knockdownTimer > 0) {
    u.knockdownTimer = Math.max(0, u.knockdownTimer - dt);
  }

  return displaced;
}

export function findSoftTarget(sim: BreachLedgerSimulation, cmd: SimSoldier, range: number): SimSoldier | null {
  const fx = Math.sin(cmd.yaw);
  const fz = Math.cos(cmd.yaw);
  let best: SimSoldier | null = null;
  let bestScore = Infinity;

  for (const s of sim.soldiers) {
    if (s.team === cmd.team || !s.state.isAlive) continue;
    const dx = s.x - cmd.x;
    const dz = s.z - cmd.z;
    const d = Math.hypot(dx, dz);
    if (d > range + 3.2) continue;
    const dot = d > 0.01 ? (dx / d) * fx + (dz / d) * fz : 1;
    if (dot < -0.25 && d > 2.6) continue;
    const score = d - dot * 1.4;
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

export function updateCommander(sim: BreachLedgerSimulation, dt: number, input: SimInputState): void {
  const cmd = sim.commander;
  const upg = computeUpgradeBonuses(sim.upgrades, sim.heroLevel);
  const cat = computeCatalogStats(sim.catalog, sim.heroLevel);

  cmd.hitFlash = Math.max(0, cmd.hitFlash - dt * 5.0);
  cmd.stagger = Math.max(0, cmd.stagger - dt);

  // Apply physical knockback/airborne momentum on Commander too
  sim.applyKnockbackPhysics(cmd, dt);

  // Right thumbstick charge-swing aim & hold duration buildup!
  const hasChargeDir =
    typeof input.chargeDirX === 'number' &&
    typeof input.chargeDirZ === 'number' &&
    Math.hypot(input.chargeDirX, input.chargeDirZ) > 0.08;
  if (hasChargeDir) {
    const dl = Math.hypot(input.chargeDirX!, input.chargeDirZ!);
    sim.chargeDirX = input.chargeDirX! / dl;
    sim.chargeDirZ = input.chargeDirZ! / dl;
  }

  if (input.chargeHeld && cmd.knockdownTimer <= 0 && cmd.stagger <= 0) {
    sim.isCharging = true;
    sim.charge01 = clamp(sim.charge01 + dt * 0.78 * cat.chargeSpeedMult, 0, 1);
    if (hasChargeDir) {
      cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(sim.chargeDirX, sim.chargeDirZ), dt * 22);
    }
  } else if (input.chargeRelease && sim.isCharging) {
    // Release charged directional hit strictly along chargeDir!
    const releasedCharge = sim.charge01;
    sim.isCharging = false;
    sim.charge01 = 0;
    if (cmd.knockdownTimer <= 0 && cmd.stagger <= 0 && (cmd.swingPhase === 'none' || cmd.swingPhase === 'recover')) {
      if (hasChargeDir) {
        cmd.yaw = Math.atan2(sim.chargeDirX, sim.chargeDirZ);
      }
      sim.cmdSwingKind = 'cleave';
      sim.cmdSwingCharge = releasedCharge;
      sim.cmdSwingCombo = releasedCharge >= 0.55 ? 2 : (sim.cmdSwingCombo + 1) % 3;
      cmd.swingCombo = sim.cmdSwingCombo;
      cmd.swingPhase = 'windup';
      cmd.swingTimer = 0;
      cmd.swingDuration = releasedCharge >= 0.55 ? 0.36 : 0.28;
      cmd.swingStrikeDone = false;
      sim.skillCd.cleave = 0.28 / (upg.heroSwingSpeedMult * cat.heroSwingSpeedMult);
      sim.commanderFury = Math.min(sim.commanderMaxFury, sim.commanderFury + 10 + Math.round(releasedCharge * 18));
      sim.audioCues.push({ kind: 'swing', intensity: 0.75 + releasedCharge * 0.25 });
      if (releasedCharge >= 0.6) {
        sim.addCallout(cmd.x, 3.2, cmd.z, `CHARGED ${Math.round(releasedCharge * 100)}%!`, '#fde047');
      }
    }
  } else if (!input.chargeHeld) {
    sim.isCharging = false;
    sim.charge01 = Math.max(0, sim.charge01 - dt * 2.5);
  }

  // Clean Aim Priority: right stick > mouse aim > movement facing
  const hasMove = Math.abs(input.moveX) > 0.08 || Math.abs(input.moveZ) > 0.08;
  if (!sim.isCharging && (cmd.swingPhase === 'none' || cmd.swingPhase === 'windup')) {
    if (input.hasAim) {
      const dx = input.aimX - cmd.x;
      const dz = input.aimZ - cmd.z;
      if (dx * dx + dz * dz > 0.04) {
        cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(dx, dz), dt * 16);
      }
    } else if (hasMove) {
      cmd.yaw = lerpAngle(cmd.yaw, Math.atan2(input.moveX, input.moveZ), dt * 14);
    }
  }

  const anatMods = AnatomyCqcMap.computeModifiers(cmd.state.detached);
  const cls = getCommanderClass(sim.config.commanderClass);
  const rallyHaste = sim.rallyBuffTimer > 0 ? 1.24 + (sim.hasAspect('dawn_trumpet') ? 0.12 : 0) : 1;
  const moveSpeed =
    cls.moveSpeed * upg.heroMoveMult * cat.heroMoveMult * (1 - anatMods.speedPenaltyPerDetach01 * 0.45) * rallyHaste;

  // Dodge roll cancels swing recovery!
  if (input.wantDodge && sim.skillCd.dodge <= 0 && cmd.knockdownTimer <= 0) {
    sim.dodgeTimer = 0.25;
    sim.skillCd.dodge = 1.35;
    cmd.swingPhase = 'none';
    cmd.swingProgress = 0;
    sim.isCharging = false;
    sim.charge01 = 0;
    const mx = hasMove ? input.moveX : Math.sin(cmd.yaw);
    const mz = hasMove ? input.moveZ : Math.cos(cmd.yaw);
    const len = Math.max(0.001, Math.hypot(mx, mz));
    sim.dodgeDirX = mx / len;
    sim.dodgeDirZ = mz / len;
    cmd.yaw = Math.atan2(sim.dodgeDirX, sim.dodgeDirZ);
    sim.audioCues.push({ kind: 'swing', intensity: 0.65 });
  }

  // Movement
  const prevCmdZ = cmd.z;
  if (sim.dodgeTimer > 0) {
    sim.dodgeTimer = Math.max(0, sim.dodgeTimer - dt);
    cmd.x += sim.dodgeDirX * moveSpeed * 2.55 * dt;
    cmd.z += sim.dodgeDirZ * moveSpeed * 2.55 * dt;
    cmd.walkPhase += dt * 16;
  } else if (cmd.stagger <= 0 && cmd.knockdownTimer <= 0) {
    const mLen = Math.hypot(input.moveX, input.moveZ);
    if (mLen > 0.05) {
      const nx = input.moveX / Math.max(1, mLen);
      const nz = input.moveZ / Math.max(1, mLen);
      const braceMult = input.wantBraceHeld ? 0.55 : 1.0;
      const chargeSlow = sim.isCharging ? 0.72 : 1.0;
      const swingSlow = cmd.swingPhase === 'strike' ? 0.45 : cmd.swingPhase === 'windup' ? 0.7 : 1.0;
      cmd.x += nx * moveSpeed * braceMult * swingSlow * chargeSlow * dt;
      cmd.z += nz * moveSpeed * braceMult * swingSlow * chargeSlow * dt;
      cmd.walkPhase += dt * moveSpeed * 1.45;
    }
  }

  const [ncx, ncz] = sim.clampToLevel(cmd.x, cmd.z, prevCmdZ, 0.72);
  cmd.x = ncx;
  cmd.z = ncz;

  // Starting Base Sanctum: FULL RECHARGE for Hero, Fury, Armor, Squad HP & fallen troops!
  const base = sim.level.startingBase;
  const distBase = Math.hypot(cmd.x - base.x, cmd.z - base.z);
  const inBase = distBase <= base.radius;
  sim.inStartingBase = inBase;

  if (inBase) {
    sim.commanderRecharging = true;
    const healRate = 175 * upg.troopHealMult * cat.troopHealMult;
    cmd.hp = Math.min(cmd.maxHp, cmd.hp + dt * healRate);
    sim.commanderFury = Math.min(sim.commanderMaxFury, sim.commanderFury + dt * 42);
    sim.squadMorale01 = 1.0;
    cmd.poise = 0;
    cmd.stagger = 0;
    // Restore detached armor parts rapidly in Base!
    for (let i = 0; i < 50; i++) {
      cmd.state.detached[i] = 0;
      cmd.state.hp[i] = Math.max(cmd.state.hp[i], 140);
    }
    // Heal all nearby troops rapidly
    for (const s of sim.soldiers) {
      if (s.team === sim.config.playerTeam && s.state.isAlive) {
        s.hp = Math.min(s.maxHp, s.hp + dt * 110 * cat.troopHealMult);
        s.stagger = 0;
        s.knockdownTimer = 0;
      }
    }
    // Steadily replace fallen squad members up to full headcount!
    const sqSpec = getSquadArchetype(sim.config.squadArchetype);
    const targetAllies = sqSpec.headcount + upg.troopExtraHeadcount + cat.troopExtraHeadcount;
    const aliveCount = sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive).length;
    if (aliveCount < targetAllies) {
      sim.baseReviveTimer += dt;
      if (sim.baseReviveTimer >= 2.2) {
        sim.baseReviveTimer = 0;
        sim.spawnExtraAllies(1);
        sim.solvePlayerFormation();
        sim.addCallout(base.x, 3.2, base.z, '+1 TROOP RECRUITED', '#86efac');
      }
    } else {
      sim.baseReviveTimer = 0;
    }
    if (sim.tick % 90 === 0 && cmd.hp < cmd.maxHp * 0.99) {
      sim.addCallout(cmd.x, 3.3, cmd.z, 'SANCTUM RECHARGING', '#fde047');
    }
  } else {
    // Secondary Recharge Pubs / Homes
    const nearPub = sim.findNearestPub(cmd.x, cmd.z);
    if (Math.hypot(cmd.x - nearPub.x, cmd.z - nearPub.z) <= nearPub.radius) {
      sim.commanderRecharging = true;
      const healHp = Math.min(cmd.maxHp, cmd.hp + dt * 42 * upg.troopHealMult * cat.troopHealMult);
      if (healHp > cmd.hp && sim.tick % 40 === 0) {
        sim.addCallout(cmd.x, 3.1, cmd.z, `+HEAL (${nearPub.name})`, '#86efac');
      }
      cmd.hp = healHp;
      sim.commanderFury = Math.min(sim.commanderMaxFury, sim.commanderFury + dt * 18);
      sim.squadMorale01 = Math.min(1, sim.squadMorale01 + dt * 0.1);
      if (sim.tick % 60 === 0) {
        for (let i = 0; i < 50; i++) {
          if (cmd.state.detached[i]) {
            cmd.state.detached[i] = 0;
            cmd.state.hp[i] = Math.max(cmd.state.hp[i], 85);
            break;
          }
        }
      }
    } else {
      sim.commanderRecharging = false;
    }
  }

  // Smoothly guide squad anchor behind Commander relative to facing
  sim.squadAnchorX += (cmd.x - sim.squadAnchorX) * (1 - Math.exp(-2.4 * dt));
  const desiredAnchorZ =
    sim.activeStance === CombatStance.Charging
      ? cmd.z - 2.2
      : sim.activeStance === CombatStance.Braced
        ? cmd.z + 2.2
        : cmd.z + 3.2;
  sim.squadAnchorZ += (desiredAnchorZ - sim.squadAnchorZ) * (1 - Math.exp(-2.4 * dt));
  sim.squadAnchorZ = clamp(sim.squadAnchorZ, sim.level.mapMinZ + 4, sim.level.mapMaxZ - 2.5);

  // 3-PHASE AXE SWING STATE MACHINE (charge-scaled!)
  if (cmd.swingPhase !== 'none') {
    cmd.swingTimer += dt * upg.heroSwingSpeedMult * cat.heroSwingSpeedMult;
    const p = clamp(cmd.swingTimer / Math.max(0.08, cmd.swingDuration), 0, 1);
    cmd.swingProgress = p;

    if (p < 0.28) {
      cmd.swingPhase = 'windup';
    } else if (p < 0.56) {
      cmd.swingPhase = 'strike';
      if (!cmd.swingStrikeDone) {
        cmd.swingStrikeDone = true;
        const chg = sim.cmdSwingCharge;
        const lunge =
          (sim.cmdSwingKind === 'slam' ? 1.15 : sim.cmdSwingCombo === 2 ? 0.9 : 0.48) + chg * 0.95;
        const [lx, lz] = sim.clampToLevel(
          cmd.x + Math.sin(cmd.yaw) * lunge,
          cmd.z + Math.cos(cmd.yaw) * lunge,
          cmd.z,
          0.72,
        );
        cmd.x = lx;
        cmd.z = lz;

        if (sim.cmdSwingKind === 'slam') {
          const sx = cmd.x + Math.sin(cmd.yaw) * 2.6;
          const sz = cmd.z + Math.cos(cmd.yaw) * 2.6;
          const siegeBonus = sim.hasAspect('siege_catechism') ? 1.45 : 1.0;
          sim.spawnRing(sx, sz, 6.6 + chg * 1.6, '#f97316', 0.55);
          sim.trauma = Math.min(1, sim.trauma + 0.52);
          sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.055);
          sim.audioCues.push({ kind: 'siege', intensity: 1.0 });
          sim.performRadiusAttack(
            sx,
            sz,
            6.2 + chg * 1.4,
            cmd.damage * 2.15 * siegeBonus * (1 + chg * 0.9),
            DamageChannel.Siege,
            72 * cat.sunderMult,
            0.55,
            cmd.strength * 2.0 * (1 + chg * 0.7),
            true,
          );
          sim.lastEventText = 'Breach Slam shatters shields, stone & launches foes!';
        } else {
          const isFinisher = sim.cmdSwingCombo === 2 || chg >= 0.55;
          const chargeDmgScale = 1 + chg * 2.2 * cat.chargeDmgMult;
          const chargeStrScale = 1 + chg * 1.45;
          const reach = Math.max(
            3.0,
            cmd.reach - anatMods.reachPenaltyPerDetachMeters * 0.35 + (isFinisher ? 0.8 : 0) + chg * 1.85,
          );
          const dmg = cmd.damage * (1 - anatMods.damagePenaltyPerDetach01 * 0.3) * (isFinisher ? 1.38 : 1.0) * chargeDmgScale;
          const arc = chg >= 0.65 ? 185 : isFinisher ? 165 : 145;
          const color = chg >= 0.65 ? '#ff3b1f' : isFinisher ? '#ff7b29' : '#ffd06b';
          if (chg >= 0.65) {
            sim.spawnRing(cmd.x + Math.sin(cmd.yaw) * 2.1, cmd.z + Math.cos(cmd.yaw) * 2.1, 5.2, '#ff4d24', 0.44);
            sim.trauma = Math.min(1, sim.trauma + 0.45);
            sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.06);
          }
          sim.performCommanderConeAttack(
            reach,
            arc,
            dmg,
            cmd.channel,
            cmd.poiseDamage * (isFinisher ? 1.55 : 1) * (1 + chg * 1.6),
            0.25 + chg * 0.42,
            color,
            cmd.strength * (isFinisher ? 1.55 : 1.08) * chargeStrScale,
            isFinisher,
          );
        }
        sim.cmdSwingCharge = 0;
      }
    } else if (p < 1.0) {
      cmd.swingPhase = 'recover';
    } else {
      cmd.swingPhase = 'none';
      cmd.swingProgress = 0;
      cmd.swingTimer = 0;
    }
  }

  // Skill Q / LMB: Start 3-Phase Axe Swing (Combo 0 -> 1 -> 2 Finisher!)
  if (
    input.wantCleave &&
    sim.skillCd.cleave <= 0 &&
    cmd.stagger <= 0 &&
    cmd.knockdownTimer <= 0 &&
    (cmd.swingPhase === 'none' || cmd.swingPhase === 'recover')
  ) {
    sim.cmdSwingKind = 'cleave';
    sim.cmdSwingCharge = 0;
    sim.cmdSwingCombo = (sim.cmdSwingCombo + 1) % 3;
    cmd.swingCombo = sim.cmdSwingCombo;
    cmd.swingPhase = 'windup';
    cmd.swingTimer = 0;
    cmd.swingDuration = sim.cmdSwingCombo === 2 ? 0.42 : 0.32;
    cmd.swingStrikeDone = false;
    sim.skillCd.cleave = (sim.cmdSwingCombo === 2 ? 0.46 : 0.34) / (upg.heroSwingSpeedMult * cat.heroSwingSpeedMult);

    if (!input.hasAim) {
      const snap = sim.findSoftTarget(cmd, cmd.reach + 1.8);
      if (snap) {
        cmd.yaw = Math.atan2(snap.x - cmd.x, snap.z - cmd.z);
      }
    }

    sim.commanderFury = Math.min(sim.commanderMaxFury, sim.commanderFury + 10);
    sim.audioCues.push({ kind: 'swing', intensity: sim.cmdSwingCombo === 2 ? 1.0 : 0.85 });
  }

  // Skill E: Breach Slam
  if (input.wantSlam && sim.skillCd.slam <= 0 && sim.commanderFury >= 25 && cmd.knockdownTimer <= 0) {
    sim.skillCd.slam = 4.2;
    sim.commanderFury -= 25;
    sim.cmdSwingKind = 'slam';
    sim.cmdSwingCharge = sim.charge01;
    cmd.swingCombo = 2;
    cmd.swingPhase = 'windup';
    cmd.swingTimer = 0;
    cmd.swingDuration = 0.42;
    cmd.swingStrikeDone = false;
    sim.isCharging = false;
    sim.charge01 = 0;
    if (!input.hasAim) {
      const snap = sim.findSoftTarget(cmd, 6.8);
      if (snap) cmd.yaw = Math.atan2(snap.x - cmd.x, snap.z - cmd.z);
    }
    sim.audioCues.push({ kind: 'swing', intensity: 1.0 });
  }

  // Skill R: Banner Rally
  if (input.wantRally && sim.skillCd.rally <= 0 && sim.commanderFury >= 20) {
    sim.skillCd.rally = 7.5;
    sim.commanderFury -= 20;
    sim.rallyBuffTimer = 5.5;
    const healMult = 1 + (getAspectById('banner_mender')?.statBonus.bannerHealBonus ?? 0) * (sim.hasAspect('banner_mender') ? 1 : 0);
    sim.commander.hp = Math.min(sim.commander.maxHp, sim.commander.hp + 135 * healMult);
    sim.squadMorale01 = Math.min(1, sim.squadMorale01 + 0.35);
    for (const s of sim.soldiers) {
      if (s.team === sim.config.playerTeam && s.state.isAlive) {
        s.hp = Math.min(s.maxHp, s.hp + 60 * healMult);
        s.stagger = 0;
        s.knockdownTimer = 0;
      }
    }
    sim.spawnRing(cmd.x, cmd.z, 9.5, '#eab308', 0.65);
    sim.audioCues.push({ kind: 'rally', intensity: 1.0 });
    sim.addCallout(cmd.x, 3.2, cmd.z, 'RALLY +MORALE', '#fde047');
    sim.lastEventText = 'Banner Rally restores squad morale and vitality.';
  }

  // Skill F: Artillery Volley
  if (input.wantVolley && sim.skillCd.volley <= 0 && sim.commanderFury >= 35) {
    sim.skillCd.volley = 9.0;
    sim.commanderFury -= 35;
    let tx = input.hasAim ? input.aimX : cmd.x + Math.sin(cmd.yaw) * 11;
    let tz = input.hasAim ? input.aimZ : !sim.gateBreached ? sim.level.gateZ : cmd.z - 11;
    tx = clamp(tx, -sim.level.mapHalfW + 4, sim.level.mapHalfW - 4);
    tz = clamp(tz, sim.level.mapMinZ + 4, sim.level.mapMaxZ - 4);
    const dmgBoost = sim.hasAspect('black_powder_sigil') ? 1.3 : 1.0;
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * 2.8;
      const oz = i % 2 === 0 ? 0.8 : -0.8;
      sim.fireProjectile(
        sim.config.playerTeam,
        'boulder',
        cmd.x + ox * 1.4,
        cmd.z + 20,
        tx + ox,
        tz + oz,
        0.95 + i * 0.18,
        76 * dmgBoost,
        cmd.strength * 1.85,
        4.8,
      );
    }
    for (let a = 0; a < 9; a++) {
      const ax = (a - 4) * 1.65;
      const az = ((a % 3) - 1) * 1.9;
      sim.fireProjectile(
        sim.config.playerTeam,
        'bolt',
        tx + ax - 7.5,
        tz + az + 14,
        tx + ax,
        tz + az,
        0.52 + (a % 4) * 0.12,
        28 * dmgBoost,
        cmd.strength * 0.7,
        2.0,
      );
    }
    sim.audioCues.push({ kind: 'siege', intensity: 0.9 });
    sim.lastEventText = 'Trebuchet & flaming arrow battery fires Siege Volley!';
  }
}

export function performCommanderConeAttack(
  sim: BreachLedgerSimulation,
  range: number,
  arcDeg: number,
  damage: number,
  channel: DamageChannel,
  poiseDamage: number,
  armorPen: number,
  color: string,
  attackStrength: number,
  isFinisher: boolean,
): void {
  const cmd = sim.commander;
  sim.cleaves.push({
    id: sim.visualIdCounter++,
    x: cmd.x,
    z: cmd.z,
    yaw: cmd.yaw,
    radius: range,
    arcRad: (arcDeg * Math.PI) / 180,
    color,
    age: 0,
    duration: isFinisher ? 0.32 : 0.24,
  });

  const fx = Math.sin(cmd.yaw);
  const fz = Math.cos(cmd.yaw);
  const cosHalf = Math.cos(((arcDeg * 0.5) * Math.PI) / 180);

  // Hit gate if in front
  if (
    !sim.gateBreached &&
    Math.abs(cmd.z - sim.level.gateZ) < range + 2.0 &&
    Math.abs(cmd.x) < sim.level.gateHalfOpening + 2.4
  ) {
    if (fz < -0.1) {
      sim.damageGate(damage * cmd.siegeMult, cmd.x, sim.level.gateZ);
    }
  }

  // Hit destructible siege props inside swing arc!
  for (const p of sim.level.props) {
    if (p.destroyed) continue;
    const dx = p.x - cmd.x;
    const dz = p.z - cmd.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range + p.radius + 0.4) continue;
    const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
    if (dot < cosHalf - 0.12 && dist > 1.8) continue;
    sim.damageProp(p, damage * (isFinisher ? 1.8 : 1.25), cmd.x, cmd.z);
  }

  let hitCount = 0;
  for (const target of sim.soldiers) {
    if (target.team === cmd.team || !target.state.isAlive) continue;
    const dx = target.x - cmd.x;
    const dz = target.z - cmd.z;
    const dist = Math.hypot(dx, dz);
    const hitRadius = target.archetype === 'boss' ? 2.0 : target.archetype === 'brute' ? 1.4 : 1.05;
    if (dist > range + hitRadius) continue;
    const dot = dist > 0.01 ? (dx / dist) * fx + (dz / dist) * fz : 1;
    if (dot < cosHalf && dist > 1.8) continue;

    sim.alertCamp(target.legionId);
    const inv = 1 / Math.max(0.01, dist);
    sim.pendingHits.push({
      attackerId: cmd.state.unitId,
      targetUnitId: target.state.unitId,
      shard: sim.shard,
      hitZone: target.archetype === 'boss' ? HitZone.Torso : HitZone.Arms,
      channel,
      baseDamage: damage,
      armorPenetration01: armorPen,
      impulseStrength: attackStrength,
      impulseDir: { x: dx * inv * 0.6 + fx * 0.4, y: isFinisher ? 0.65 : 0.25, z: dz * inv * 0.6 + fz * 0.4 },
      tick: sim.tick,
    });
    hitCount++;
  }

  if (hitCount > 0) {
    sim.trauma = Math.min(1, sim.trauma + Math.min(0.36, hitCount * (isFinisher ? 0.12 : 0.07)));
    sim.hitstopTimer = Math.max(sim.hitstopTimer, isFinisher ? 0.048 : hitCount >= 2 ? 0.032 : 0.02);
  }
  void poiseDamage;
}

export function performRadiusAttack(
  sim: BreachLedgerSimulation,
  cx: number,
  cz: number,
  radius: number,
  damage: number,
  channel: DamageChannel,
  _poise: number,
  armorPen: number,
  attackStrength: number,
  launchUp: boolean,
): void {
  if (
    !sim.gateBreached &&
    Math.abs(cz - sim.level.gateZ) < radius + 1.8 &&
    Math.abs(cx) < sim.level.gateHalfOpening + radius
  ) {
    sim.damageGate(damage * 2.2, cx, sim.level.gateZ);
  }

  // Shatter nearby destructible props!
  for (const p of sim.level.props) {
    if (p.destroyed) continue;
    if (Math.hypot(p.x - cx, p.z - cz) <= radius + p.radius) {
      sim.damageProp(p, damage * 2.2, cx, cz);
    }
  }

  for (const target of sim.soldiers) {
    if (target.team === sim.config.playerTeam || !target.state.isAlive) continue;
    const dist = Math.hypot(target.x - cx, target.z - cz);
    if (dist > radius + (target.archetype === 'boss' ? 1.6 : 0.9)) continue;
    sim.alertCamp(target.legionId);
    const inv = 1 / Math.max(0.01, dist);
    sim.pendingHits.push({
      attackerId: sim.commander.state.unitId,
      targetUnitId: target.state.unitId,
      shard: sim.shard,
      hitZone: HitZone.Torso,
      channel,
      baseDamage: damage,
      armorPenetration01: armorPen,
      impulseStrength: attackStrength,
      impulseDir: {
        x: (target.x - cx) * inv,
        y: launchUp ? 0.85 : 0.38,
        z: (target.z - cz) * inv,
      },
      tick: sim.tick,
    });
  }
}
