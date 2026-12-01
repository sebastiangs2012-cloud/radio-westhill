import * as THREE from 'three';
import type { ArtworkTheme, PodcastEpisode } from './jukeboxLogic';

const THEME_COLORS: Record<
  ArtworkTheme,
  { bg: string; ring: string; accent: string; ink: string }
> = {
  medianoche: { bg: '#2A0E22', ring: '#FF2E7E', accent: '#FF9E2C', ink: '#FFF5EB' },
  vinilo: { bg: '#2C180E', ring: '#FF9E2C', accent: '#F5EFE6', ink: '#FFF7ED' },
  orbital: { bg: '#0A2528', ring: '#2CE6C8', accent: '#FF9E2C', ink: '#ECFEFF' },
  cafeteria: { bg: '#281326', ring: '#FF6B4A', accent: '#2CE6C8', ink: '#FFF1F2' },
  drive: { bg: '#0E2433', ring: '#2CE6C8', accent: '#FF9E2C', ink: '#F0F9FF' },
};

/**
 * Generates a high-frequency radial vinyl groove normal + roughness texture on Canvas
 * so directional & studio lights cast authentic anisotropic vinyl rings.
 */
export function createVinylGrooveTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#070609';
  cCtx.fillRect(0, 0, size, size);

  // Classic vinyl radial sheen bow-tie gradient for authentic 3D wax highlights
  const sheenGrad = cCtx.createConicGradient(0.45, cx, cy);
  sheenGrad.addColorStop(0.0, 'rgba(255,255,255,0.08)');
  sheenGrad.addColorStop(0.14, 'rgba(255,255,255,0.0)');
  sheenGrad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  sheenGrad.addColorStop(0.64, 'rgba(255,255,255,0.0)');
  sheenGrad.addColorStop(1.0, 'rgba(255,255,255,0.08)');
  cCtx.fillStyle = sheenGrad;
  cCtx.beginPath();
  cCtx.arc(cx, cy, 248, 0, Math.PI * 2);
  cCtx.fill();

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  // Concentric micro-grooves + silent track dividers
  for (let r = 84; r < 246; r += 2.2) {
    const isTrackGap = Math.abs((r - 115) % 44) < 3;

    cCtx.strokeStyle = isTrackGap
      ? 'rgba(180, 175, 195, 0.22)'
      : r % 4.4 < 2.2
        ? 'rgba(255, 255, 255, 0.055)'
        : 'rgba(0, 0, 0, 0.35)';
    cCtx.lineWidth = isTrackGap ? 1.8 : 1;
    cCtx.beginPath();
    cCtx.arc(cx, cy, r, 0, Math.PI * 2);
    cCtx.stroke();

    const lum = isTrackGap ? 230 : 100 + Math.round(Math.sin(r * 1.9) * 58);
    bCtx.strokeStyle = `rgb(${lum},${lum},${lum})`;
    bCtx.lineWidth = isTrackGap ? 2 : 1;
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.stroke();

    const rVal = isTrackGap ? 30 : 62 + Math.round(Math.cos(r * 1.3) * 26);
    rCtx.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.lineWidth = isTrackGap ? 2 : 1;
    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.stroke();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Generates an episode-specific 33 RPM center paper label texture in sRGB space.
 */
export function createVinylLabelTexture(
  episode: PodcastEpisode | null,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const palette = episode
    ? THEME_COLORS[episode.artworkTheme] || THEME_COLORS.medianoche
    : THEME_COLORS.vinilo;

  // Base label disc
  const grad = ctx.createRadialGradient(cx, cy, 30, cx, cy, 250);
  grad.addColorStop(0, palette.bg);
  grad.addColorStop(1, '#0F0B12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Outer & inner decorative rings
  ctx.strokeStyle = palette.ring;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();

  // Top brand arc label
  ctx.fillStyle = palette.accent;
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RADIO WESTHILL · 33 RPM', cx, 120);

  if (episode) {
    // Episode Code & Show
    ctx.fillStyle = palette.ink;
    ctx.font = '800 54px "Big Shoulders Display", sans-serif';
    ctx.fillText(episode.code, cx, 194);

    // Title (truncated cleanly)
    const cleanTitle =
      episode.title.length > 26 ? `${episode.title.slice(0, 24)}…` : episode.title;
    ctx.fillStyle = palette.ink;
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cleanTitle, cx, 355);

    ctx.fillStyle = palette.ring;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    const cleanShow =
      episode.showName.length > 28 ? `${episode.showName.slice(0, 26)}…` : episode.showName;
    ctx.fillText(cleanShow.toUpperCase(), cx, 392);
  } else {
    ctx.fillStyle = palette.ink;
    ctx.font = '800 44px "Big Shoulders Display", sans-serif';
    ctx.fillText('SIN DISCO', cx, 194);

    ctx.fillStyle = palette.ink;
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CONECTA PODCAST 2026', cx, 355);

    ctx.fillStyle = palette.ring;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('O CARGA UN MP4 LOCAL', cx, 392);
  }

  // Center spindle cutout shadow ring
  ctx.fillStyle = '#09070B';
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates brushed dark walnut / woodgrain texture for the jukebox turntable plinth.
 */
export function createWalnutCabinetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#231410';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    const shade = 24 + Math.round(Math.sin(y * 0.14) * 8 + Math.cos(y * 0.43) * 5);
    ctx.fillStyle = `rgba(${shade + 18}, ${shade}, ${Math.max(8, shade - 6)}, 0.45)`;
    ctx.fillRect(0, y, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}
