// Offscreen canvas processor for the user's attached isometric halberdier sprite sheet
// (`/assets/aistudio/7E37D944-6E8D-4C07-9448-7D869979C91D_d4734334.jpeg`).
// Detects the 8x4 frame grid, skips row header labels, flood-fill removes the off-white
// studio background while keeping armor highlights intact, and packs a clean transparent
// atlas texture for animated camera-facing warband billboards.

import * as THREE from 'three';

export const SPRITE_COLS = 8;
export const SPRITE_ROWS = 4;
export const ROW_FRAME_COUNTS = [8, 8, 6, 8] as const; // run, attack, hurt, death

export interface SpriteAtlasHandle {
  texture: THREE.CanvasTexture;
  loaded: boolean;
  ready: Promise<boolean>;
  dispose: () => void;
}

const SHEET_URL = '/assets/aistudio/7E37D944-6E8D-4C07-9448-7D869979C91D_d4734334.jpeg';
const CELL_OUT = 128; // Clean power-of-two friendly tile size (1024x512 atlas)

function isLightBgPixel(r: number, g: number, b: number): boolean {
  const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
  const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
  const sat = maxC - minC;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  // Background is pale neutral gray/white grid paper (high lum, low saturation).
  // Armor steel highlights are surrounded by dark outlines so flood-fill preserves them!
  return lum >= 198 && sat <= 26;
}

function isGridLineOrTextBand(r: number, g: number, b: number): boolean {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC - minC <= 22 && lum >= 145;
}

function cleanCellToCanvas(
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  outCtx: CanvasRenderingContext2D,
  dx: number,
  dy: number,
): void {
  const tmp = document.createElement('canvas');
  tmp.width = CELL_OUT;
  tmp.height = CELL_OUT;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  // Draw cropped cell centered with aspect preserved, bottom-aligned so feet touch ground cleanly
  const scale = Math.min((CELL_OUT - 6) / sw, (CELL_OUT - 6) / sh);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  const ox = Math.round((CELL_OUT - dw) * 0.5);
  const oy = Math.round(CELL_OUT - dh - 2);
  ctx.drawImage(src, sx, sy, sw, sh, ox, oy, dw, dh);

  const img = ctx.getImageData(0, 0, CELL_OUT, CELL_OUT);
  const data = img.data;
  const w = CELL_OUT;
  const h = CELL_OUT;

  // Clear cell frame border edges cleanly (6px inset kills hairline grid boxes)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 6 || x >= w - 6 || y < 6 || y >= h - 6) {
        const idx = (y * w + x) * 4;
        data[idx + 3] = 0;
      }
    }
  }

  // BFS flood-fill from outer border pixels through pale neutral background pixels
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfBg = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    if (data[idx + 3] === 0 || isLightBgPixel(data[idx], data[idx + 1], data[idx + 2])) {
      visited[p] = 1;
      data[idx + 3] = 0;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, 6);
    pushIfBg(x, h - 1);
    pushIfBg(x, h - 7);
  }
  for (let y = 0; y < h; y++) {
    pushIfBg(0, y);
    pushIfBg(6, y);
    pushIfBg(w - 1, y);
    pushIfBg(w - 7, y);
  }

  // 4-neighbor expansion
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) pushIfBg(x - 1, y);
    if (x + 1 < w) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y + 1 < h) pushIfBg(x, y + 1);
  }

  // Remove any soft pale interior shadow puddles under feet + stray text specks near top
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (visited[p]) continue;
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Erase stray dark grayscale text letters lingering in the top 15% strip
      if (y < Math.round(h * 0.15) && sat < 18) {
        data[idx + 3] = 0;
        continue;
      }
      // Erase thin vertical/horizontal gray grid lines touching edges
      if ((x < 10 || x > w - 10) && sat < 18 && lum > 110) {
        data[idx + 3] = 0;
        continue;
      }
      if (lum > 184 && sat < 26) {
        const touchBg =
          (x > 0 && visited[p - 1]) ||
          (x + 1 < w && visited[p + 1]) ||
          (y > 0 && visited[p - w]) ||
          (y + 1 < h && visited[p + w]);
        if (touchBg) {
          data[idx + 3] = Math.min(data[idx + 3], 40);
        }
      }
      if (y > h - 18 && lum > 148 && sat < 20) {
        data[idx + 3] = Math.round(data[idx + 3] * 0.2);
      }
    }
  }

  // Keep only the largest connected silhouette blob so floating text labels vanish completely
  const compId = new Int32Array(w * h);
  let bestComp = 0;
  let bestSize = 0;
  let nextComp = 1;
  const bfsQ = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (compId[i] !== 0 || data[i * 4 + 3] < 48) continue;
    const cid = nextComp++;
    let qh = 0;
    let qt = 0;
    bfsQ[qt++] = i;
    compId[i] = cid;
    while (qh < qt) {
      const p = bfsQ[qh++];
      const px = p % w;
      const py = (p - px) / w;
      if (px > 0 && compId[p - 1] === 0 && data[(p - 1) * 4 + 3] >= 48) {
        compId[p - 1] = cid;
        bfsQ[qt++] = p - 1;
      }
      if (px + 1 < w && compId[p + 1] === 0 && data[(p + 1) * 4 + 3] >= 48) {
        compId[p + 1] = cid;
        bfsQ[qt++] = p + 1;
      }
      if (py > 0 && compId[p - w] === 0 && data[(p - w) * 4 + 3] >= 48) {
        compId[p - w] = cid;
        bfsQ[qt++] = p - w;
      }
      if (py + 1 < h && compId[p + w] === 0 && data[(p + w) * 4 + 3] >= 48) {
        compId[p + w] = cid;
        bfsQ[qt++] = p + w;
      }
    }
    if (qt > bestSize) {
      bestSize = qt;
      bestComp = cid;
    }
  }
  // Remove tiny disconnected islands (< 8% of largest blob) — kills all stray labels & dust
  const minKeep = Math.max(80, Math.floor(bestSize * 0.08));
  const compCounts = new Int32Array(nextComp);
  for (let i = 0; i < w * h; i++) {
    if (compId[i] > 0) compCounts[compId[i]]++;
  }
  for (let i = 0; i < w * h; i++) {
    const c = compId[i];
    if (c === 0 || (c !== bestComp && compCounts[c] < minKeep)) {
      if (c > 0 && compCounts[c] < minKeep) data[i * 4 + 3] = 0;
    }
  }

  // Slight defringe pass for crisp dark-courtyard edges
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const idx = p * 4;
      if (data[idx + 3] === 0) continue;
      const nClear =
        (data[(p - 1) * 4 + 3] === 0 ? 1 : 0) +
        (data[(p + 1) * 4 + 3] === 0 ? 1 : 0) +
        (data[(p - w) * 4 + 3] === 0 ? 1 : 0) +
        (data[(p + w) * 4 + 3] === 0 ? 1 : 0);
      if (nClear >= 2) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 160) {
          data[idx + 3] = 0;
        } else {
          data[idx] = Math.round(r * 0.72);
          data[idx + 1] = Math.round(g * 0.7);
          data[idx + 2] = Math.round(b * 0.75);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  outCtx.drawImage(tmp, dx, dy);
}

export function loadHalberdierSpriteAtlas(): SpriteAtlasHandle {
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = SPRITE_COLS * CELL_OUT; // 1024
  atlasCanvas.height = SPRITE_ROWS * CELL_OUT; // 512
  const outCtx = atlasCanvas.getContext('2d')!;
  outCtx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

  const texture = new THREE.CanvasTexture(atlasCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const handle: SpriteAtlasHandle = {
    texture,
    loaded: false,
    ready: Promise.resolve(false),
    dispose: () => {
      texture.dispose();
    },
  };

  handle.ready = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth;
        srcCanvas.height = img.naturalHeight;
        const sCtx = srcCanvas.getContext('2d');
        if (!sCtx) {
          resolve(false);
          return;
        }
        sCtx.drawImage(img, 0, 0);

        const W = srcCanvas.width; // 1344
        const H = srcCanvas.height; // 756
        const rowH = H / SPRITE_ROWS; // 189
        const colW = W / SPRITE_COLS; // 168

        // Skip text banner row header cleanly + trim horizontal grid dividers
        const labelPadTop = Math.round(rowH * 0.195);
        const padBottom = Math.round(rowH * 0.045);
        const padX = Math.round(colW * 0.055);

        for (let row = 0; row < SPRITE_ROWS; row++) {
          const maxFrames = ROW_FRAME_COUNTS[row];
          for (let col = 0; col < maxFrames; col++) {
            const sx = Math.round(col * colW + padX);
            const sy = Math.round(row * rowH + labelPadTop);
            const sw = Math.round(colW - padX * 2);
            const sh = Math.round(rowH - labelPadTop - padBottom);
            cleanCellToCanvas(srcCanvas, sx, sy, sw, sh, outCtx, col * CELL_OUT, row * CELL_OUT);
          }
        }

        texture.needsUpdate = true;
        handle.loaded = true;
        resolve(true);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = SHEET_URL;
  });

  return handle;
}

/**
 * Vertical alpha-fading glowing orange Diablo IV legendary loot beam texture.
 */
export function createLootBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const gradY = ctx.createLinearGradient(0, 256, 0, 0);
  gradY.addColorStop(0, 'rgba(255, 225, 145, 0.95)');
  gradY.addColorStop(0.18, 'rgba(255, 140, 26, 0.82)');
  gradY.addColorStop(0.55, 'rgba(235, 95, 12, 0.36)');
  gradY.addColorStop(1, 'rgba(235, 80, 10, 0)');
  ctx.fillStyle = gradY;
  ctx.fillRect(0, 0, 64, 256);

  // Soft horizontal core falloff via destination-in mask
  ctx.globalCompositeOperation = 'destination-in';
  const gradX = ctx.createLinearGradient(0, 0, 64, 0);
  gradX.addColorStop(0, 'rgba(0,0,0,0)');
  gradX.addColorStop(0.32, 'rgba(0,0,0,0.45)');
  gradX.addColorStop(0.5, 'rgba(0,0,0,1)');
  gradX.addColorStop(0.68, 'rgba(0,0,0,0.45)');
  gradX.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradX;
  ctx.fillRect(0, 0, 64, 256);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a crisp heraldic gothic banner CanvasTexture (torn deep purple banner with golden
 * quartered shield crest matching the target screenshot).
 */
export function createHeraldicBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Torn pennant silhouette
  ctx.beginPath();
  ctx.moveTo(14, 8);
  ctx.lineTo(242, 8);
  ctx.lineTo(242, 430);
  ctx.lineTo(192, 490);
  ctx.lineTo(155, 442);
  ctx.lineTo(128, 502);
  ctx.lineTo(94, 438);
  ctx.lineTo(54, 486);
  ctx.lineTo(14, 422);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0, '#5a1d6f');
  grad.addColorStop(0.5, '#3f1252');
  grad.addColorStop(1, '#260b34');
  ctx.fillStyle = grad;
  ctx.fill();

  // Golden border trim
  ctx.strokeStyle = '#c8953a';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Vertical crease folds / grime
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(58, 12, 16, 440);
  ctx.fillRect(178, 12, 14, 430);
  ctx.fillStyle = 'rgba(255,210,130,0.08)';
  ctx.fillRect(114, 12, 28, 430);

  // Quartered medieval heraldic crest shield in upper center
  const sx = 68;
  const sy = 108;
  const sw = 120;
  const sh = 148;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + sw, sy);
  ctx.lineTo(sx + sw, sy + sh * 0.62);
  ctx.quadraticCurveTo(sx + sw, sy + sh * 0.9, sx + sw / 2, sy + sh);
  ctx.quadraticCurveTo(sx, sy + sh * 0.9, sx, sy + sh * 0.62);
  ctx.closePath();
  ctx.clip();

  // Quarters
  ctx.fillStyle = '#c9973b';
  ctx.fillRect(sx, sy, sw / 2, sh / 2);
  ctx.fillStyle = '#731d28';
  ctx.fillRect(sx + sw / 2, sy, sw / 2, sh / 2);
  ctx.fillStyle = '#731d28';
  ctx.fillRect(sx, sy + sh / 2, sw / 2, sh / 2);
  ctx.fillStyle = '#c9973b';
  ctx.fillRect(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2);

  // Cross emblem
  ctx.fillStyle = '#f2c977';
  ctx.fillRect(sx + sw / 2 - 5, sy, 10, sh);
  ctx.fillRect(sx, sy + sh / 2 - 5, sw, 10);
  ctx.restore();

  // Shield gold rim
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + sw, sy);
  ctx.lineTo(sx + sw, sy + sh * 0.62);
  ctx.quadraticCurveTo(sx + sw, sy + sh * 0.9, sx + sw / 2, sy + sh);
  ctx.quadraticCurveTo(sx, sy + sh * 0.9, sx, sy + sh * 0.62);
  ctx.closePath();
  ctx.strokeStyle = '#e5b860';
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Glowing amber tactical rune aura texture painted under the Commander's feet.
 */
export function createCommanderAuraTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  // Soft warm glow core
  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 122);
  rad.addColorStop(0, 'rgba(255, 210, 105, 0.32)');
  rad.addColorStop(0.62, 'rgba(245, 165, 50, 0.16)');
  rad.addColorStop(0.76, 'rgba(255, 215, 110, 0.55)');
  rad.addColorStop(0.84, 'rgba(255, 160, 40, 0.14)');
  rad.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  // Double crisp rune rings
  ctx.strokeStyle = 'rgba(255, 224, 140, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 185, 70, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  // Tactical cardinal chevrons & rune notches
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const isCard = i % 3 === 0;
    ctx.strokeStyle = isCard ? 'rgba(255, 240, 180, 0.95)' : 'rgba(255, 195, 85, 0.55)';
    ctx.lineWidth = isCard ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (isCard ? 66 : 78), cy + Math.sin(a) * (isCard ? 66 : 78));
    ctx.lineTo(cx + Math.cos(a) * (isCard ? 108 : 93), cy + Math.sin(a) * (isCard ? 108 : 93));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft puffy radial smoke/ember puff texture for rising gothic courtyard haze.
 */
export function createSmokePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
  g.addColorStop(0.45, 'rgba(200, 185, 175, 0.25)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
