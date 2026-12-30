// Zero-404 procedural CanvasTexture PBR generators for BreachLedger.

import * as THREE from 'three';

function hash2D(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 0xffffffff;
}

export interface ProceduralTextureSet {
  groundMap: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  stoneWallMap: THREE.CanvasTexture;
  stoneWallBump: THREE.CanvasTexture;
  timberGateMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  bloodSplat: THREE.CanvasTexture;
  heaterShieldCrest: THREE.CanvasTexture;
  pubWallMap: THREE.CanvasTexture;
  roofShingleMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Dark weathered ashlar cobblestone + siege mud
  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = 512;
  groundCanvas.height = 512;
  const gCtx = groundCanvas.getContext('2d')!;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;

  gCtx.fillStyle = '#25262c';
  gCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 8;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const h = hash2D(c + r * 13, r * 29);
      const x = c * cellW + stagger + 2;
      const y = r * cellH + 2;
      const w = cellW - 4;
      const hgt = cellH - 4;

      const base = 42 + Math.floor(h * 18);
      const warm = h > 0.72 ? 6 : 0;
      gCtx.fillStyle = `rgb(${base + warm}, ${base + 1}, ${base + 7})`;
      gCtx.fillRect(x, y, w, hgt);

      // Subtle bevel highlight
      gCtx.strokeStyle = `rgba(210, 214, 224, ${0.06 + h * 0.05})`;
      gCtx.lineWidth = 1.5;
      gCtx.strokeRect(x + 1, y + 1, w - 2, hgt - 2);

      // Bump map stone height
      const bv = 135 + Math.floor(h * 75);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 1, y + 1, w - 2, hgt - 2);
    }
  }

  // Grit & scorch patches
  for (let i = 0; i < 650; i++) {
    const px = hash2D(i, 7) * 512;
    const py = hash2D(i, 19) * 512;
    const r = 1 + hash2D(i, 31) * 4;
    gCtx.fillStyle = hash2D(i, 41) > 0.5 ? 'rgba(18,16,20,0.22)' : 'rgba(90,88,96,0.12)';
    gCtx.fillRect(px, py, r, r);
  }

  const groundMap = new THREE.CanvasTexture(groundCanvas);
  groundMap.colorSpace = THREE.SRGBColorSpace;
  groundMap.wrapS = groundMap.wrapT = THREE.RepeatWrapping;
  groundMap.repeat.set(28, 28);
  groundMap.anisotropy = aniso;

  const groundBump = new THREE.CanvasTexture(bumpCanvas);
  groundBump.wrapS = groundBump.wrapT = THREE.RepeatWrapping;
  groundBump.repeat.set(28, 28);
  groundBump.anisotropy = aniso;

  // 2. Citadel Fortress Masonry
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 256;
  const wCtx = wallCanvas.getContext('2d')!;
  const wbCanvas = document.createElement('canvas');
  wbCanvas.width = 512;
  wbCanvas.height = 256;
  const wbCtx = wbCanvas.getContext('2d')!;

  wCtx.fillStyle = '#1b1d24';
  wCtx.fillRect(0, 0, 512, 256);
  wbCtx.fillStyle = '#2b2b2b';
  wbCtx.fillRect(0, 0, 512, 256);

  for (let r = 0; r < 6; r++) {
    const bh = 256 / 6;
    const st = (r % 2) * 32;
    for (let c = -1; c < 9; c++) {
      const h = hash2D(c * 7 + 5, r * 17 + 3);
      const bx = c * 64 + st + 2;
      const by = r * bh + 2;
      const v = 50 + Math.floor(h * 26);
      wCtx.fillStyle = `rgb(${v + 4}, ${v + 4}, ${v + 12})`;
      wCtx.fillRect(bx, by, 60, bh - 4);
      const bVal = 150 + Math.floor(h * 85);
      wbCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      wbCtx.fillRect(bx + 1, by + 1, 58, bh - 6);
    }
  }

  const stoneWallMap = new THREE.CanvasTexture(wallCanvas);
  stoneWallMap.colorSpace = THREE.SRGBColorSpace;
  stoneWallMap.wrapS = stoneWallMap.wrapT = THREE.RepeatWrapping;
  stoneWallMap.repeat.set(3, 1.5);
  stoneWallMap.anisotropy = aniso;

  const stoneWallBump = new THREE.CanvasTexture(wbCanvas);
  stoneWallBump.wrapS = stoneWallBump.wrapT = THREE.RepeatWrapping;
  stoneWallBump.repeat.set(3, 1.5);

  // 3. Reinforced timber siege gate
  const gateCanvas = document.createElement('canvas');
  gateCanvas.width = 256;
  gateCanvas.height = 256;
  const gtCtx = gateCanvas.getContext('2d')!;
  gtCtx.fillStyle = '#3b2416';
  gtCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const x = p * 32;
    const h = hash2D(p, 55);
    const r = 68 + Math.floor(h * 24);
    const g = 42 + Math.floor(h * 16);
    const b = 26 + Math.floor(h * 10);
    gtCtx.fillStyle = `rgb(${r},${g},${b})`;
    gtCtx.fillRect(x + 1, 0, 30, 256);
  }
  // Iron crossbands + rivets
  gtCtx.fillStyle = '#2c2f36';
  gtCtx.fillRect(0, 42, 256, 20);
  gtCtx.fillRect(0, 128, 256, 22);
  gtCtx.fillRect(0, 206, 256, 18);
  gtCtx.fillStyle = '#6a707c';
  for (let rx = 12; rx < 256; rx += 32) {
    gtCtx.beginPath();
    gtCtx.arc(rx, 52, 4, 0, Math.PI * 2);
    gtCtx.arc(rx, 139, 4, 0, Math.PI * 2);
    gtCtx.arc(rx, 215, 4, 0, Math.PI * 2);
    gtCtx.fill();
  }
  const timberGateMap = new THREE.CanvasTexture(gateCanvas);
  timberGateMap.colorSpace = THREE.SRGBColorSpace;
  timberGateMap.anisotropy = aniso;

  // 4. Radial soft contact shadow disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 64;
  shCanvas.height = 64;
  const sCtx = shCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  // 5. Organic splatter alpha shape
  const blCanvas = document.createElement('canvas');
  blCanvas.width = 128;
  blCanvas.height = 128;
  const blCtx = blCanvas.getContext('2d')!;
  blCtx.clearRect(0, 0, 128, 128);
  blCtx.fillStyle = '#ffffff';
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + hash2D(i, 3) * 0.4;
    const dist = hash2D(i, 9) * 34;
    const rad = 8 + hash2D(i, 17) * 18;
    blCtx.beginPath();
    blCtx.arc(64 + Math.cos(ang) * dist, 64 + Math.sin(ang) * dist, rad, 0, Math.PI * 2);
    blCtx.fill();
  }
  const bloodSplat = new THREE.CanvasTexture(blCanvas);

  // 6. Painted Quartered Red/Gold Heater Shield Crest (neutral white-tinted albedo so instanceColor shifts ally vs enemy!)
  const scCanvas = document.createElement('canvas');
  scCanvas.width = 256;
  scCanvas.height = 256;
  const sc = scCanvas.getContext('2d')!;
  // Base warm crimson & antique gold quartering matching the halberdier sprite
  sc.fillStyle = '#9e1f24';
  sc.fillRect(0, 0, 128, 128);
  sc.fillRect(128, 128, 128, 128);
  sc.fillStyle = '#d9a441';
  sc.fillRect(128, 0, 128, 128);
  sc.fillRect(0, 128, 128, 128);
  // Subtle wood/painted grain
  for (let i = 0; i < 160; i++) {
    sc.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,10,5,0.09)';
    sc.fillRect(hash2D(i, 3) * 256, hash2D(i, 11) * 256, 3, 22);
  }
  // Ornate central cross divider & metallic border trim
  sc.fillStyle = '#5c4119';
  sc.fillRect(122, 0, 12, 256);
  sc.fillRect(0, 122, 256, 12);
  // Fleur / Lion crest emblems in each quadrant
  const drawEmblem = (cx: number, cy: number, color: string) => {
    sc.fillStyle = color;
    sc.beginPath();
    sc.moveTo(cx, cy - 26);
    sc.quadraticCurveTo(cx + 18, cy - 6, cx + 10, cy + 10);
    sc.lineTo(cx + 22, cy + 14);
    sc.lineTo(cx + 6, cy + 20);
    sc.lineTo(cx, cy + 30);
    sc.lineTo(cx - 6, cy + 20);
    sc.lineTo(cx - 22, cy + 14);
    sc.lineTo(cx - 10, cy + 10);
    sc.quadraticCurveTo(cx - 18, cy - 6, cx, cy - 26);
    sc.closePath();
    sc.fill();
  };
  drawEmblem(64, 64, '#e9b957');
  drawEmblem(192, 192, '#e9b957');
  drawEmblem(192, 64, '#7d171c');
  drawEmblem(64, 192, '#7d171c');
  // Outer bevelled steel/gold border frame
  sc.strokeStyle = '#c89b44';
  sc.lineWidth = 18;
  sc.strokeRect(6, 6, 244, 244);
  sc.strokeStyle = '#3a2b14';
  sc.lineWidth = 5;
  sc.strokeRect(16, 16, 224, 224);

  const heaterShieldCrest = new THREE.CanvasTexture(scCanvas);
  heaterShieldCrest.colorSpace = THREE.SRGBColorSpace;
  heaterShieldCrest.anisotropy = aniso;

  // 7. Medieval Tudor half-timber Recharge Pub/Home wall with warm amber hearth windows
  const pwCanvas = document.createElement('canvas');
  pwCanvas.width = 256;
  pwCanvas.height = 256;
  const pw = pwCanvas.getContext('2d')!;
  pw.fillStyle = '#5e5042'; // Weathered warm plaster
  pw.fillRect(0, 0, 256, 256);
  // Subtle plaster mottling
  for (let i = 0; i < 240; i++) {
    const shade = hash2D(i, 19) > 0.5 ? 'rgba(220,196,162,0.08)' : 'rgba(28,22,18,0.12)';
    pw.fillStyle = shade;
    pw.fillRect(hash2D(i, 5) * 256, hash2D(i, 23) * 256, 14, 14);
  }
  // Stone foundation wainscot
  pw.fillStyle = '#3b3733';
  pw.fillRect(0, 178, 256, 78);
  pw.fillStyle = '#2d2926';
  for (let sy = 180; sy < 256; sy += 20) {
    pw.fillRect(0, sy, 256, 2);
  }
  // Dark oak timber framing & diagonal braces
  pw.fillStyle = '#2c1c12';
  pw.fillRect(0, 0, 256, 18);
  pw.fillRect(0, 166, 256, 16);
  pw.fillRect(0, 0, 18, 182);
  pw.fillRect(118, 0, 18, 182);
  pw.fillRect(238, 0, 18, 182);
  pw.lineWidth = 12;
  pw.strokeStyle = '#2c1c12';
  pw.beginPath();
  pw.moveTo(14, 168);
  pw.lineTo(124, 14);
  pw.moveTo(242, 168);
  pw.lineTo(132, 14);
  pw.stroke();
  // Warm glowing leaded tavern windows
  for (const wx of [44, 164]) {
    const wg = pw.createRadialGradient(wx + 24, 90, 4, wx + 24, 90, 34);
    wg.addColorStop(0, '#fff2ad');
    wg.addColorStop(0.55, '#f59e0b');
    wg.addColorStop(1, '#78350f');
    pw.fillStyle = wg;
    pw.fillRect(wx, 62, 48, 56);
    pw.strokeStyle = '#24170e';
    pw.lineWidth = 5;
    pw.strokeRect(wx, 62, 48, 56);
    pw.beginPath();
    pw.moveTo(wx + 24, 62);
    pw.lineTo(wx + 24, 118);
    pw.moveTo(wx, 90);
    pw.lineTo(wx + 48, 90);
    pw.stroke();
  }
  const pubWallMap = new THREE.CanvasTexture(pwCanvas);
  pubWallMap.colorSpace = THREE.SRGBColorSpace;
  pubWallMap.anisotropy = aniso;

  // 8. Dark weathered slate/terracotta shingle roof texture
  const rfCanvas = document.createElement('canvas');
  rfCanvas.width = 256;
  rfCanvas.height = 256;
  const rf = rfCanvas.getContext('2d')!;
  rf.fillStyle = '#2d1c16';
  rf.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 12; r++) {
    const ry = r * 22;
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const h = hash2D(c * 13 + r, r * 7);
      const rv = 58 + Math.floor(h * 32);
      const gv = 32 + Math.floor(h * 18);
      const bv = 26 + Math.floor(h * 16);
      rf.fillStyle = `rgb(${rv},${gv},${bv})`;
      rf.fillRect(c * 32 + off + 1, ry + 1, 30, 20);
      rf.fillStyle = 'rgba(0,0,0,0.32)';
      rf.fillRect(c * 32 + off + 1, ry + 19, 30, 3);
    }
  }
  const roofShingleMap = new THREE.CanvasTexture(rfCanvas);
  roofShingleMap.colorSpace = THREE.SRGBColorSpace;
  roofShingleMap.wrapS = roofShingleMap.wrapT = THREE.RepeatWrapping;
  roofShingleMap.repeat.set(2, 1.5);
  roofShingleMap.anisotropy = aniso;

  return {
    groundMap,
    groundBump,
    stoneWallMap,
    stoneWallBump,
    timberGateMap,
    contactShadow,
    bloodSplat,
    heaterShieldCrest,
    pubWallMap,
    roofShingleMap,
    dispose: () => {
      groundMap.dispose();
      groundBump.dispose();
      stoneWallMap.dispose();
      stoneWallBump.dispose();
      timberGateMap.dispose();
      contactShadow.dispose();
      bloodSplat.dispose();
      heaterShieldCrest.dispose();
      pubWallMap.dispose();
      roofShingleMap.dispose();
    },
  };
}
