// Procedural canvas textures for BreachLedger: loot beams, heraldic banners,
// the commander's aura and smoke puffs. (An unused sprite-sheet loader that
// lived here was removed; soldiers are 3D models.)

import * as THREE from 'three';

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
