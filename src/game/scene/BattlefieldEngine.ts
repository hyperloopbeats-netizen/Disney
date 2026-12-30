// Isolated Three.js WebGL renderer for BreachLedger:
// - Camera-relative movement & clean mouse vs keyboard/mobile aim separation
// - 20% taller sculpted 3D instanced halberdiers (allies + smart AI enemy varieties: brute/swarmer/archer/mortar)
// - Instanced floating overhead HP bars billboarded above units
// - 3-phase animated axe swing combo + airborne launch & knockdown poses
// - Procedural level builder hook (`rebuildLevel`), destructible prop sync, & pooled Debris/Blood/Spark VFX

import { buildKeyTranslation, KeyBindings, translateKey } from '../core/keyBindings';
import type { GraphicsQuality } from '../core/types';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BreachAudio } from '../audio';
import { getWeaponDef } from '../core/catalog';
import { RARITY_COLOR } from '../core/content';
import { BreachLedgerSimulation, SimInputState } from '../core/simulation';
import {
  CombatStance,
  FormationRole,
  FormationShape,
  GameHudSnapshot,
  TeamId,
} from '../core/types';
import { BuiltLevelEnv, buildProceduralLevelEnv } from './levelBuilder';
import {
  BossRig,
  CommanderRig,
  createBossRig,
  createCommanderRig,
  createHalberdHeadGeometry,
  createHeaterShieldGeometry,
  createKettleHelmGeometry,
} from './models';
import { createHeraldicBannerTexture, createLootBeamTexture } from './spriteSheet';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { BloodSplatterPool, DebrisBurstPool, SparkBurstPool } from './vfxPools';

const MAX_SOLDIERS = 420;
const SOLDIER_HEIGHT_SCALE = 1.56; // +30% taller units (1.2 * 1.3) per user request!

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _col = new THREE.Color();
const _tipOffset = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

// Rich dark-gothic steel & heraldic palette matching the halberdier reference sprite
const COLOR_ALLY_STEEL = new THREE.Color('#66707f');
const COLOR_ALLY_HELM = new THREE.Color('#737d8c');
const COLOR_ALLY_TUNIC_FRONT = new THREE.Color('#7c181e');
const COLOR_ALLY_TUNIC_REACH = new THREE.Color('#1d3e70');
const COLOR_ALLY_TUNIC_FLANK = new THREE.Color('#6f2c15');
const COLOR_ALLY_SHIELD = new THREE.Color('#e6ddd0');

const COLOR_ENEMY_STEEL = new THREE.Color('#363040');
const COLOR_ENEMY_HELM = new THREE.Color('#443d50');
const COLOR_ENEMY_TUNIC_SHIELD = new THREE.Color('#3b1428');
const COLOR_ENEMY_TUNIC_PIKE = new THREE.Color('#27143d');
const COLOR_ENEMY_TUNIC_RAIDER = new THREE.Color('#4d1015');
const COLOR_ENEMY_TUNIC_SWARMER = new THREE.Color('#233829');
const COLOR_ENEMY_TUNIC_BRUTE = new THREE.Color('#5a1414');
const COLOR_ENEMY_TUNIC_ARCHER = new THREE.Color('#1f263c');
const COLOR_ENEMY_TUNIC_MORTAR = new THREE.Color('#3d2c16');
const COLOR_ENEMY_TUNIC_MONSTER = new THREE.Color('#2c0c1f');
const COLOR_ENEMY_SHIELD = new THREE.Color('#73577a');

const COLOR_SKIN = new THREE.Color('#c89676');
const COLOR_HIT_FLASH = new THREE.Color('#fff6d6');
const COLOR_STAGGER = new THREE.Color('#f59e0b');
const COLOR_ROLE_BANNER_ALLY = new THREE.Color('#d9a13b');
const COLOR_ROLE_BANNER_ENEMY = new THREE.Color('#8b5cf6');
const COLOR_HEAL_RING = new THREE.Color('#34d399');

const COLOR_HP_BG = new THREE.Color('#120c0c');
const COLOR_HP_ALLY = new THREE.Color('#22c55e');
const COLOR_HP_ALLY_LOW = new THREE.Color('#f59e0b');
const COLOR_HP_ENEMY = new THREE.Color('#ef4444');
const COLOR_HP_BRUTE = new THREE.Color('#f97316');
const COLOR_HP_STATIONARY = new THREE.Color('#a855f7');

export interface ProjectedCallout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  opacity: number;
  isCrit?: boolean;
}

export interface ProjectedLootLabel {
  id: string;
  x: number;
  y: number;
  name: string;
  color: string;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: GameHudSnapshot) => void;
  onCalloutsUpdate?: (callouts: ProjectedCallout[]) => void;
  onLootLabelsUpdate?: (labels: ProjectedLootLabel[]) => void;
  onAudioMuteChange?: (muted: boolean) => void;
  onToggleSanctum?: () => void;
  onToggleCodex?: () => void;
  onToggleUpgrades?: () => void;
  onToggleOrders?: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class BattlefieldEngine {
  public readonly sim: BreachLedgerSimulation;
  public readonly audio = new BreachAudio();
  private readonly mount: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly textures: ProceduralTextureSet;
  private readonly lootBeamTex: THREE.CanvasTexture;
  private readonly squadBannerTex: THREE.CanvasTexture;
  private env: BuiltLevelEnv;
  private readonly commanderRig: CommanderRig;
  private readonly bossRig: BossRig;
  private readonly bloodPool: BloodSplatterPool;
  private readonly sparkPool: SparkBurstPool;
  private readonly debrisPool: DebrisBurstPool;

  // Sculpted 3D InstancedMesh soldier layers + Overhead HP Bars
  private readonly legLInst: THREE.InstancedMesh;
  private readonly legRInst: THREE.InstancedMesh;
  private readonly tunicInst: THREE.InstancedMesh;
  private readonly torsoInst: THREE.InstancedMesh;
  private readonly pauldronLInst: THREE.InstancedMesh;
  private readonly pauldronRInst: THREE.InstancedMesh;
  private readonly headInst: THREE.InstancedMesh;
  private readonly helmInst: THREE.InstancedMesh;
  private readonly shieldInst: THREE.InstancedMesh;
  private readonly weaponShaftInst: THREE.InstancedMesh;
  private readonly weaponBladeInst: THREE.InstancedMesh;
  private readonly bannerInst: THREE.InstancedMesh;
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly healRingInst: THREE.InstancedMesh;
  private readonly hpBarBgInst: THREE.InstancedMesh;
  private readonly hpBarFillInst: THREE.InstancedMesh;

  private readonly cleaveMeshes: THREE.Mesh[] = [];
  private readonly ringMeshes: THREE.Mesh[] = [];
  private readonly boulderMeshes: THREE.Mesh[] = [];
  private readonly arrowMeshes: THREE.Mesh[] = [];
  private readonly lootMeshes: THREE.Mesh[] = [];
  private readonly orbMeshes: THREE.Mesh[] = [];

  // Multitouch input state: clean separation between left stick, right charge stick, and mouse aim!
  private readonly keys = new Set<string>();
  private readonly edge = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private virtualBrace = false;
  private rightStickX = 0;
  private rightStickY = 0;
  private rightStickHeld = false;
  private rightStickReleased = false;
  private mouseClientX = 0;
  private mouseClientY = 0;
  private mouseAimActive = false;
  private mouseDownLeft = false;
  private zoomDist = 29;
  private desiredZoom = 29;
  private camTargetX = 0.5;
  private camTargetZ = 3.5;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly rayHit = new THREE.Vector3();

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudAccum = 0;
  private keyTranslation = buildKeyTranslation(undefined);
  /** True while the settings panel waits for a key to bind; game keys are ignored. */
  public keyCaptureActive = false;
  private simAccum = 0;
  private lastPhase = '';

  constructor(
    mount: HTMLElement,
    sim: BreachLedgerSimulation,
    callbacks: EngineCallbacks,
  ) {
    this.mount = mount;
    this.sim = sim;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'battlefield-canvas';
    mount.appendChild(this.renderer.domElement);

    const w = Math.max(320, mount.clientWidth || window.innerWidth);
    const h = Math.max(240, mount.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);

    this.scene = new THREE.Scene();
    const theme = sim.level.theme;
    this.scene.background = new THREE.Color(theme.skyHex);
    this.scene.fog = new THREE.FogExp2(theme.fogHex, theme.fogDensity);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(theme.hemiSkyHex, theme.hemiGroundHex, 0.56);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(theme.keyLightHex, 2.05);
    this.keyLight.position.set(16, 26, -12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 110;
    this.keyLight.shadow.camera.left = -45;
    this.keyLight.shadow.camera.right = 45;
    this.keyLight.shadow.camera.top = 45;
    this.keyLight.shadow.camera.bottom = -45;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.moonLight = new THREE.DirectionalLight(theme.moonLightHex, 0.94);
    this.moonLight.position.set(-22, 24, 22);
    this.scene.add(this.moonLight);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 240);
    this.camera.position.set(-14, 19.5, 25.5);
    this.camera.lookAt(1.5, 1.8, 0.5);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.lootBeamTex = createLootBeamTexture();
    this.squadBannerTex = createHeraldicBannerTexture();

    this.env = buildProceduralLevelEnv(sim.level, this.textures, this.isSoftwareGl);
    this.scene.add(this.env.group);

    this.commanderRig = createCommanderRig(
      sim.config.playerTeam,
      this.textures.contactShadow,
      this.textures.heaterShieldCrest,
    );
    this.commanderRig.group.scale.setScalar(SOLDIER_HEIGHT_SCALE);
    this.scene.add(this.commanderRig.group);

    this.bossRig = createBossRig(this.textures.contactShadow);
    this.bossRig.group.scale.setScalar(1.15);
    this.scene.add(this.bossRig.group);

    this.bloodPool = new BloodSplatterPool(380, this.textures.bloodSplat);
    this.bloodPool.lowGoreMode = sim.config.lowGoreMode;
    this.scene.add(this.bloodPool.mesh);

    this.sparkPool = new SparkBurstPool(880);
    this.scene.add(this.sparkPool.mesh);

    this.debrisPool = new DebrisBurstPool(280);
    this.scene.add(this.debrisPool.mesh);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.86, roughness: 0.34 });
    const tunicMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.04, roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.02, roughness: 0.76 });
    const shieldMat = new THREE.MeshStandardMaterial({
      map: this.textures.heaterShieldCrest,
      color: 0xffffff,
      metalness: 0.28,
      roughness: 0.52,
    });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x422616, roughness: 0.86, metalness: 0.04 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xadb6c4, metalness: 0.92, roughness: 0.24 });
    const bannerMat = new THREE.MeshBasicMaterial({
      map: this.squadBannerTex,
      transparent: true,
      alphaTest: 0.2,
      side: THREE.DoubleSide,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const healRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const hpBgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.88 });
    const hpFillMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 });

    const legGeo = new THREE.CylinderGeometry(0.115, 0.1, 0.58, 7);
    const tunicGeo = new THREE.CylinderGeometry(0.32, 0.4, 0.46, 8);
    const torsoGeo = new THREE.CylinderGeometry(0.36, 0.28, 0.62, 8);
    const pauldronGeo = new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const headGeo = new THREE.SphereGeometry(0.145, 8, 8);
    const helmGeo = createKettleHelmGeometry(1.04);
    const shieldGeo = createHeaterShieldGeometry(0.56, 0.9, 0.08);
    const shaftGeo = new THREE.CylinderGeometry(0.032, 0.03, 2.05, 6);
    const halberdBladeGeo = createHalberdHeadGeometry(1.0);
    const bannerGeo = new THREE.PlaneGeometry(0.75, 1.45);
    const shadowGeo = new THREE.PlaneGeometry(1.78, 1.78);
    shadowGeo.rotateX(-Math.PI / 2);
    const healGeo = new THREE.RingGeometry(0.72, 0.94, 18);
    healGeo.rotateX(-Math.PI / 2);
    const hpBgGeo = new THREE.PlaneGeometry(1.08, 0.16);
    const hpFillGeo = new THREE.PlaneGeometry(0.98, 0.1);

    this.legLInst = new THREE.InstancedMesh(legGeo, steelMat, MAX_SOLDIERS);
    this.legRInst = new THREE.InstancedMesh(legGeo, steelMat, MAX_SOLDIERS);
    this.tunicInst = new THREE.InstancedMesh(tunicGeo, tunicMat, MAX_SOLDIERS);
    this.torsoInst = new THREE.InstancedMesh(torsoGeo, steelMat, MAX_SOLDIERS);
    this.pauldronLInst = new THREE.InstancedMesh(pauldronGeo, steelMat, MAX_SOLDIERS);
    this.pauldronRInst = new THREE.InstancedMesh(pauldronGeo, steelMat, MAX_SOLDIERS);
    this.headInst = new THREE.InstancedMesh(headGeo, skinMat, MAX_SOLDIERS);
    this.helmInst = new THREE.InstancedMesh(helmGeo, steelMat, MAX_SOLDIERS);
    this.shieldInst = new THREE.InstancedMesh(shieldGeo, shieldMat, MAX_SOLDIERS);
    this.weaponShaftInst = new THREE.InstancedMesh(shaftGeo, shaftMat, MAX_SOLDIERS);
    this.weaponBladeInst = new THREE.InstancedMesh(halberdBladeGeo, bladeMat, MAX_SOLDIERS);
    this.bannerInst = new THREE.InstancedMesh(bannerGeo, bannerMat, MAX_SOLDIERS);
    this.shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_SOLDIERS);
    this.healRingInst = new THREE.InstancedMesh(healGeo, healRingMat, MAX_SOLDIERS);
    this.hpBarBgInst = new THREE.InstancedMesh(hpBgGeo, hpBgMat, MAX_SOLDIERS);
    this.hpBarFillInst = new THREE.InstancedMesh(hpFillGeo, hpFillMat, MAX_SOLDIERS);
    this.hpBarBgInst.renderOrder = 20;
    this.hpBarFillInst.renderOrder = 21;

    const allInst = [
      this.legLInst,
      this.legRInst,
      this.tunicInst,
      this.torsoInst,
      this.pauldronLInst,
      this.pauldronRInst,
      this.headInst,
      this.helmInst,
      this.shieldInst,
      this.weaponShaftInst,
      this.weaponBladeInst,
      this.bannerInst,
      this.shadowInst,
      this.healRingInst,
      this.hpBarBgInst,
      this.hpBarFillInst,
    ];
    for (const m of allInst) {
      m.frustumCulled = false;
      this.scene.add(m);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.syncBodyDataset();
    this.lastTime = performance.now();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
    this.scheduleNext();
  }

  public syncCommanderTeamColors(): void {
    const isIron = this.sim.config.playerTeam === TeamId.IronDawn;
    this.commanderRig.armorMat.color.setHex(isIron ? 0x9aa2b0 : 0x342d44);
    this.commanderRig.accentMat.color.setHex(isIron ? 0xd9a13b : 0x8b5cf6);
    this.commanderRig.accentMat.emissive.setHex(isIron ? 0x3b2004 : 0x2b0e57);
    this.commanderRig.bladeGlowMat.color.set(
      getWeaponDef(this.sim.catalog.equippedWeaponId).bladeHex,
    );
    (this.commanderRig.selectionRing.material as THREE.MeshBasicMaterial).color.setHex(
      isIron ? 0xf6c465 : 0xc084fc,
    );
    this.bloodPool.lowGoreMode = this.sim.config.lowGoreMode;
  }

  /**
   * Low: no shadows, pixel ratio 1. Medium: hard shadows, pixel ratio up to 1.5.
   * High: soft shadows, pixel ratio up to 2. Software WebGL always stays at Low.
   */
  public setGraphicsQuality(quality: GraphicsQuality): void {
    const q: GraphicsQuality = this.isSoftwareGl ? 'low' : quality;
    const dpr = window.devicePixelRatio || 1;
    const ratio = q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    const shadows = q !== 'low';
    const shadowType = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const shadowChanged = this.renderer.shadowMap.enabled !== shadows || this.renderer.shadowMap.type !== shadowType;
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = shadowType;
    this.keyLight.castShadow = shadows;
    if (shadowChanged) {
      // Materials compile shadow support in; rebuild them for the new setting.
      this.scene.traverse((obj) => {
        const mat = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
        else if (mat) mat.needsUpdate = true;
      });
    }
    this.onResize();
  }

  public setKeyBindings(bindings: KeyBindings | undefined): void {
    this.keyTranslation = buildKeyTranslation(bindings);
    this.keys.clear();
  }

  public syncHud(): void {
    this.syncCommanderTeamColors();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
  }

  public rebuildLevel(seed: number, startPlaying = true): void {
    this.audio.unlock();
    this.bloodPool.clear();
    this.sparkPool.clear();
    this.debrisPool.clear();
    this.keys.clear();
    this.edge.clear();
    this.mouseDownLeft = false;
    this.mouseAimActive = false;
    this.rightStickX = 0;
    this.rightStickY = 0;
    this.rightStickHeld = false;
    this.rightStickReleased = false;
    for (const m of this.orbMeshes) m.visible = false;

    const level = this.sim.loadNewLevel(seed, startPlaying);
    this.scene.remove(this.env.group);
    this.env.dispose();
    this.env = buildProceduralLevelEnv(level, this.textures, this.isSoftwareGl);
    this.scene.add(this.env.group);

    // Swap lighting & biome atmosphere immediately!
    const t = level.theme;
    this.scene.background = new THREE.Color(t.skyHex);
    this.scene.fog = new THREE.FogExp2(t.fogHex, t.fogDensity);
    this.hemiLight.color.set(t.hemiSkyHex);
    this.hemiLight.groundColor.set(t.hemiGroundHex);
    this.keyLight.color.set(t.keyLightHex);
    this.moonLight.color.set(t.moonLightHex);

    this.syncBodyDataset();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
  }

  public setVirtualInput(moveX: number, moveZ: number, braceHeld?: boolean): void {
    this.virtualMoveX = Math.max(-1, Math.min(1, moveX));
    this.virtualMoveZ = Math.max(-1, Math.min(1, moveZ));
    if (Math.abs(moveX) > 0.08 || Math.abs(moveZ) > 0.08) {
      this.mouseAimActive = false;
    }
    if (typeof braceHeld === 'boolean') this.virtualBrace = braceHeld;
  }

  public setRightStickInput(stickX: number, stickY: number, held: boolean, released = false): void {
    this.rightStickX = Math.max(-1, Math.min(1, stickX));
    this.rightStickY = Math.max(-1, Math.min(1, stickY));
    this.rightStickHeld = held;
    if (released) this.rightStickReleased = true;
    if (held) this.mouseAimActive = false;
  }

  public triggerRecallToPub(): void {
    this.audio.unlock();
    this.sim.recallWoundedToPub();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
  }

  public triggerRematchReset(startPlaying = true): void {
    this.bloodPool.clear();
    this.sparkPool.clear();
    this.debrisPool.clear();
    this.keys.clear();
    this.edge.clear();
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualBrace = false;
    this.mouseDownLeft = false;
    this.mouseAimActive = false;
    this.rightStickX = 0;
    this.rightStickY = 0;
    this.rightStickHeld = false;
    this.rightStickReleased = false;
    for (const m of this.orbMeshes) m.visible = false;
    this.sim.reset(startPlaying);

    // Restore destructible prop visibility for fresh match!
    for (const p of this.sim.level.props) {
      const m = this.env.propMeshes.get(p.id);
      if (m) m.visible = true;
    }

    this.syncCommanderTeamColors();
    this.syncBodyDataset();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
  }

  public startGame(): void {
    this.audio.unlock();
    this.keys.clear();
    this.edge.clear();
    this.mouseDownLeft = false;
    this.mouseAimActive = false;
    this.sim.startGame();
    this.syncBodyDataset();
    this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
  }

  public triggerSkill(name: 'cleave' | 'slam' | 'rally' | 'volley' | 'dodge'): void {
    this.audio.unlock();
    this.mouseAimActive = false;
    this.edge.add(`SKILL_${name}`);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.loop());
    } else {
      this.frameId = requestAnimationFrame(() => this.loop());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    const input = this.buildInputState();

    this.simAccum += rawDt;
    const fixedDt = 1 / 60;
    let steps = 0;
    while (this.simAccum >= fixedDt && steps < 3) {
      this.sim.step(fixedDt, input);
      this.simAccum -= fixedDt;
      steps++;
      input.wantCleave = this.mouseDownLeft;
      input.wantSlam = false;
      input.wantRally = false;
      input.wantVolley = false;
      input.wantDodge = false;
    }
    if (steps === 0) {
      this.sim.step(rawDt, input);
    }

    while (this.sim.audioCues.length > 0) {
      const cue = this.sim.audioCues.shift()!;
      this.audio.playCue(cue);
    }

    this.bloodPool.lowGoreMode = this.sim.config.lowGoreMode;
    for (const ev of this.sim.drainedEvents) {
      this.sparkPool.emitBurst(
        ev.surface,
        ev.worldPos.x,
        ev.worldPos.y,
        ev.worldPos.z,
        ev.normal.x,
        ev.normal.y,
        ev.normal.z,
        ev.intensity01,
        ev.tick,
      );
      if (!ev.wasGuarded && (ev.surface === 2 || ev.detachedPart || ev.intensity01 > 0.6)) {
        this.bloodPool.spawn(
          ev.victimTeam,
          ev.worldPos.x,
          ev.worldPos.z,
          ev.detachedPart ? 2.1 : 1.28,
          ev.tick,
        );
      }
    }

    // Drain destruction events -> flying wood/stone/cloth chunks!
    while (this.sim.destructionEvents.length > 0) {
      const de = this.sim.destructionEvents.shift()!;
      this.debrisPool.emit(de.kind, de.x, de.y, de.z, de.intensity);
    }

    this.bloodPool.update(rawDt);
    this.sparkPool.update(rawDt);
    this.debrisPool.update(rawDt);
    this.updateCamera(rawDt, now * 0.001);
    this.syncSceneMeshes(rawDt, now * 0.001);
    this.syncBodyDataset();

    this.renderer.render(this.scene, this.camera);

    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.1 || this.lastPhase !== this.sim.phase) {
      this.hudAccum = 0;
      this.lastPhase = this.sim.phase;
      this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
      if (this.callbacks.onCalloutsUpdate) {
        this.callbacks.onCalloutsUpdate(this.projectCallouts());
      }
      if (this.callbacks.onLootLabelsUpdate) {
        this.callbacks.onLootLabelsUpdate(this.projectLootLabels());
      }
    }

    this.edge.clear();
    this.scheduleNext();
  }

  private buildInputState(): SimInputState {
    // Raw screen-space input: right = +1, down = +1 (up = -1)
    let rawRight = this.virtualMoveX;
    let rawForward = -this.virtualMoveZ;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawForward -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawRight -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawRight += 1;

    // Project cleanly onto CAMERA'S flattened XZ forward & right basis vectors!
    this.camera.getWorldDirection(_camFwd);
    _camFwd.y = 0;
    if (_camFwd.lengthSq() > 0.0001) _camFwd.normalize();
    else _camFwd.set(0, 0, -1);
    _camRight.crossVectors(_camFwd, _upVec).normalize();

    let moveX = _camFwd.x * rawForward + _camRight.x * rawRight;
    let moveZ = _camFwd.z * rawForward + _camRight.z * rawRight;
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    // Only raycast mouse aim when actively clicking/dragging on the canvas!
    let aimX = 0;
    let aimZ = 0;
    let hasAim = false;
    if (this.mouseAimActive || this.mouseDownLeft) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.pointerNdc.x = ((this.mouseClientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((this.mouseClientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        if (this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit)) {
          aimX = this.rayHit.x;
          aimZ = this.rayHit.z;
          hasAim = true;
        }
      }
    }

    // Project right-thumbstick directional charge-swing onto camera XZ plane!
    const rsMag = Math.hypot(this.rightStickX, this.rightStickY);
    let chargeDirX = 0;
    let chargeDirZ = 0;
    if (rsMag > 0.08) {
      const rsForward = -this.rightStickY;
      const rsRight = this.rightStickX;
      chargeDirX = _camFwd.x * rsForward + _camRight.x * rsRight;
      chargeDirZ = _camFwd.z * rsForward + _camRight.z * rsRight;
      const cLen = Math.hypot(chargeDirX, chargeDirZ);
      if (cLen > 0.001) {
        chargeDirX /= cLen;
        chargeDirZ /= cLen;
      }
    }
    const chargeRelease = this.rightStickReleased;
    this.rightStickReleased = false;

    return {
      moveX,
      moveZ,
      aimX,
      aimZ,
      hasAim,
      wantCleave: this.mouseDownLeft || this.edge.has('KeyQ') || this.edge.has('SKILL_cleave'),
      wantSlam: this.edge.has('KeyE') || this.edge.has('SKILL_slam'),
      wantRally: this.edge.has('KeyR') || this.edge.has('SKILL_rally'),
      wantVolley: this.edge.has('KeyF') || this.edge.has('SKILL_volley'),
      wantDodge: this.edge.has('Space') || this.edge.has('SKILL_dodge'),
      wantBraceHeld: this.virtualBrace || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      chargeHeld: this.rightStickHeld,
      chargeDirX,
      chargeDirZ,
      chargeRelease,
    };
  }

  private syncSceneMeshes(dt: number, tSec: number): void {
    // 1. Sculpted 3D Commander Rig (20% taller, animated 3-phase axe swing combo!)
    const cmd = this.sim.commander;
    const cmdMoving =
      Math.abs(this.virtualMoveX) + Math.abs(this.virtualMoveZ) > 0.1 ||
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight');
    const cmdStride = cmdMoving || this.sim.dodgeTimer > 0 ? Math.sin(cmd.walkPhase) * 0.45 : 0;

    let cmdSwingYaw = -0.15;
    let cmdSwingPitch = 0;
    let cmdBodyTwist = 0;
    if (cmd.swingPhase !== 'none') {
      const p = cmd.swingProgress;
      const dir = cmd.swingCombo === 1 ? -1 : 1;
      if (p < 0.28) {
        // Windup: coil weapon & shoulders back!
        const w = p / 0.28;
        cmdSwingYaw = -0.15 - dir * 1.45 * w;
        cmdSwingPitch = -0.55 * w;
        cmdBodyTwist = -dir * 0.35 * w;
      } else if (p < 0.56) {
        // Active strike: explosive slash across arc!
        const s = (p - 0.28) / 0.28;
        cmdSwingYaw = -dir * 1.6 + dir * 3.1 * s;
        cmdSwingPitch = -0.55 + 1.05 * s;
        cmdBodyTwist = -dir * 0.35 + dir * 0.72 * s;
      } else {
        // Follow-through recovery back to ready guard
        const r = (p - 0.56) / 0.44;
        cmdSwingYaw = dir * 1.5 * (1 - r) - 0.15 * r;
        cmdSwingPitch = 0.5 * (1 - r);
        cmdBodyTwist = dir * 0.37 * (1 - r);
      }
    }

    // Improved weapon handling: charge coil windup + directional arc + glow feedback!
    if (this.sim.isCharging) {
      const ch = this.sim.charge01;
      cmdSwingYaw = -0.35 - 1.45 * ch;
      cmdSwingPitch = -0.38 - 0.55 * ch;
      cmdBodyTwist = -0.45 * ch;
    }

    const cmdKnockTilt = cmd.knockdownTimer > 0 ? Math.min(Math.PI * 0.46, cmd.knockdownTimer * 2.2) : 0;
    this.commanderRig.group.position.set(
      cmd.x,
      cmd.y + (this.sim.dodgeTimer > 0 ? 0.35 : cmdMoving ? Math.abs(Math.sin(cmd.walkPhase)) * 0.09 : 0),
      cmd.z,
    );
    this.commanderRig.group.rotation.set(cmdKnockTilt, cmd.yaw + cmdBodyTwist, 0);
    this.commanderRig.legL.rotation.x = cmdStride;
    this.commanderRig.legR.rotation.x = -cmdStride;
    this.commanderRig.weaponPivot.rotation.y = cmdSwingYaw;
    this.commanderRig.weaponPivot.rotation.x = cmdSwingPitch;
    this.commanderRig.capeMesh.rotation.x = 0.22 + Math.sin(tSec * 4.2 + cmd.walkPhase) * 0.14;
    this.commanderRig.auraDisc.rotation.z = tSec * (0.35 + this.sim.charge01 * 3.5);
    const auraScale = 1 + this.sim.charge01 * 0.65;
    this.commanderRig.auraDisc.scale.set(auraScale, auraScale, 1);
    const auraMat = this.commanderRig.auraDisc.material as THREE.MeshBasicMaterial;
    if (this.sim.isCharging) {
      auraMat.color.setHex(this.sim.charge01 >= 0.7 ? 0xff3b1f : 0xfbbf24);
    } else if (this.sim.inStartingBase) {
      auraMat.color.setHex(0x4ade80);
    } else {
      auraMat.color.setHex(0xfbbf24);
    }
    this.commanderRig.bladeGlowMat.opacity =
      this.sim.isCharging
        ? 0.45 + this.sim.charge01 * 0.5
        : cmd.swingPhase === 'strike'
          ? 0.8
          : 0.3 + Math.sin(tSec * 14) * 0.1;

    if (cmd.hitFlash > 0.2) {
      this.commanderRig.armorMat.emissive.setHex(0x883322);
      this.commanderRig.armorMat.emissiveIntensity = cmd.hitFlash;
    } else {
      this.commanderRig.armorMat.emissive.setHex(0x000000);
      this.commanderRig.armorMat.emissiveIntensity = 0;
    }

    // Sync Destructible Prop meshes (hide destroyed, shake hit!)
    for (const p of this.sim.level.props) {
      const m = this.env.propMeshes.get(p.id);
      if (!m) continue;
      if (p.destroyed) {
        m.visible = false;
      } else {
        m.visible = true;
        if (p.hitFlash > 0.05) {
          m.rotation.z = Math.sin(tSec * 65) * 0.14 * p.hitFlash;
          m.position.y = p.hitFlash * 0.08;
        } else {
          m.rotation.z = 0;
          m.position.y = 0;
        }
      }
    }

    // Pub aura rings pulse
    for (let i = 0; i < this.env.pubAuras.length; i++) {
      const m = this.env.pubAuras[i].material as THREE.MeshBasicMaterial;
      m.opacity = 0.42 + Math.sin(tSec * 2.4 + i * 1.4) * 0.14;
    }

    // 2. Boss Rig
    const boss = this.sim.soldiers.find((s) => s.archetype === 'boss' && !s.removed);
    if (boss) {
      this.bossRig.group.visible = true;
      const topple = boss.state.isAlive ? 0 : Math.min(Math.PI * 0.48, boss.koTimer * 2.2);
      this.bossRig.group.position.set(boss.x, boss.y + Math.abs(Math.sin(boss.walkPhase)) * 0.09, boss.z);
      this.bossRig.group.rotation.set(topple, boss.yaw, 0);
      this.bossRig.weaponPivot.rotation.x =
        boss.telegraphTimer > 0
          ? -1.05
          : boss.swingPhase === 'strike'
            ? 1.25
            : boss.swingPhase === 'windup'
              ? -0.7
              : 0;
      this.bossRig.telegraphMesh.visible = boss.telegraphTimer > 0;
      if (boss.telegraphTimer > 0) {
        this.bossRig.telegraphMesh.rotation.y = boss.telegraphYaw - boss.yaw;
        const pulse = 1 - boss.telegraphTimer / Math.max(0.1, boss.telegraphDuration);
        (this.bossRig.telegraphMesh.material as THREE.MeshBasicMaterial).opacity = 0.24 + pulse * 0.45;
      }
      this.bossRig.armorMat.emissive.setHex(boss.hitFlash > 0.25 ? 0x6b21a8 : 0x000000);
      this.bossRig.armorMat.emissiveIntensity = boss.hitFlash;
    } else {
      this.bossRig.group.visible = false;
    }

    // 3. Outer Siege Gate flicker
    const gateRatio = this.sim.gateHp / Math.max(1, this.sim.gateMaxHp);
    if (this.sim.gateBreached) {
      this.env.gateLeafL.visible = false;
      this.env.gateLeafR.visible = false;
      this.env.gateInferno.visible = true;
      (this.env.gateInferno.material as THREE.MeshBasicMaterial).opacity = 0.72 + Math.sin(tSec * 7.5) * 0.16;
    } else {
      this.env.gateLeafL.visible = true;
      this.env.gateLeafR.visible = true;
      this.env.gateInferno.visible = true;
      (this.env.gateInferno.material as THREE.MeshBasicMaterial).opacity = 0.85 + Math.sin(tSec * 8) * 0.12;
      this.env.gateMat.emissive.setHex(this.sim.gateHitFlash > 0.15 ? 0xee4411 : 0x7c2d12);
      this.env.gateMat.emissiveIntensity = 0.35 + this.sim.gateHitFlash * 1.1 + (1 - gateRatio) * 0.3;
      const shake = this.sim.gateHitFlash * 0.14 * Math.sin(tSec * 48);
      this.env.gateLeafL.position.x = -2.95 + shake;
      this.env.gateLeafR.position.x = 2.95 - shake;
    }

    for (let i = 0; i < this.env.flames.length; i++) {
      const f = this.env.flames[i];
      const base = (f.userData.baseScale as number) || 1.0;
      const sc = 0.88 + Math.sin(tSec * 10.5 + i * 2.1) * 0.16;
      f.scale.set(base * (0.94 + Math.cos(tSec * 9.0 + i) * 0.08), base * sc * 1.18, base * 0.94);
      if (this.env.flameLights[i]) {
        this.env.flameLights[i].intensity = 22 + Math.sin(tSec * 12 + i * 1.7) * 6;
      }
    }

    const smokeAttr = this.env.smokePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < smokeAttr.count; i++) {
      let y = smokeAttr.getY(i) + dt * (0.9 + (i % 3) * 0.25);
      if (y > 13.5) y = 0.9;
      smokeAttr.setY(i, y);
    }
    smokeAttr.needsUpdate = true;

    const emberAttr = this.env.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < emberAttr.count; i++) {
      let x = emberAttr.getX(i) + Math.sin(tSec * 1.6 + i) * dt * 0.65;
      let y = emberAttr.getY(i) + dt * (1.8 + (i % 4) * 0.45);
      if (y > 13.0) {
        y = 0.3;
        x = ((i * 31.7) % 130) - 65;
      }
      emberAttr.setX(i, x);
      emberAttr.setY(i, y);
    }
    emberAttr.needsUpdate = true;

    // 4. Sculpted 3D Instanced Soldiers (20% taller + airborne + knockdown + overhead HP bars!)
    let idx = 0;
    const renderDistSq = (this.isSoftwareGl ? 58 : 88) ** 2;
    for (const s of this.sim.soldiers) {
      if (s.removed || s.archetype === 'boss') continue;
      if (idx >= MAX_SOLDIERS) break;
      const dxCam = s.x - this.sim.commander.x;
      const dzCam = s.z - this.sim.commander.z;
      if (s.team !== this.sim.config.playerTeam && dxCam * dxCam + dzCam * dzCam > renderDistSq) continue;

      const isAlly = s.team === this.sim.config.playerTeam;
      const isIron = s.team === TeamId.IronDawn;
      const alive = s.state.isAlive;
      const speedMag = Math.hypot(s.vx, s.vz);
      const archScale =
        s.archetype === 'monster'
          ? 1.92
          : s.archetype === 'brute'
            ? 1.38
            : s.archetype === 'mortar'
              ? 1.12
              : s.archetype === 'swarmer'
                ? 0.86
                : 1.0;
      const unitScale = SOLDIER_HEIGHT_SCALE * archScale;

      const bob = alive && speedMag > 0.25 && s.y <= 0.05 ? Math.abs(Math.sin(s.walkPhase)) * 0.08 * unitScale : 0;
      const stride = alive && speedMag > 0.25 ? Math.sin(s.walkPhase) * 0.44 : 0;
      const knockdownTilt = alive && s.knockdownTimer > 0 ? Math.min(Math.PI * 0.46, s.knockdownTimer * 2.5) : 0;
      const airSpin = s.y > 0.25 ? s.y * 0.22 : 0;
      const koTilt = alive ? knockdownTilt + airSpin : Math.min(Math.PI * 0.48, s.koTimer * 3.1);
      const scaleY = alive ? unitScale : Math.max(0.28, (1 - Math.max(0, s.koTimer - 1.5)) * unitScale);

      const sinY = Math.sin(s.yaw);
      const cosY = Math.cos(s.yaw);

      const steelColor =
        s.hitFlash > 0.35
          ? COLOR_HIT_FLASH
          : s.stagger > 0
            ? COLOR_STAGGER
            : isAlly
              ? COLOR_ALLY_STEEL
              : COLOR_ENEMY_STEEL;
      const helmColor =
        s.hitFlash > 0.35
          ? COLOR_HIT_FLASH
          : s.stagger > 0
            ? COLOR_STAGGER
            : isAlly
              ? COLOR_ALLY_HELM
              : COLOR_ENEMY_HELM;

      const tunicColor = isAlly
        ? s.role === FormationRole.ReachSupport
          ? COLOR_ALLY_TUNIC_REACH
          : s.role === FormationRole.Flanker
            ? COLOR_ALLY_TUNIC_FLANK
            : COLOR_ALLY_TUNIC_FRONT
        : s.archetype === 'monster'
          ? COLOR_ENEMY_TUNIC_MONSTER
          : s.archetype === 'brute'
            ? COLOR_ENEMY_TUNIC_BRUTE
          : s.archetype === 'swarmer'
            ? COLOR_ENEMY_TUNIC_SWARMER
            : s.archetype === 'archer'
              ? COLOR_ENEMY_TUNIC_ARCHER
              : s.archetype === 'mortar'
                ? COLOR_ENEMY_TUNIC_MORTAR
                : s.archetype === 'pike'
                  ? COLOR_ENEMY_TUNIC_PIKE
                  : s.archetype === 'raider'
                    ? COLOR_ENEMY_TUNIC_RAIDER
                    : COLOR_ENEMY_TUNIC_SHIELD;

      const placeLocal = (lx: number, ly: number, lz: number, pitchOffset = 0, rollOffset = 0, sx = 1, sy = 1, sz = 1) => {
        const wx = s.x + (cosY * lx + sinY * lz) * unitScale;
        const wz = s.z + (-sinY * lx + cosY * lz) * unitScale;
        _pos.set(wx, s.y + ly * scaleY + bob, wz);
        _euler.set(koTilt + pitchOffset, s.yaw, rollOffset);
        _quat.setFromEuler(_euler);
        _scale.set(sx * unitScale, sy * scaleY, sz * unitScale);
        _mat4.compose(_pos, _quat, _scale);
      };

      placeLocal(-0.15, 0.31, Math.sin(stride) * 0.08, alive && s.knockdownTimer <= 0 ? stride : 0);
      this.legLInst.setMatrixAt(idx, _mat4);
      this.legLInst.setColorAt(idx, steelColor);

      placeLocal(0.15, 0.31, -Math.sin(stride) * 0.08, alive && s.knockdownTimer <= 0 ? -stride : 0);
      this.legRInst.setMatrixAt(idx, _mat4);
      this.legRInst.setColorAt(idx, steelColor);

      placeLocal(0, 0.68, 0);
      this.tunicInst.setMatrixAt(idx, _mat4);
      this.tunicInst.setColorAt(idx, s.hitFlash > 0.35 ? COLOR_HIT_FLASH : tunicColor);

      placeLocal(0, 1.09, 0);
      this.torsoInst.setMatrixAt(idx, _mat4);
      this.torsoInst.setColorAt(idx, steelColor);

      placeLocal(-0.39, 1.32, 0, 0, 0.52);
      this.pauldronLInst.setMatrixAt(idx, _mat4);
      this.pauldronLInst.setColorAt(idx, steelColor);

      placeLocal(0.39, 1.32, 0, 0, -0.52);
      this.pauldronRInst.setMatrixAt(idx, _mat4);
      this.pauldronRInst.setColorAt(idx, steelColor);

      placeLocal(0, 1.49, 0.03);
      this.headInst.setMatrixAt(idx, _mat4);
      this.headInst.setColorAt(idx, COLOR_SKIN);

      placeLocal(0, 1.62, 0);
      this.helmInst.setMatrixAt(idx, _mat4);
      this.helmInst.setColorAt(idx, helmColor);

      const hasShield =
        alive && !s.state.detached[18] && s.archetype !== 'raider' && s.archetype !== 'swarmer' && s.archetype !== 'archer';
      if (hasShield) {
        _pos.set(
          s.x + (cosY * -0.44 + sinY * 0.24) * unitScale,
          s.y + 0.98 * unitScale + bob,
          s.z + (-sinY * -0.44 + cosY * 0.24) * unitScale,
        );
        _euler.set(koTilt, s.yaw + 0.35, 0);
        _quat.setFromEuler(_euler);
        _scale.set(unitScale, unitScale, unitScale);
        _mat4.compose(_pos, _quat, _scale);
        this.shieldInst.setMatrixAt(idx, _mat4);
        this.shieldInst.setColorAt(idx, isAlly ? COLOR_ALLY_SHIELD : COLOR_ENEMY_SHIELD);
      } else {
        this.hideMatrix(this.shieldInst, idx);
      }

      if (alive) {
        const reachScale =
          (s.archetype === 'monster'
            ? 1.35
            : s.archetype === 'pike'
              ? 1.26
              : s.archetype === 'brute'
                ? 1.32
                : s.archetype === 'siege'
                  ? 1.15
                  : 1.04) * unitScale;
        // Improved realistic weapon handling & carry angle
        let swingPitch = s.archetype === 'pike' ? 0.56 : 0.34;
        if (s.swingPhase === 'windup') swingPitch = -0.82;
        else if (s.swingPhase === 'strike') swingPitch = 1.42;
        else if (s.swingPhase === 'recover') swingPitch = 0.72;
        else if (speedMag > 0.4) swingPitch += Math.sin(s.walkPhase * 1.0) * 0.08;

        const wx = s.x + (cosY * 0.46 + sinY * 0.38) * unitScale;
        const wy = s.y + 1.18 * unitScale + bob;
        const wz = s.z + (-sinY * 0.46 + cosY * 0.38) * unitScale;

        _euler.set(swingPitch + koTilt, s.yaw - 0.14, -0.06, 'YXZ');
        _quat.setFromEuler(_euler);
        _pos.set(wx, wy, wz);
        _scale.set(unitScale, reachScale, unitScale);
        _mat4.compose(_pos, _quat, _scale);
        this.weaponShaftInst.setMatrixAt(idx, _mat4);

        _tipOffset.set(0, 0.94 * reachScale, 0).applyQuaternion(_quat);
        _pos.set(wx + _tipOffset.x, wy + _tipOffset.y, wz + _tipOffset.z);
        _scale.set(unitScale * 1.08, unitScale * 1.08, unitScale * 1.08);
        _mat4.compose(_pos, _quat, _scale);
        this.weaponBladeInst.setMatrixAt(idx, _mat4);
        this.weaponBladeInst.setColorAt(idx, s.hitFlash > 0.35 ? COLOR_HIT_FLASH : COLOR_ALLY_HELM);
      } else {
        this.hideMatrix(this.weaponShaftInst, idx);
        this.hideMatrix(this.weaponBladeInst, idx);
      }

      if (s.bannerBearer && alive && !s.state.detached[44]) {
        _pos.set(s.x, s.y + 2.75 * unitScale + Math.sin(tSec * 4 + idx) * 0.06, s.z);
        _euler.set(0, s.yaw + Math.sin(tSec * 3.5) * 0.15, 0);
        _quat.setFromEuler(_euler);
        _scale.set(unitScale, unitScale, unitScale);
        _mat4.compose(_pos, _quat, _scale);
        this.bannerInst.setMatrixAt(idx, _mat4);
        this.bannerInst.setColorAt(idx, isIron ? COLOR_ROLE_BANNER_ALLY : COLOR_ROLE_BANNER_ENEMY);
      } else {
        this.hideMatrix(this.bannerInst, idx);
      }

      if (isAlly && alive && (s.behavior === 'recharge' || s.behavior === 'resting')) {
        _pos.set(s.x, 0.055, s.z);
        _quat.identity();
        const pulse = s.behavior === 'resting' ? 1.0 + Math.sin(tSec * 6 + idx) * 0.12 : 0.85;
        _scale.set(pulse, 1, pulse);
        _mat4.compose(_pos, _quat, _scale);
        this.healRingInst.setMatrixAt(idx, _mat4);
        this.healRingInst.setColorAt(idx, COLOR_HEAL_RING);
      } else {
        this.hideMatrix(this.healRingInst, idx);
      }

      // Floating Overhead Health Meter above every alive unit!
      if (alive) {
        const hpRatio = Math.max(0.02, Math.min(1, s.hp / Math.max(1, s.maxHp)));
        const barY = s.y + 2.15 * unitScale + bob;
        _pos.set(s.x, barY, s.z);
        _quat.copy(this.camera.quaternion);
        const bw = s.archetype === 'brute' ? 1.38 : s.archetype === 'mortar' ? 1.25 : 1.0;
        _scale.set(bw, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.hpBarBgInst.setMatrixAt(idx, _mat4);
        this.hpBarBgInst.setColorAt(idx, COLOR_HP_BG);

        _scale.set(bw * hpRatio, 1, 1);
        // Anchor left edge cleanly by shifting along camera's right vector!
        const shift = -0.49 * bw * (1 - hpRatio);
        _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
        _pos.set(s.x + _camRight.x * shift, barY + _camRight.y * shift, s.z + _camRight.z * shift);
        _mat4.compose(_pos, _quat, _scale);
        this.hpBarFillInst.setMatrixAt(idx, _mat4);
        this.hpBarFillInst.setColorAt(
          idx,
          isAlly
            ? hpRatio < 0.42
              ? COLOR_HP_ALLY_LOW
              : COLOR_HP_ALLY
            : s.archetype === 'brute'
              ? COLOR_HP_BRUTE
              : s.stationary
                ? COLOR_HP_STATIONARY
                : COLOR_HP_ENEMY,
        );
      } else {
        this.hideMatrix(this.hpBarBgInst, idx);
        this.hideMatrix(this.hpBarFillInst, idx);
      }

      // Ground contact shadow (shrinks subtly while launched airborne!)
      const airShrink = Math.max(0.45, 1 - s.y * 0.09);
      _pos.set(s.x, 0.028, s.z);
      _quat.identity();
      _scale.set((alive ? 1 : 0.72) * unitScale * airShrink, 1, (alive ? 1 : 0.72) * unitScale * airShrink);
      _mat4.compose(_pos, _quat, _scale);
      this.shadowInst.setMatrixAt(idx, _mat4);

      idx++;
    }

    for (let i = idx; i < MAX_SOLDIERS; i++) {
      this.hideMatrix(this.legLInst, i);
      this.hideMatrix(this.legRInst, i);
      this.hideMatrix(this.tunicInst, i);
      this.hideMatrix(this.torsoInst, i);
      this.hideMatrix(this.pauldronLInst, i);
      this.hideMatrix(this.pauldronRInst, i);
      this.hideMatrix(this.headInst, i);
      this.hideMatrix(this.helmInst, i);
      this.hideMatrix(this.shieldInst, i);
      this.hideMatrix(this.weaponShaftInst, i);
      this.hideMatrix(this.weaponBladeInst, i);
      this.hideMatrix(this.bannerInst, i);
      this.hideMatrix(this.shadowInst, i);
      this.hideMatrix(this.healRingInst, i);
      this.hideMatrix(this.hpBarBgInst, i);
      this.hideMatrix(this.hpBarFillInst, i);
    }

    for (const m of [
      this.legLInst,
      this.legRInst,
      this.tunicInst,
      this.torsoInst,
      this.pauldronLInst,
      this.pauldronRInst,
      this.headInst,
      this.helmInst,
      this.shieldInst,
      this.weaponShaftInst,
      this.weaponBladeInst,
      this.bannerInst,
      this.shadowInst,
      this.healRingInst,
      this.hpBarBgInst,
      this.hpBarFillInst,
    ]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    this.syncDynamicEffects();
  }

  private hideMatrix(mesh: THREE.InstancedMesh, i: number): void {
    _pos.set(0, -999, 0);
    _quat.identity();
    _scale.set(0, 0, 0);
    _mat4.compose(_pos, _quat, _scale);
    mesh.setMatrixAt(i, _mat4);
  }

  private syncDynamicEffects(): void {
    while (this.cleaveMeshes.length < this.sim.cleaves.length) {
      const geo = new THREE.RingGeometry(0.82, 1.0, 22, 1, -0.82, 1.64);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: 0xf5c465,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.scene.add(m);
      this.cleaveMeshes.push(m);
    }
    for (let i = 0; i < this.cleaveMeshes.length; i++) {
      const m = this.cleaveMeshes[i];
      const c = this.sim.cleaves[i];
      if (!c) {
        m.visible = false;
        continue;
      }
      const p = c.age / c.duration;
      m.visible = true;
      m.position.set(c.x, 1.25, c.z);
      m.rotation.y = c.yaw - Math.PI / 2;
      m.scale.set(c.radius * (0.78 + p * 0.38), 1, c.radius * (0.78 + p * 0.38));
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(c.color);
      mat.opacity = (1 - p) * 0.92;
    }

    while (this.ringMeshes.length < this.sim.rings.length) {
      const geo = new THREE.RingGeometry(0.82, 1.0, 32);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: 0xff6f1f,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.scene.add(m);
      this.ringMeshes.push(m);
    }
    for (let i = 0; i < this.ringMeshes.length; i++) {
      const m = this.ringMeshes[i];
      const r = this.sim.rings[i];
      if (!r) {
        m.visible = false;
        continue;
      }
      const p = r.age / r.duration;
      const rad = Math.max(0.25, r.maxRadius * p);
      m.visible = true;
      m.position.set(r.x, 0.08, r.z);
      m.scale.set(rad, 1, rad);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(r.color);
      mat.opacity = (1 - p) * 0.9;
    }

    const boulders = this.sim.projectiles.filter((p) => p.kind === 'boulder' || p.kind === 'mortar');
    const bolts = this.sim.projectiles.filter((p) => p.kind === 'bolt');

    while (this.boulderMeshes.length < boulders.length) {
      const m = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.66, 0),
        new THREE.MeshStandardMaterial({
          color: 0x3b2820,
          emissive: 0xff5a1f,
          emissiveIntensity: 1.6,
          roughness: 0.55,
        }),
      );
      this.scene.add(m);
      this.boulderMeshes.push(m);
    }
    for (let i = 0; i < this.boulderMeshes.length; i++) {
      const m = this.boulderMeshes[i];
      const p = boulders[i];
      if (!p) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(p.x, p.y, p.z);
      m.rotation.x += 0.14;
      m.rotation.z += 0.09;
    }

    while (this.arrowMeshes.length < bolts.length) {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.14, 2.35, 6),
        new THREE.MeshBasicMaterial({
          color: 0xffb347,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      this.scene.add(m);
      this.arrowMeshes.push(m);
    }
    for (let i = 0; i < this.arrowMeshes.length; i++) {
      const m = this.arrowMeshes[i];
      const p = bolts[i];
      if (!p) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(p.x, p.y, p.z);
      const tNext = Math.min(1, p.progress + 0.04);
      const nx = p.startX + (p.targetX - p.startX) * tNext;
      const nz = p.startZ + (p.targetZ - p.startZ) * tNext;
      const ny = Math.sin(tNext * Math.PI) * 3.2;
      m.lookAt(nx, ny, nz);
      m.rotateX(Math.PI / 2);
    }

    while (this.lootMeshes.length < this.sim.lootDrops.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 9.8),
        new THREE.MeshBasicMaterial({
          map: this.lootBeamTex,
          color: 0xff8c1a,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.scene.add(m);
      this.lootMeshes.push(m);
    }
    for (let i = 0; i < this.lootMeshes.length; i++) {
      const m = this.lootMeshes[i];
      const d = this.sim.lootDrops[i];
      if (!d) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(d.x, 4.9, d.z);
      m.quaternion.copy(this.camera.quaternion);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(RARITY_COLOR[d.item.rarity]);
      mat.opacity = 0.78 + Math.sin(d.age * 5.2) * 0.16;
    }

    // Glowing post-kill Restore Orbs (Hero Heal crimson, Unit Heal emerald, Unit Count gold!)
    while (this.orbMeshes.length < this.sim.restoreOrbs.length) {
      const orbMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.46, 1),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.92,
        }),
      );
      this.scene.add(orbMesh);
      this.orbMeshes.push(orbMesh);
    }
    for (let i = 0; i < this.orbMeshes.length; i++) {
      const m = this.orbMeshes[i];
      const o = this.sim.restoreOrbs[i];
      if (!o) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const orbT = this.sim.elapsedSeconds;
      m.position.set(o.x, 1.0 + Math.sin(orbT * 5 + o.id) * 0.25, o.z);
      m.rotation.y = orbT * 2.8 + o.id;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(o.kind === 'hero_heal' ? 0xf87171 : o.kind === 'unit_heal' ? 0x4ade80 : 0xfde047);
    }
  }

  private updateCamera(dt: number, tSec: number): void {
    this.zoomDist += (this.desiredZoom - this.zoomDist) * (1 - Math.exp(-6 * dt));

    if (this.sim.phase === 'title') {
      const drift = Math.sin(tSec * 0.15) * 3.2;
      this.camera.position.set(-15.5 + drift, 18.5, 26.5);
      this.camera.lookAt(1.8, 2.2, -0.5);
      return;
    }

    const cmd = this.sim.commander;
    this.camTargetX += (cmd.x + 1.0 - this.camTargetX) * (1 - Math.exp(-5.5 * dt));
    this.camTargetZ += (cmd.z - 3.6 - this.camTargetZ) * (1 - Math.exp(-5.5 * dt));

    const shake = this.sim.trauma * this.sim.trauma * 0.95;
    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake;

    this.camera.position.set(
      this.camTargetX - this.zoomDist * 0.44 + sx,
      this.zoomDist * 0.66 + sy,
      this.camTargetZ + this.zoomDist * 0.72,
    );
    this.camera.lookAt(this.camTargetX + 0.8, 1.5, this.camTargetZ - 1.5);
  }

  private projectCallouts(): ProjectedCallout[] {
    const out: ProjectedCallout[] = [];
    const w = this.mount.clientWidth || window.innerWidth;
    const h = this.mount.clientHeight || window.innerHeight;
    const v = new THREE.Vector3();
    for (const c of this.sim.callouts) {
      v.set(c.x, c.y, c.z).project(this.camera);
      if (v.z < -1 || v.z > 1) continue;
      out.push({
        id: c.id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        text: c.text,
        color: c.color,
        opacity: Math.max(0, 1 - c.age / c.duration),
        isCrit: c.text.includes('CRIT') || c.text.includes('LAUNCHED') || c.text.includes('DESTROYED'),
      });
    }
    return out;
  }

  private projectLootLabels(): ProjectedLootLabel[] {
    const out: ProjectedLootLabel[] = [];
    const w = this.mount.clientWidth || window.innerWidth;
    const h = this.mount.clientHeight || window.innerHeight;
    const v = new THREE.Vector3();
    for (const d of this.sim.lootDrops) {
      v.set(d.x, 3.1, d.z).project(this.camera);
      if (v.z < -1 || v.z > 1) continue;
      out.push({
        id: d.id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        name: d.item.name.toUpperCase(),
        color: RARITY_COLOR[d.item.rarity],
      });
    }
    return out;
  }

  private syncBodyDataset(): void {
    const mapped =
      this.sim.phase === 'victory' || this.sim.phase === 'defeat' ? 'gameover' : this.sim.phase;
    document.body.dataset.state = mapped;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (this.keyCaptureActive) return;
    // Rebound keys arrive here as the default code of their action.
    const code = translateKey(this.keyTranslation, e.code);

    this.audio.unlock();

    if (this.sim.phase === 'title' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.sim.phase === 'playing' || this.sim.phase === 'paused') {
        this.sim.togglePause();
        this.syncBodyDataset();
        this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
      }
      return;
    }

    if (code === 'KeyM') {
      const m = this.audio.toggleMute();
      this.callbacks.onAudioMuteChange?.(m);
      return;
    }

    if (code === 'KeyI') {
      this.callbacks.onToggleSanctum?.();
      return;
    }

    if (code === 'KeyU') {
      this.callbacks.onToggleUpgrades?.();
      return;
    }

    if (code === 'KeyG') {
      if (this.sim.phase === 'playing') this.callbacks.onToggleOrders?.();
      return;
    }

    if (code === 'KeyC') {
      this.callbacks.onToggleCodex?.();
      return;
    }

    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      this.mouseAimActive = false;
    }

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      this.edge.add(code);
      if (this.sim.phase === 'playing') {
        if (code === 'Digit1') this.sim.setFormation(FormationShape.ShieldWall);
        else if (code === 'Digit2') this.sim.setFormation(FormationShape.Wedge);
        else if (code === 'Digit3') this.sim.setFormation(FormationShape.Crescent);
        else if (code === 'Digit4') this.sim.setFormation(FormationShape.Ring);
        else if (code === 'KeyZ') this.sim.setStance(CombatStance.Advance);
        else if (code === 'KeyX') this.sim.setStance(CombatStance.Braced);
        else if (code === 'KeyV') this.sim.setStance(CombatStance.Charging);
        else if (code === 'KeyB') this.sim.setStance(CombatStance.Rally);
        else if (code === 'KeyH') this.sim.recallWoundedToPub();
      }
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(translateKey(this.keyTranslation, e.code));
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement && !this.mouseDownLeft) return;
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    if (this.mouseDownLeft) {
      this.mouseAimActive = true;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement) {
      this.mouseAimActive = false;
      return;
    }
    this.audio.unlock();
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    this.mouseAimActive = true;
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.edge.add('SKILL_cleave');
    } else if (e.button === 2 && this.sim.phase === 'playing') {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit)) {
        this.sim.setSquadAnchor(this.rayHit.x, this.rayHit.z);
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (e.target !== this.renderer.domElement) return;
    this.desiredZoom = Math.min(48, Math.max(15, this.desiredZoom + Math.sign(e.deltaY) * 2.5));
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(320, this.mount.clientWidth || window.innerWidth);
    const h = Math.max(240, this.mount.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private onBlur = (): void => {
    // Pause when the window loses focus or the tab is hidden, so the battle
    // doesn't carry on unseen. Coming back leaves it paused until the player resumes.
    if (this.sim.phase === 'playing' && (document.hidden || !document.hasFocus())) {
      this.sim.togglePause();
      this.syncBodyDataset();
      this.callbacks.onHudUpdate(this.sim.getHudSnapshot());
    }
    this.keys.clear();
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualBrace = false;
    this.mouseDownLeft = false;
    this.mouseAimActive = false;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);

    this.lootBeamTex.dispose();
    this.squadBannerTex.dispose();
    this.commanderRig.dispose();
    this.env.dispose();
    this.bloodPool.dispose();
    this.sparkPool.dispose();
    this.debrisPool.dispose();
    for (const m of this.orbMeshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.orbMeshes.length = 0;
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }
}
