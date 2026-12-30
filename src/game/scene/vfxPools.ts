// Pooled InstancedMesh VFX (Three.js equivalent of Godot MultiMesh BloodSplatterPool & SparkBurstPool).

import * as THREE from 'three';
import { ImpactSurfaceKind, TeamId } from '../core/types';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _col = new THREE.Color();
const _euler = new THREE.Euler();

const IRON_BLOOD = new THREE.Color('#780d12');
const ABYSS_ICHOR = new THREE.Color('#5c0f15');
const LOW_GORE = new THREE.Color('#3b404a');
const DRIED_DARK = new THREE.Color('#1d0f12');

interface BloodEntry {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  age: number;
  life: number;
  baseColor: THREE.Color;
  active: boolean;
}

export class BloodSplatterPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly entries: BloodEntry[];
  private cursor = 0;
  public lowGoreMode = false;

  constructor(maxInstances = 280, splatTexture: THREE.Texture) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: splatTexture,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxInstances);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;

    this.entries = new Array(maxInstances);
    for (let i = 0; i < maxInstances; i++) {
      this.entries[i] = {
        x: 0,
        z: 0,
        yaw: 0,
        scale: 0,
        age: 0,
        life: 24,
        baseColor: IRON_BLOOD,
        active: false,
      };
      this.hide(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public spawn(victimTeam: TeamId, x: number, z: number, scaleMeters: number, tick: number): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.entries.length;
    const h = Math.abs(Math.imul(tick, 374761393) ^ Math.imul(idx, 668265263));
    const yaw = ((h & 0xff) / 255) * Math.PI * 2;
    const baseColor = this.lowGoreMode
      ? LOW_GORE
      : victimTeam === TeamId.AbyssalCrown
        ? ABYSS_ICHOR
        : IRON_BLOOD;
    const s = Math.min(2.6, Math.max(0.45, scaleMeters)) * (this.lowGoreMode ? 0.65 : 1);

    this.entries[idx] = {
      x,
      z,
      yaw,
      scale: s,
      age: 0,
      life: 26,
      baseColor,
      active: true,
    };
  }

  public update(dt: number): void {
    let dirty = false;
    let colorDirty = false;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (!e.active) continue;
      e.age += dt;
      if (e.age >= e.life) {
        e.active = false;
        this.hide(i);
        dirty = true;
        continue;
      }
      const lifeRatio = e.age / e.life;
      const fadeScale = lifeRatio > 0.8 ? (1 - lifeRatio) / 0.2 : 1;
      _pos.set(e.x, 0.03 + (i % 7) * 0.002, e.z);
      _euler.set(0, e.yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(e.scale * fadeScale, 1, e.scale * fadeScale);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
      dirty = true;

      // Wet-to-dried darkening curve
      _col.copy(e.baseColor).lerp(DRIED_DARK, Math.min(0.62, lifeRatio * 0.72));
      this.mesh.setColorAt(i, _col);
      colorDirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public clear(): void {
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].active = false;
      this.hide(i);
    }
    this.cursor = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private hide(i: number): void {
    _pos.set(0, -999, 0);
    _quat.identity();
    _scale.set(0, 0, 0);
    _mat4.compose(_pos, _quat, _scale);
    this.mesh.setMatrixAt(i, _mat4);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface SparkEntry {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  grav: number;
  drag: number;
  color: THREE.Color;
  active: boolean;
}

const SPARK_STEEL = new THREE.Color('#ffea9f');
const SPARK_ARMOR = new THREE.Color('#ff9d3b');
const SPARK_SIEGE = new THREE.Color('#ff5a1f');

export class SparkBurstPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly sparks: SparkEntry[];
  private cursor = 0;
  private seq = 0;

  constructor(maxInstances = 640) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, 0.42);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxInstances);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;

    this.sparks = new Array(maxInstances);
    for (let i = 0; i < maxInstances; i++) {
      this.sparks[i] = {
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.4,
        grav: 14,
        drag: 2.2,
        color: SPARK_ARMOR,
        active: false,
      };
      this.hide(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public emitBurst(
    surface: ImpactSurfaceKind,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    intensity: number,
    tick: number,
  ): void {
    const count =
      surface === ImpactSurfaceKind.SiegeStone
        ? 18
        : surface === ImpactSurfaceKind.ShieldSteel
          ? 16
          : 11;
    const tint =
      surface === ImpactSurfaceKind.ShieldSteel
        ? SPARK_STEEL
        : surface === ImpactSurfaceKind.SiegeStone
          ? SPARK_SIEGE
          : SPARK_ARMOR;
    const s = Math.min(1.65, Math.max(0.45, intensity));
    const seq = this.seq++;

    for (let i = 0; i < count; i++) {
      const h = Math.abs(Math.imul(tick, 374761393) ^ Math.imul(seq, 668265263) ^ Math.imul(i, 1442695041));
      const ang = ((h & 0xff) / 255) * Math.PI * 2;
      const lift = 0.45 + (((h >> 8) & 0xff) / 255) * 1.25;
      const spd = (5.8 + (((h >> 16) & 0xff) / 255) * 7.8) * s;

      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.sparks.length;
      this.sparks[idx] = {
        x: x + nx * 0.1,
        y: y + ny * 0.1,
        z: z + nz * 0.1,
        vx: (nx * 0.65 + Math.cos(ang) * 0.85) * spd,
        vy: (ny * 0.55 + lift) * spd * 0.85,
        vz: (nz * 0.65 + Math.sin(ang) * 0.85) * spd,
        age: 0,
        life: surface === ImpactSurfaceKind.SiegeStone ? 0.72 : 0.42,
        grav: surface === ImpactSurfaceKind.SiegeStone ? 13 : 17,
        drag: surface === ImpactSurfaceKind.SiegeStone ? 1.5 : 2.3,
        color: tint,
        active: true,
      };
    }
  }

  public update(dt: number): void {
    let dirty = false;
    let colorDirty = false;
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.hide(i);
        dirty = true;
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp - p.grav * dt;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y = Math.max(0.06, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = 1 - p.age / p.life;
      const spd = Math.hypot(p.vx, p.vy, p.vz);
      _pos.set(p.x, p.y, p.z);
      if (spd > 0.05) {
        _dir.set(p.vx / spd, p.vy / spd, p.vz / spd);
        _quat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _dir);
      } else {
        _quat.identity();
      }
      _scale.set(t * 1.15, t * 1.15, Math.min(2.6, 0.6 + spd * 0.16) * t);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
      _col.copy(p.color).multiplyScalar(0.55 + t * 0.9);
      this.mesh.setColorAt(i, _col);
      dirty = true;
      colorDirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    void _up;
  }

  public clear(): void {
    for (let i = 0; i < this.sparks.length; i++) {
      this.sparks[i].active = false;
      this.hide(i);
    }
    this.cursor = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private hide(i: number): void {
    _pos.set(0, -999, 0);
    _quat.identity();
    _scale.set(0, 0, 0);
    _mat4.compose(_pos, _quat, _scale);
    this.mesh.setMatrixAt(i, _mat4);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// Pooled shattering wood splinters, stone chunks, & armor debris!
interface DebrisEntry {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  age: number;
  life: number;
  color: THREE.Color;
  active: boolean;
}

const DEBRIS_WOOD = new THREE.Color('#6b4423');
const DEBRIS_STONE = new THREE.Color('#6e6a6e');
const DEBRIS_CLOTH = new THREE.Color('#6b2238');
const DEBRIS_IRON = new THREE.Color('#8e96a3');

export class DebrisBurstPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly entries: DebrisEntry[];
  private cursor = 0;
  private seq = 0;

  constructor(maxInstances = 260) {
    const geo = new THREE.BoxGeometry(0.32, 0.22, 0.42);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.14,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxInstances);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;

    this.entries = new Array(maxInstances);
    for (let i = 0; i < maxInstances; i++) {
      this.entries[i] = {
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        scaleX: 0,
        scaleY: 0,
        scaleZ: 0,
        age: 0,
        life: 1.8,
        color: DEBRIS_WOOD,
        active: false,
      };
      this.hide(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public emit(
    kind: 'barrel' | 'crate' | 'barricade' | 'tent' | 'gate' | 'launch',
    x: number,
    y: number,
    z: number,
    intensity: number,
  ): void {
    const count = kind === 'gate' ? 24 : kind === 'launch' ? 6 : intensity > 1 ? 16 : 6;
    const baseCol =
      kind === 'tent'
        ? DEBRIS_CLOTH
        : kind === 'launch'
          ? DEBRIS_STONE
          : kind === 'gate'
            ? DEBRIS_WOOD
            : DEBRIS_WOOD;
    const seq = this.seq++;
    for (let i = 0; i < count; i++) {
      const h = Math.abs(Math.imul(seq, 2654435761) ^ Math.imul(i, 1597334677));
      const ang = ((h & 0xff) / 255) * Math.PI * 2;
      const spd = (2.8 + (((h >> 8) & 0xff) / 255) * 6.5) * Math.min(1.8, Math.max(0.55, intensity));
      const lift = (4.2 + (((h >> 16) & 0xff) / 255) * 6.5) * Math.min(1.6, Math.max(0.6, intensity));
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.entries.length;
      const isIronBit = i % 5 === 0 && kind !== 'tent';
      this.entries[idx] = {
        x: x + Math.cos(ang) * 0.35,
        y: y + 0.25,
        z: z + Math.sin(ang) * 0.35,
        vx: Math.cos(ang) * spd,
        vy: lift,
        vz: Math.sin(ang) * spd,
        rx: ((h >> 4) & 0xff) * 0.02,
        ry: ((h >> 12) & 0xff) * 0.02,
        rz: 0,
        vrx: (((h >> 3) & 15) - 7) * 0.9,
        vry: (((h >> 7) & 15) - 7) * 0.9,
        scaleX: kind === 'gate' ? 1.5 : 0.65 + (i % 3) * 0.35,
        scaleY: 0.45 + (i % 2) * 0.35,
        scaleZ: kind === 'barrel' || kind === 'crate' ? 1.45 : 0.85 + (i % 3) * 0.3,
        age: 0,
        life: 1.9 + (i % 4) * 0.35,
        color: isIronBit ? DEBRIS_IRON : baseCol,
        active: true,
      };
    }
  }

  public update(dt: number): void {
    let dirty = false;
    let colorDirty = false;
    for (let i = 0; i < this.entries.length; i++) {
      const d = this.entries[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        this.hide(i);
        dirty = true;
        continue;
      }
      d.vy -= 22 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.12) {
        d.y = 0.12;
        d.vy = Math.abs(d.vy) > 1.8 ? -d.vy * 0.34 : 0;
        d.vx *= 0.72;
        d.vz *= 0.72;
        d.vrx *= 0.7;
        d.vry *= 0.7;
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;

      const fade = d.age > d.life * 0.75 ? Math.max(0.05, 1 - (d.age - d.life * 0.75) / (d.life * 0.25)) : 1;
      _pos.set(d.x, d.y, d.z);
      _euler.set(d.rx, d.ry, d.rz);
      _quat.setFromEuler(_euler);
      _scale.set(d.scaleX * fade, d.scaleY * fade, d.scaleZ * fade);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
      this.mesh.setColorAt(i, d.color);
      dirty = true;
      colorDirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public clear(): void {
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].active = false;
      this.hide(i);
    }
    this.cursor = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private hide(i: number): void {
    _pos.set(0, -999, 0);
    _quat.identity();
    _scale.set(0, 0, 0);
    _mat4.compose(_pos, _quat, _scale);
    this.mesh.setMatrixAt(i, _mat4);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
