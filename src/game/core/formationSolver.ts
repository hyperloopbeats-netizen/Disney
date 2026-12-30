// Dynamic Formation Role Solver supporting ShieldWall, Wedge, Crescent, and Ring.

import {
  CombatStance,
  FormationRole,
  FormationShape,
  FormationSlotAssignment,
  FormationSolveOptions,
} from './types';

export class FormationRoleSolver {
  public static solve(
    options: FormationSolveOptions,
    output: FormationSlotAssignment[] = [],
  ): FormationSlotAssignment[] {
    output.length = 0;
    const n = Math.max(0, Math.floor(options.headcount));
    if (n === 0) return output;

    const quotas = FormationRoleSolver.computeRoleQuotas(options);
    const spacing = Math.max(0.8, options.spacingMeters ?? 1.65);
    const depth = Math.max(1.0, options.rowDepthMeters ?? 1.85);
    const enemyWidth = options.enemyFrontWidthMeters ?? 8.0;

    const roles = new Array<FormationRole>(n).fill(FormationRole.Frontliner);
    FormationRoleSolver.assignRoles(
      n,
      quotas.front,
      quotas.flank,
      quotas.support,
      options.formation,
      roles,
    );

    let frontIdx = 0;
    let supportIdx = 0;
    let flankL = 0;
    let flankR = 0;

    for (let i = 0; i < n; i++) {
      const role = roles[i];
      let ox = 0;
      let oz = 0;
      let yawTrim = 0;
      let guardScale = 1;
      let reachBonus = 0;
      let flankPriority = 0;

      if (options.formation === FormationShape.Ring) {
        const angle = (i / n) * Math.PI * 2;
        const radius =
          role === FormationRole.ReachSupport
            ? Math.max(1.8, (n * spacing) / (Math.PI * 2.8))
            : Math.max(2.6, (n * spacing) / (Math.PI * 1.9));
        ox = Math.sin(angle) * radius;
        oz = Math.cos(angle) * radius;
        yawTrim = angle;
        guardScale = role === FormationRole.Frontliner ? 1.18 : 0.92;
        reachBonus = role === FormationRole.ReachSupport ? 1.05 : 0;
        flankPriority = role === FormationRole.Flanker ? 0.55 : 0.25;
      } else if (options.formation === FormationShape.Crescent) {
        const cols = Math.max(1, n);
        const t = cols === 1 ? 0 : (i / (cols - 1)) * 2 - 1; // -1..1
        const arcSpan = Math.min(Math.PI * 0.68, 0.35 + n * 0.08);
        const theta = t * arcSpan;
        const radius = Math.max(4.0, (n * spacing) / 3.0);
        const depthTier = role === FormationRole.ReachSupport ? 1.4 : 0;
        ox = Math.sin(theta) * (radius - depthTier);
        oz = (1 - Math.cos(theta)) * radius * 0.95 - depthTier * 0.9;
        yawTrim = -theta * 0.65;
        guardScale = role === FormationRole.Frontliner ? 1.1 : 0.85;
        reachBonus = role === FormationRole.ReachSupport ? 1.1 : 0.1;
        flankPriority = role === FormationRole.Flanker ? 0.95 : 0.3;
      } else if (role === FormationRole.Flanker) {
        const left = flankL <= flankR;
        const wingRank = left ? flankL++ : flankR++;
        const sign = left ? -1 : 1;
        const spread = Math.max(spacing * 1.45, enemyWidth * 0.55);
        ox = sign * (spread + wingRank * spacing * 0.85);
        oz =
          options.formation === FormationShape.Wedge
            ? -depth * (0.65 + wingRank * 0.45)
            : depth * (0.25 - wingRank * 0.35);
        yawTrim = sign * (options.stance === CombatStance.Charging ? -0.18 : 0.42);
        guardScale = 0.72;
        reachBonus = 0.15;
        flankPriority = 0.9;
      } else if (role === FormationRole.ReachSupport) {
        const cols = Math.max(1, Math.min(quotas.front, 8));
        const col = supportIdx % cols;
        const extra = Math.floor(supportIdx++ / cols);
        ox = (col - (cols - 1) * 0.5) * (spacing * 1.08);
        oz = -(depth * (1.0 + extra * 0.85));
        if (options.formation === FormationShape.Wedge) oz -= Math.abs(ox) * 0.25;
        guardScale = 0.8;
        reachBonus = 1.15;
        flankPriority = 0.15;
      } else {
        const cols = Math.max(1, quotas.front);
        const col = frontIdx % cols;
        const subRank = Math.floor(frontIdx++ / cols);
        const s = options.formation === FormationShape.ShieldWall ? spacing * 0.88 : spacing;
        ox = (col - (cols - 1) * 0.5) * s;
        oz =
          options.formation === FormationShape.Wedge
            ? -Math.abs(ox) * 0.55 - subRank * depth
            : subRank * -(options.formation === FormationShape.ShieldWall ? depth * 0.75 : depth);
        guardScale = options.formation === FormationShape.ShieldWall ? 1.25 : 1.0;
        flankPriority = 0.35;
      }

      output.push({
        slotIndex: i,
        role,
        localOffset: { x: ox, y: 0, z: oz },
        yawTrimRad: yawTrim,
        guardArcScale: guardScale,
        reachBonusMeters: reachBonus,
        flankPriority01: flankPriority,
      });
    }

    return output;
  }

  private static computeRoleQuotas(opts: FormationSolveOptions): {
    front: number;
    flank: number;
    support: number;
  } {
    const n = Math.floor(opts.headcount);
    if (n <= 3) return { front: n, flank: 0, support: 0 };

    let fR = 0.46;
    let flR = 0.28;
    let sR = 0.26;
    if (opts.formation === FormationShape.ShieldWall) {
      fR = 0.58;
      flR = 0.08;
      sR = 0.34;
    } else if (opts.formation === FormationShape.Wedge) {
      fR = 0.48;
      flR = 0.34;
      sR = 0.18;
    } else if (opts.formation === FormationShape.Crescent) {
      fR = 0.42;
      flR = 0.38;
      sR = 0.2;
    } else if (opts.formation === FormationShape.Ring) {
      fR = 0.62;
      flR = 0.08;
      sR = 0.3;
    }

    if (opts.stance === CombatStance.Braced) {
      fR += 0.1;
      flR -= 0.12;
      sR += 0.02;
    } else if (opts.stance === CombatStance.Charging) {
      flR += 0.08;
      sR -= 0.08;
    }

    const morale = opts.morale01 ?? 1.0;
    if (morale < 0.45) {
      const shift = (0.45 - morale) * 0.45;
      flR = Math.max(0, flR - shift);
      fR += shift * 0.7;
      sR += shift * 0.3;
    }

    if (!(opts.hasEnemyContact ?? false) || n < 6) {
      flR *= 0.25;
    }

    const sum = Math.max(0.001, fR + flR + sR);
    const front = Math.max(1, Math.round(n * (fR / sum)));
    let flank = n >= 6 ? Math.max(0, Math.round(n * (flR / sum))) : 0;
    if (front + flank > n) flank = Math.max(0, n - front);
    const support = Math.max(0, n - front - flank);
    return { front, flank, support };
  }

  private static assignRoles(
    n: number,
    frontTarget: number,
    flankTarget: number,
    supportTarget: number,
    shape: FormationShape,
    roles: FormationRole[],
  ): void {
    roles.fill(FormationRole.Frontliner);
    let assignedFlank = 0;
    let assignedSupport = 0;

    if (shape !== FormationShape.Wedge) {
      for (let step = 0; step < n && assignedFlank < flankTarget; step++) {
        const idx = step % 2 === 0 ? n - 1 - Math.floor(step / 2) : Math.floor(step / 2);
        if (idx >= 0 && idx < n && roles[idx] === FormationRole.Frontliner) {
          roles[idx] = FormationRole.Flanker;
          assignedFlank++;
        }
      }
    } else {
      for (let i = n - 1; i >= 0 && assignedFlank < flankTarget; i--) {
        if (roles[i] === FormationRole.Frontliner) {
          roles[i] = FormationRole.Flanker;
          assignedFlank++;
        }
      }
    }

    let fCount = 0;
    for (let i = 0; i < n; i++) {
      if (roles[i] === FormationRole.Frontliner && ++fCount > frontTarget && assignedSupport < supportTarget) {
        roles[i] = FormationRole.ReachSupport;
        assignedSupport++;
      }
    }
  }
}
