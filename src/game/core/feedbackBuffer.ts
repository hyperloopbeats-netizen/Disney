// Bounded FIFO ring-buffer for combat impact events drained in capped per-frame batches.

import {
  AnatomyHitZone,
  CqcResolution,
  DamageChannel,
  HitPacket,
  ImpactFeedbackEvent,
  ImpactSurfaceKind,
  ShardId,
  TeamId,
  Vec3,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class ImpactFeedbackBuffer {
  private readonly _queue: ImpactFeedbackEvent[] = [];
  private _head = 0;
  private readonly _maxCapacity: number;

  constructor(maxCapacity = 512) {
    this._maxCapacity = Math.max(32, maxCapacity);
  }

  public get count(): number {
    return this._queue.length - this._head;
  }

  public clear(): void {
    this._queue.length = 0;
    this._head = 0;
  }

  public record(
    res: CqcResolution,
    packet: HitPacket,
    shard: ShardId,
    worldPos: Vec3,
    attackerPos: Vec3,
    defenderTeam: TeamId,
    tick: number,
  ): void {
    if (this.count >= this._maxCapacity) {
      // Drop oldest under extreme melee storm to protect frame budget
      this._head++;
      this.compactIfNeeded();
    }

    let ix = worldPos.x - attackerPos.x;
    let iy = worldPos.y - attackerPos.y;
    let iz = worldPos.z - attackerPos.z;
    const lenSq = ix * ix + iy * iy + iz * iz;
    if (lenSq < 0.0001) {
      const pLenSq =
        packet.impulseDir.x * packet.impulseDir.x +
        packet.impulseDir.y * packet.impulseDir.y +
        packet.impulseDir.z * packet.impulseDir.z;
      if (pLenSq > 0.0001) {
        const inv = 1 / Math.sqrt(pLenSq);
        ix = packet.impulseDir.x * inv;
        iy = packet.impulseDir.y * inv;
        iz = packet.impulseDir.z * inv;
      } else {
        ix = 0;
        iy = 0;
        iz = -1;
      }
    } else {
      const inv = 1 / Math.sqrt(lenSq);
      ix *= inv;
      iy *= inv;
      iz *= inv;
    }

    let nx = -ix;
    let ny = Math.max(0.15, -iy + 0.25);
    let nz = -iz;
    const nInv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx *= nInv;
    ny *= nInv;
    nz *= nInv;

    const surface =
      packet.channel === DamageChannel.Siege
        ? ImpactSurfaceKind.SiegeStone
        : res.wasGuarded
          ? ImpactSurfaceKind.ShieldSteel
          : res.zone === AnatomyHitZone.Head || res.zone === AnatomyHitZone.Legs
            ? ImpactSurfaceKind.Flesh
            : ImpactSurfaceKind.ArmorPlate;

    const intensity01 = clamp(
      (res.finalPartDamage + res.guardAbsorbed * 0.5) / 28 + (res.detachedPart ? 0.55 : 0),
      0.2,
      1.5,
    );

    this._queue.push({
      shard,
      victimTeam: defenderTeam,
      worldPos: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
      normal: { x: nx, y: ny, z: nz },
      incomingDir: { x: ix, y: iy, z: iz },
      surface,
      wasGuarded: res.wasGuarded,
      detachedPart: res.detachedPart,
      triggeredStagger: res.triggeredStagger,
      intensity01,
      tick,
    });
  }

  public drainBatch(maxCount: number, sink: ImpactFeedbackEvent[]): number {
    let drained = 0;
    while (drained < maxCount && this._head < this._queue.length) {
      sink.push(this._queue[this._head++]);
      drained++;
    }
    this.compactIfNeeded();
    return drained;
  }

  private compactIfNeeded(): void {
    if (this._head >= this._queue.length) {
      this._queue.length = 0;
      this._head = 0;
    } else if (this._head > 128 && this._head * 2 >= this._queue.length) {
      this._queue.splice(0, this._head);
      this._head = 0;
    }
  }
}
