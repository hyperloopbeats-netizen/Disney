// Squad and enemy AI: targeting, separation, formations, and the boss.
// Split out of simulation.ts; each function takes the simulation as `sim`.

import { AnatomyCqcMap } from '../anatomy';
import { CombatStance, DamageChannel, FlankPressureState, FormationRole, HitZone } from '../types';
import { computeUpgradeBonuses } from '../upgrades';
import { clamp, lerpAngle } from '../mathUtils';
import type { BreachLedgerSimulation, SimSoldier } from '../simulation';

export function updateSoldiers(sim: BreachLedgerSimulation, dt: number, braceHeld: boolean): void {
  const aliveAllies = sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive);
  const aliveEnemies = sim.soldiers.filter((s) => s.team !== sim.config.playerTeam && s.state.isAlive);
  const upg = computeUpgradeBonuses(sim.upgrades, sim.heroLevel);

  let wrapL = 0;
  let wrapR = 0;
  for (const e of aliveEnemies) {
    const dx = e.x - sim.squadAnchorX;
    const dz = e.z - sim.squadAnchorZ;
    if (dx * dx + dz * dz < 14 * 14 && dz > -1.5) {
      if (dx < -2.2) wrapL++;
      else if (dx > 2.2) wrapR++;
    }
  }
  const pressureRaw = clamp((wrapL + wrapR) / Math.max(4, aliveAllies.length * 0.55), 0, 1);
  sim.flankWrapPressure += (pressureRaw - sim.flankWrapPressure) * (1 - Math.exp(-3.0 * dt));
  if (wrapL >= 2 && wrapR >= 2) sim.pressureState = FlankPressureState.Surrounded;
  else if (wrapL >= 2) sim.pressureState = FlankPressureState.WrapLeft;
  else if (wrapR >= 2) sim.pressureState = FlankPressureState.WrapRight;
  else sim.pressureState = FlankPressureState.Clear;

  // Built once per step: nearby-soldier lookups for separation, and the foe
  // list enemies search (previously re-allocated for every enemy each tick).
  sim.soldierGrid.rebuild(sim.soldiers, (o) => o.state.isAlive && !o.removed);
  const enemyFoes = [sim.commander, ...aliveAllies];

  let allyIdx = 0;
  for (const s of sim.soldiers) {
    if (s.removed) continue;
    if (!s.state.isAlive) {
      sim.applyKnockbackPhysics(s, dt);
      s.koTimer += dt;
      if (s.koTimer > 2.6) s.removed = true;
      continue;
    }

    s.hitFlash = Math.max(0, s.hitFlash - dt * 5.0);
    s.stagger = Math.max(0, s.stagger - dt);
    s.attackCd = Math.max(0, s.attackCd - dt);
    sim.applyKnockbackPhysics(s, dt);

    // Multi-phase swing timer decay for soldiers
    if (s.swingPhase !== 'none') {
      s.swingTimer += dt;
      const p = clamp(s.swingTimer / Math.max(0.1, s.swingDuration), 0, 1);
      s.swingProgress = p;
      s.swingPhase = p < 0.3 ? 'windup' : p < 0.62 ? 'strike' : p < 1.0 ? 'recover' : 'none';
      if (p >= 1.0) {
        s.swingProgress = 0;
        s.swingTimer = 0;
      }
    }

    // Skip steering while airborne or knocked down flat!
    if (s.y > 0.1 || s.knockdownTimer > 0) {
      continue;
    }

    if (s.archetype === 'boss') {
      sim.updateBoss(s, dt);
      continue;
    }

    const isAlly = s.team === sim.config.playerTeam;
    // Performance LOD: idle far-away enemy squads & scattered monsters stay alert-ready without heavy per-tick loops
    if (!isAlly && Math.hypot(s.x - sim.commander.x, s.z - sim.commander.z) > 48 && !sim.alertedCamps.has(s.legionId ?? '')) {
      continue;
    }

    const foes = isAlly ? aliveEnemies : enemyFoes;
    let nearestFoe: SimSoldier | null = null;
    let nearestDist = Infinity;
    for (const f of foes) {
      if (!f.state.isAlive) continue;
      const d = Math.hypot(f.x - s.x, f.z - s.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestFoe = f;
      }
    }

    // Large Monster Behemoth AI: telegraphed AoE ground slam!
    if (s.archetype === 'monster' && !isAlly && nearestFoe && nearestDist < 9.5 && s.attackCd <= 0 && s.stagger <= 0) {
      s.attackCd = 4.4;
      sim.telegraphs.push({
        id: sim.visualIdCounter++,
        x: nearestFoe.x,
        z: nearestFoe.z,
        radius: 4.4,
        timer: 0,
        duration: 1.05,
        damage: s.damage * 1.45,
        kind: 'slam',
        sourceTeam: s.team,
      });
      sim.spawnRing(nearestFoe.x, nearestFoe.z, 4.4, '#dc2626', 1.05);
      sim.audioCues.push({ kind: 'bossTelegraph', intensity: 0.7 });
    }

    // Stationary smart AI: Archers & Mortars hold ground, telegraph, and fire lead-targeted shots!
    if (s.stationary && !isAlly) {
      s.behavior = 'stationary';
      s.vx = 0;
      s.vz = 0;
      const campAggro = sim.alertedCamps.has(s.legionId ?? '') || (nearestFoe && nearestDist <= s.reach);
      if (campAggro && nearestFoe && nearestDist <= s.reach + 4 && s.stagger <= 0) {
        const leadX = nearestFoe.x + nearestFoe.vx * 0.45;
        const leadZ = nearestFoe.z + nearestFoe.vz * 0.45;
        s.yaw = lerpAngle(s.yaw, Math.atan2(leadX - s.x, leadZ - s.z), dt * 8);
        s.aimTargetX = leadX;
        s.aimTargetZ = leadZ;

        if (s.telegraphTimer > 0) {
          s.telegraphTimer -= dt;
          if (s.telegraphTimer <= 0) {
            s.swingPhase = 'strike';
            s.swingTimer = 0.16;
            if (s.archetype === 'mortar') {
              s.attackCd = 4.6;
              sim.fireProjectile(s.team, 'mortar', s.x, s.z, leadX, leadZ, 1.45, s.damage, 38, 3.4);
              sim.audioCues.push({ kind: 'siege', intensity: 0.4 });
            } else {
              s.attackCd = 2.4;
              sim.fireProjectile(s.team, 'bolt', s.x, s.z, leadX, leadZ, 0.58, s.damage, 14, 1.4);
              sim.audioCues.push({ kind: 'swing', intensity: 0.25 });
            }
          }
        } else if (s.attackCd <= 0 && nearestDist <= s.reach) {
          s.telegraphDuration = s.archetype === 'mortar' ? 0.85 : 0.48;
          s.telegraphTimer = s.telegraphDuration;
        }
      } else {
        s.telegraphTimer = 0;
      }
      continue;
    }

    const mods = AnatomyCqcMap.computeModifiers(s.state.detached);
    let targetX = s.x;
    let targetZ = s.z;
    let moveSpeed =
      (s.archetype === 'swarmer'
        ? 7.2
        : s.archetype === 'raider'
          ? 5.9
          : s.archetype === 'brute'
            ? 3.7
            : s.archetype === 'pike'
              ? 4.6
              : 4.5) *
      (1 - mods.speedPenaltyPerDetach01 * 0.4);
    if (isAlly) {
      moveSpeed *= upg.troopMoveMult;
      if (sim.rallyBuffTimer > 0) moveSpeed *= 1.18 + (sim.hasAspect('banner_mender') ? 0.12 : 0);
    }

    if (isAlly) {
      const slot = sim.squadSlots[allyIdx++];
      const slotOffsetX = slot ? -slot.localOffset.x : 0;
      const slotOffsetZ = slot ? -slot.localOffset.z : 0;
      const hpRatio = s.hp / Math.max(1, s.maxHp);

      if (s.behavior === 'recharge' || s.behavior === 'resting') {
        const pub = sim.level.pubs.find((p) => p.id === s.rechargePubId) ?? sim.findNearestPub(s.x, s.z);
        s.rechargePubId = pub.id;
        const distPub = Math.hypot(s.x - pub.x, s.z - pub.z);
        if (hpRatio >= 0.96) {
          s.behavior = 'follow';
          s.rechargePubId = undefined;
        } else if (distPub <= pub.radius * 0.72) {
          s.behavior = 'resting';
          s.hp = Math.min(s.maxHp, s.hp + dt * 28 * upg.troopHealMult);
          s.poise = 0;
          s.stagger = 0;
          targetX = pub.x + Math.sin(allyIdx * 1.7) * 2.6;
          targetZ = pub.z + Math.cos(allyIdx * 1.7) * 2.6;
          moveSpeed *= 0.65;
        } else {
          targetX = pub.x;
          targetZ = pub.z;
          moveSpeed *= 1.2;
        }
      } else if (hpRatio < 0.42 && sim.activeStance !== CombatStance.Charging) {
        const pub = sim.findNearestPub(s.x, s.z);
        s.behavior = 'recharge';
        s.rechargePubId = pub.id;
        targetX = pub.x;
        targetZ = pub.z;
        moveSpeed *= 1.15;
      } else {
        const wantEngage =
          sim.activeStance === CombatStance.Charging ||
          (nearestFoe && nearestDist < 10.5 && sim.activeStance !== CombatStance.Braced);

        if (wantEngage && nearestFoe && (sim.gateBreached || Math.abs(s.x) > sim.level.wallMaxX || nearestFoe.z > sim.level.gateZ - 0.5)) {
          s.behavior = 'fight';
          if (s.role === FormationRole.Flanker && nearestDist > 2.4) {
            const side = s.x < nearestFoe.x ? -1 : 1;
            targetX = nearestFoe.x + side * 2.2;
            targetZ = nearestFoe.z - 0.6;
          } else {
            targetX = nearestFoe.x;
            targetZ = nearestFoe.z;
          }
          if (sim.activeStance === CombatStance.Charging) moveSpeed *= 1.25;
        } else if (!sim.gateBreached && s.archetype === 'siege' && aliveEnemies.length < 10) {
          s.behavior = 'fight';
          targetX = clamp(slotOffsetX * 0.5, -3.0, 3.0);
          targetZ = sim.level.gateZ + 1.6;
        } else {
          const formX = sim.squadAnchorX + slotOffsetX;
          const formZ = sim.squadAnchorZ + slotOffsetZ;
          s.behavior = Math.hypot(formX - s.x, formZ - s.z) > 2.4 ? 'follow' : 'form';
          targetX = formX;
          targetZ = formZ;
        }
      }

      if (braceHeld || sim.activeStance === CombatStance.Braced) moveSpeed *= 0.45;
    } else {
      // Smart AI enemy camps with alert propagation
      const camp = sim.level.camps.find((c) => c.id === s.legionId);
      const aggroDist = camp ? camp.aggroRadius : 24;
      const distCmdToHome = Math.hypot(sim.commander.x - s.homeX, sim.commander.z - s.homeZ);
      const campAlerted = s.legionId ? sim.alertedCamps.has(s.legionId) : false;
      const canAggro = campAlerted || (nearestFoe && nearestDist < 18) || distCmdToHome < aggroDist;
      if (canAggro && nearestFoe) {
        s.behavior = 'fight';
        if (s.archetype === 'swarmer' || s.archetype === 'raider') {
          const side = s.x <= nearestFoe.x ? -1 : 1;
          targetX = nearestFoe.x + side * (nearestDist > 2.8 ? 2.8 : 0.3);
          targetZ = nearestFoe.z + (nearestDist > 2.8 ? 1.8 : 0.2);
        } else if (s.archetype === 'pike') {
          const dirX = s.x - nearestFoe.x;
          const dirZ = s.z - nearestFoe.z;
          const dLen = Math.max(0.01, Math.hypot(dirX, dirZ));
          targetX = nearestFoe.x + (dirX / dLen) * 2.9;
          targetZ = nearestFoe.z + (dirZ / dLen) * 2.9;
        } else {
          targetX = nearestFoe.x;
          targetZ = nearestFoe.z;
        }
      } else {
        s.behavior = 'form';
        targetX = s.homeX;
        targetZ = s.homeZ;
        moveSpeed *= 0.65;
      }
    }

    // Soft separation steering scaled for 20% taller units
    let sepX = 0;
    let sepZ = 0;
    const sepRadius = s.archetype === 'brute' ? 2.2 : 1.55;
    // Margin covers soldiers that moved a little since the grid was built sim step.
    sim.soldierGrid.forEachNear(s.x, s.z, sepRadius + 0.5, (other) => {
      if (other === s || !other.state.isAlive) return;
      const dx = s.x - other.x;
      const dz = s.z - other.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.001 && dSq < sepRadius * sepRadius) {
        const d = Math.sqrt(dSq);
        const push = (sepRadius - d) * 2.4;
        sepX += (dx / d) * push;
        sepZ += (dz / d) * push;
      }
    });

    if (s.stagger <= 0) {
      const dx = targetX - s.x;
      const dz = targetZ - s.z;
      const distToTarget = Math.hypot(dx, dz);
      const stopDist = nearestFoe && targetX === nearestFoe.x ? s.reach * 0.72 : 0.35;
      let vx = sepX;
      let vz = sepZ;
      if (distToTarget > stopDist) {
        vx += (dx / distToTarget) * moveSpeed;
        vz += (dz / distToTarget) * moveSpeed;
      }
      const vLen = Math.hypot(vx, vz);
      if (vLen > 0.15) {
        const cap = Math.min(vLen, moveSpeed * 1.25);
        s.vx = (vx / vLen) * cap;
        s.vz = (vz / vLen) * cap;
        s.x += s.vx * dt;
        s.z += s.vz * dt;
        s.walkPhase += dt * cap * 1.9;
      } else {
        s.vx = 0;
        s.vz = 0;
      }

      if (nearestFoe && nearestDist < 9.5) {
        s.yaw = lerpAngle(s.yaw, Math.atan2(nearestFoe.x - s.x, nearestFoe.z - s.z), dt * 12);
      } else if (vLen > 0.4) {
        s.yaw = lerpAngle(s.yaw, Math.atan2(s.vx, s.vz), dt * 10);
      } else if (isAlly) {
        s.yaw = lerpAngle(s.yaw, Math.PI, dt * 6);
      }
    }

    const [nsx, nsz] = sim.clampToLevel(s.x, s.z, s.z - s.vz * dt, s.archetype === 'brute' ? 0.9 : 0.55);
    s.x = nsx;
    s.z = nsz;

    // Brute telegraphed heavy smash cone
    if (s.archetype === 'brute' && s.telegraphTimer > 0) {
      s.telegraphTimer -= dt;
      if (s.telegraphTimer <= 0 && nearestFoe && nearestDist <= s.reach + 1.4) {
        s.attackCd = 2.4;
        s.swingPhase = 'strike';
        s.swingTimer = 0.2;
        const inv = 1 / Math.max(0.01, nearestDist);
        sim.pendingHits.push({
          attackerId: s.state.unitId,
          targetUnitId: nearestFoe.state.unitId,
          shard: sim.shard,
          hitZone: HitZone.Torso,
          channel: DamageChannel.Blunt,
          baseDamage: s.damage,
          armorPenetration01: 0.25,
          impulseStrength: s.strength * 1.45,
          impulseDir: { x: (nearestFoe.x - s.x) * inv, y: 0.55, z: (nearestFoe.z - s.z) * inv },
          tick: sim.tick,
        });
      }
      continue;
    }

    // Melee attacks
    if (s.stagger <= 0 && s.attackCd <= 0) {
      if (
        isAlly &&
        !sim.gateBreached &&
        Math.abs(s.z - sim.level.gateZ) < s.reach + 1.6 &&
        Math.abs(s.x) < sim.level.gateHalfOpening + 2.2
      ) {
        s.attackCd = 1.15;
        s.swingPhase = 'windup';
        s.swingTimer = 0;
        sim.damageGate(s.damage * s.siegeMult, s.x, sim.level.gateZ);
      } else if (nearestFoe && nearestDist <= s.reach + (nearestFoe.archetype === 'boss' ? 1.6 : 0.5)) {
        if (s.archetype === 'brute') {
          s.telegraphTimer = s.telegraphDuration;
          s.telegraphYaw = Math.atan2(nearestFoe.x - s.x, nearestFoe.z - s.z);
          sim.addCallout(s.x, 3.2, s.z, 'SMASH!', '#fb923c');
        } else {
          s.attackCd =
            s.archetype === 'swarmer'
              ? 0.68
              : s.archetype === 'raider'
                ? 0.85
                : s.archetype === 'pike'
                  ? 1.15
                  : 1.05;
          s.swingPhase = 'windup';
          s.swingTimer = 0;
          const inv = 1 / Math.max(0.01, nearestDist);
          sim.pendingHits.push({
            attackerId: s.state.unitId,
            targetUnitId: nearestFoe.state.unitId,
            shard: sim.shard,
            hitZone: HitZone.Torso,
            channel: s.channel,
            baseDamage: s.damage * (1 - mods.damagePenaltyPerDetach01 * 0.35),
            armorPenetration01:
              (s.role === FormationRole.ReachSupport && sim.hasAspect('long_iron') ? 0.35 : 0.12) +
              (isAlly && sim.activeStance === CombatStance.Charging && sim.hasAspect('ashen_wedge') ? 0.22 : 0),
            impulseStrength: s.strength,
            impulseDir: {
              x: (nearestFoe.x - s.x) * inv,
              y: 0.2,
              z: (nearestFoe.z - s.z) * inv,
            },
            tick: sim.tick,
          });
        }
      }
    }
  }
}

export function updateBoss(sim: BreachLedgerSimulation, boss: SimSoldier, dt: number): void {
  const cmd = sim.commander;
  const dx = cmd.x - boss.x;
  const dz = cmd.z - boss.z;
  const dist = Math.hypot(dx, dz);

  if (boss.stagger > 0 || boss.knockdownTimer > 0) {
    boss.telegraphTimer = 0;
    return;
  }

  if (boss.telegraphTimer > 0) {
    boss.telegraphTimer -= dt;
    if (boss.telegraphTimer <= 0) {
      boss.swingPhase = 'strike';
      boss.swingTimer = 0.25;
      boss.attackCd = 2.6;
      sim.trauma = Math.min(1, sim.trauma + 0.48);
      sim.audioCues.push({ kind: 'siege', intensity: 0.95 });
      sim.cleaves.push({
        id: sim.visualIdCounter++,
        x: boss.x,
        z: boss.z,
        yaw: boss.telegraphYaw,
        radius: boss.telegraphRadius,
        arcRad: (130 * Math.PI) / 180,
        color: '#a855f7',
        age: 0,
        duration: 0.32,
      });

      const fx = Math.sin(boss.telegraphYaw);
      const fz = Math.cos(boss.telegraphYaw);
      const targets = [cmd, ...sim.soldiers.filter((s) => s.team === sim.config.playerTeam && s.state.isAlive)];
      for (const t of targets) {
        const tx = t.x - boss.x;
        const tz = t.z - boss.z;
        const td = Math.hypot(tx, tz);
        if (td > boss.telegraphRadius) continue;
        const dot = td > 0.01 ? (tx / td) * fx + (tz / td) * fz : 1;
        if (dot < 0.35 && td > 1.8) continue;
        sim.pendingHits.push({
          attackerId: boss.state.unitId,
          targetUnitId: t.state.unitId,
          shard: sim.shard,
          hitZone: HitZone.Torso,
          channel: DamageChannel.Blunt,
          baseDamage: t === cmd ? boss.damage * 1.35 : boss.damage * 0.9,
          armorPenetration01: 0.28,
          impulseStrength: boss.strength * 1.35,
          impulseDir: { x: fx, y: 0.6, z: fz },
          tick: sim.tick,
        });
      }
    }
    return;
  }

  const distHome = Math.hypot(cmd.x - boss.homeX, cmd.z - boss.homeZ);
  if (distHome > 34 && boss.hp >= boss.maxHp * 0.99 && !sim.alertedCamps.has(boss.legionId ?? '')) {
    boss.behavior = 'form';
    return;
  }

  if (dist > 4.0) {
    const spd = 3.55;
    boss.vx = (dx / dist) * spd;
    boss.vz = (dz / dist) * spd;
    const [bx, bz] = sim.clampToLevel(boss.x + boss.vx * dt, boss.z + boss.vz * dt, boss.z, 1.4);
    boss.x = bx;
    boss.z = bz;
    boss.yaw = lerpAngle(boss.yaw, Math.atan2(dx, dz), dt * 8);
    boss.walkPhase += dt * spd * 1.2;
  } else if (boss.attackCd <= 0) {
    boss.telegraphTimer = boss.telegraphDuration;
    boss.telegraphYaw = Math.atan2(dx, dz);
    sim.audioCues.push({ kind: 'bossTelegraph', intensity: 0.8 });
    sim.addCallout(boss.x, 4.8, boss.z, 'WARDEN CLEAVE!', '#d8b4fe');
  }
}
