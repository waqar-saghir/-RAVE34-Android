import * as THREE from 'three';
import { CarSpec } from '../data/cars';

/** Utility noise */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Converts a grayscale height canvas into a true tangent-space RGB normal map via Sobel gradients */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const dst = outCtx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 3x3 Sobel filter
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, nz);

      const i = (y * w + x) * 4;
      dst.data[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = 4;
  return tex;
}

/** Packed snowy forest road PBR set: albedo + roughness + tangent normal + crevice AO */
export function createSnowRoadTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const c = col.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const r = rough.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const b = bump.getContext('2d')!;

  const ao = document.createElement('canvas');
  ao.width = w;
  ao.height = h;
  const a = ao.getContext('2d')!;

  // Base dark wet-packed winter roadway (cool slate-blue slush/compacted snow — contrasts strongly against bright white snowbanks!)
  c.fillStyle = '#5c697a';
  c.fillRect(0, 0, w, h);
  // Moderate-rough compacted slush base
  r.fillStyle = '#b4b4b4';
  r.fillRect(0, 0, w, h);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);
  a.fillStyle = '#e8e8e8';
  a.fillRect(0, 0, w, h);

  // Crisp bright snowy plowed edges transitioning sharply into darker compact driving lanes
  const edgeGrad = c.createLinearGradient(0, 0, w, 0);
  edgeGrad.addColorStop(0.00, '#dbe6f2');
  edgeGrad.addColorStop(0.06, '#c2d0e0');
  edgeGrad.addColorStop(0.11, '#586678');
  edgeGrad.addColorStop(0.50, '#728296'); // slightly lighter snowy center crown
  edgeGrad.addColorStop(0.89, '#586678');
  edgeGrad.addColorStop(0.94, '#c2d0e0');
  edgeGrad.addColorStop(1.00, '#dbe6f2');
  c.fillStyle = edgeGrad;
  c.fillRect(0, 0, w, h);

  // Darker crevice AO along the plowed snowbank lip for crisp visual road edge!
  const edgeAo = a.createLinearGradient(0, 0, w, 0);
  edgeAo.addColorStop(0.00, '#6a6a6a');
  edgeAo.addColorStop(0.08, '#c8c8c8');
  edgeAo.addColorStop(0.12, '#f0f0f0');
  edgeAo.addColorStop(0.88, '#f0f0f0');
  edgeAo.addColorStop(0.92, '#c8c8c8');
  edgeAo.addColorStop(1.00, '#6a6a6a');
  a.fillStyle = edgeAo;
  a.fillRect(0, 0, w, h);

  // Dashed weathered yellow-amber center line peeking through packed snow (unmistakable road direction!)
  c.fillStyle = 'rgba(235, 192, 98, 0.56)';
  for (let y = 0; y < h; y += 170) {
    c.fillRect(w * 0.5 - 9, y + 20, 18, 86);
  }
  // Subtle broken white outer lane edge lines inside snow lip
  c.fillStyle = 'rgba(235, 242, 250, 0.42)';
  c.fillRect(w * 0.115, 0, 10, h);
  c.fillRect(w * 0.885 - 10, 0, 10, h);

  // Wind ripples & micro snow grain across slush
  for (let i = 0; i < 8500; i++) {
    const x = hash2(i, 1.3) * w;
    const y = hash2(i, 7.9) * h;
    const rw = 8 + hash2(i, 3.1) * 44;
    const rh = 1.5 + hash2(i, 9.2) * 3.5;
    const bright = hash2(i, 5.5) > 0.5;
    c.fillStyle = bright ? 'rgba(220,232,248,0.12)' : 'rgba(26,34,46,0.16)';
    c.fillRect(x, y, rw, rh);
    b.fillStyle = bright ? 'rgba(225,225,225,0.22)' : 'rgba(55,55,55,0.22)';
    b.fillRect(x, y, rw, rh);
    if (bright && i % 5 === 0) {
      r.fillStyle = 'rgba(70,70,70,0.45)';
      r.fillRect(x, y, rw * 0.25, rh);
    }
  }

  // Deep glossy dark wet-asphalt / black-ice tire tracks (high visual contrast + strong planar reflection!)
  const ruts = [0.24, 0.37, 0.63, 0.76];
  for (const pos of ruts) {
    const cx = pos * w;
    const rutGrad = c.createLinearGradient(cx - 56, 0, cx + 56, 0);
    rutGrad.addColorStop(0, 'rgba(26,34,46,0)');
    rutGrad.addColorStop(0.25, 'rgba(28,36,48,0.68)');
    rutGrad.addColorStop(0.5, 'rgba(16,22,32,0.88)');
    rutGrad.addColorStop(0.75, 'rgba(28,36,48,0.68)');
    rutGrad.addColorStop(1, 'rgba(26,34,46,0)');
    c.fillStyle = rutGrad;
    c.fillRect(cx - 56, 0, 112, h);

    // Glossy polished black-ice groove (roughness ~0.08–0.15!)
    const rGrad = r.createLinearGradient(cx - 48, 0, cx + 48, 0);
    rGrad.addColorStop(0, 'rgba(220,220,220,0)');
    rGrad.addColorStop(0.32, 'rgba(42,42,42,0.92)');
    rGrad.addColorStop(0.5, 'rgba(18,18,18,0.98)');
    rGrad.addColorStop(0.68, 'rgba(42,42,42,0.92)');
    rGrad.addColorStop(1, 'rgba(220,220,220,0)');
    r.fillStyle = rGrad;
    r.fillRect(cx - 48, 0, 96, h);

    // Deep depressed groove with plowed lip for strong normal mapping!
    const bGrad = b.createLinearGradient(cx - 56, 0, cx + 56, 0);
    bGrad.addColorStop(0, 'rgba(185,185,185,0)');
    bGrad.addColorStop(0.16, 'rgba(240,240,240,0.72)');
    bGrad.addColorStop(0.5, 'rgba(14,14,14,0.88)');
    bGrad.addColorStop(0.84, 'rgba(240,240,240,0.72)');
    bGrad.addColorStop(1, 'rgba(185,185,185,0)');
    b.fillStyle = bGrad;
    b.fillRect(cx - 56, 0, 112, h);

    // Contact AO inside deep wheel groove
    const aGrad = a.createLinearGradient(cx - 46, 0, cx + 46, 0);
    aGrad.addColorStop(0, 'rgba(240,240,240,0)');
    aGrad.addColorStop(0.5, 'rgba(92,92,92,0.74)');
    aGrad.addColorStop(1, 'rgba(240,240,240,0)');
    a.fillStyle = aGrad;
    a.fillRect(cx - 46, 0, 92, h);
  }

  // Fine chevron tread marks inside icy ruts
  c.strokeStyle = 'rgba(218,230,245,0.16)';
  b.strokeStyle = 'rgba(210,210,210,0.34)';
  c.lineWidth = 2;
  b.lineWidth = 2.5;
  for (let y = 0; y < h; y += 14) {
    for (const pos of ruts) {
      const cx = pos * w;
      c.beginPath();
      c.moveTo(cx - 24, y);
      c.lineTo(cx + 24, y + 6);
      c.stroke();
      b.beginPath();
      b.moveTo(cx - 24, y);
      b.lineTo(cx + 24, y + 6);
      b.stroke();
    }
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(bump, 2.8, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping);

  const aoMap = new THREE.CanvasTexture(ao);
  aoMap.wrapS = THREE.ClampToEdgeWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, normalMap, aoMap, bumpMap };
}

/** Soft pillowy forest snow terrain PBR set */
export function createSnowGroundTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const s = 512;
  const cvs = document.createElement('canvas');
  cvs.width = s;
  cvs.height = s;
  const c = cvs.getContext('2d')!;
  const hCvs = document.createElement('canvas');
  hCvs.width = s;
  hCvs.height = s;
  const hc = hCvs.getContext('2d')!;
  const rCvs = document.createElement('canvas');
  rCvs.width = s;
  rCvs.height = s;
  const rc = rCvs.getContext('2d')!;

  c.fillStyle = '#c8d4e3';
  c.fillRect(0, 0, s, s);
  hc.fillStyle = '#808080';
  hc.fillRect(0, 0, s, s);
  rc.fillStyle = '#e8e8e8';
  rc.fillRect(0, 0, s, s);

  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 2.7) * s;
    const y = hash2(i, 6.1) * s;
    const rad = 5 + hash2(i, 4.4) * 28;
    const light = hash2(i, 9.8) > 0.45;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, light ? 'rgba(240,246,255,0.24)' : 'rgba(116,134,158,0.18)');
    g.addColorStop(1, 'rgba(200,212,227,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();

    const hg = hc.createRadialGradient(x, y, 0, x, y, rad);
    hg.addColorStop(0, light ? 'rgba(220,220,220,0.26)' : 'rgba(40,40,40,0.26)');
    hg.addColorStop(1, 'rgba(128,128,128,0)');
    hc.fillStyle = hg;
    hc.beginPath();
    hc.arc(x, y, rad, 0, Math.PI * 2);
    hc.fill();

    if (light && i % 6 === 0) {
      rc.fillStyle = 'rgba(95,95,95,0.45)';
      rc.fillRect(x, y, 3, 3);
    }
  }
  const map = new THREE.CanvasTexture(cvs);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = heightCanvasToNormalTexture(hCvs, 2.2, THREE.RepeatWrapping, THREE.RepeatWrapping);
  normalMap.repeat.set(6, 6);

  const roughnessMap = new THREE.CanvasTexture(rCvs);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);

  return { map, normalMap, roughnessMap };
}

/** Fine leather/vinyl dashboard normal + roughness textures */
export function createDashGrainTextures(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const s = 256;
  const cvs = document.createElement('canvas');
  cvs.width = s;
  cvs.height = s;
  const c = cvs.getContext('2d')!;
  const rCvs = document.createElement('canvas');
  rCvs.width = s;
  rCvs.height = s;
  const rc = rCvs.getContext('2d')!;

  const img = c.createImageData(s, s);
  const rImg = rc.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const x = i % s;
    const y = Math.floor(i / s);
    const n = hash2(x, y);
    const v = 88 + Math.floor(n * 88);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;

    const rv = 155 + Math.floor(n * 68);
    rImg.data[i * 4] = rv;
    rImg.data[i * 4 + 1] = rv;
    rImg.data[i * 4 + 2] = rv;
    rImg.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  rc.putImageData(rImg, 0, 0);

  const normalMap = heightCanvasToNormalTexture(cvs, 1.8, THREE.RepeatWrapping, THREE.RepeatWrapping);
  normalMap.repeat.set(7, 3);

  const roughnessMap = new THREE.CanvasTexture(rCvs);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(7, 3);

  const bumpMap = new THREE.CanvasTexture(cvs);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(7, 3);

  return { normalMap, roughnessMap, bumpMap };
}

/** Furrowed pine bark normal map */
export function createBarkNormalTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;
  c.fillStyle = '#808080';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 3.3) * w;
    const y = hash2(i, 7.1) * h;
    const bh = 14 + hash2(i, 5.2) * 38;
    const bw = 2 + hash2(i, 1.9) * 5;
    c.fillStyle = hash2(i, 8.4) > 0.5 ? 'rgba(220,220,220,0.45)' : 'rgba(35,35,35,0.5)';
    c.fillRect(x, y, bw, bh);
  }
  return heightCanvasToNormalTexture(cvs, 2.4, THREE.RepeatWrapping, THREE.RepeatWrapping);
}

/** Keep legacy aliases for any caller still importing createSnowGroundTexture/createDashGrainTexture */
export function createSnowGroundTexture(): THREE.CanvasTexture {
  return createSnowGroundTextures().map;
}
export function createDashGrainTexture(): THREE.CanvasTexture {
  return createDashGrainTextures().bumpMap;
}

/** Soft radial glow bokeh sprite (used for streetlights, headlight haze & falling snow) */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  const s = 128;
  const cvs = document.createElement('canvas');
  cvs.width = s;
  cvs.height = s;
  const c = cvs.getContext('2d')!;
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.05)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(cvs);
}

/** Out-of-focus bokeh snowflake circle */
export function createBokehFlakeTexture(): THREE.CanvasTexture {
  const s = 64;
  const cvs = document.createElement('canvas');
  cvs.width = s;
  cvs.height = s;
  const c = cvs.getContext('2d')!;
  const g = c.createRadialGradient(s / 2, s / 2, s * 0.1, s / 2, s / 2, s * 0.48);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.88, 'rgba(255,255,255,0.28)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(cvs);
}

/** Pine bough layered silhouette texture with snow coating */
export function createReflectorTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;
  c.fillStyle = '#dde4ec';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#181c20';
  c.fillRect(0, 34, w, 46);
  c.fillStyle = '#ff4b36';
  c.fillRect(10, 44, w - 20, 26);
  c.fillStyle = '#25292e';
  c.fillRect(0, h - 55, w, 55);
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Rally corner chevron board texture */
export function createChevronTexture(dir: -1 | 1): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;
  c.fillStyle = '#141518';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#ff5a44';
  c.lineWidth = 22;
  c.lineCap = 'square';
  c.lineJoin = 'miter';
  for (let i = -1; i <= 1; i++) {
    const cx = w * 0.5 + i * 74;
    c.beginPath();
    if (dir > 0) {
      c.moveTo(cx - 26, 20);
      c.lineTo(cx + 22, h / 2);
      c.lineTo(cx - 26, h - 20);
    } else {
      c.moveTo(cx + 26, 20);
      c.lineTo(cx - 22, h / 2);
      c.lineTo(cx + 26, h - 20);
    }
    c.stroke();
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Hanging pine-tree air freshener alpha sprite */
export function createAirFreshenerTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 192;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;
  c.clearRect(0, 0, w, h);
  c.fillStyle = '#0e1312';
  c.beginPath();
  // Iconic tiered pine tree silhouette
  c.moveTo(w / 2, 16);
  c.lineTo(w * 0.72, 62);
  c.lineTo(w * 0.60, 62);
  c.lineTo(w * 0.80, 102);
  c.lineTo(w * 0.66, 102);
  c.lineTo(w * 0.88, 148);
  c.lineTo(w * 0.57, 148);
  c.lineTo(w * 0.57, 174);
  c.lineTo(w * 0.43, 174);
  c.lineTo(w * 0.43, 148);
  c.lineTo(w * 0.12, 148);
  c.lineTo(w * 0.34, 102);
  c.lineTo(w * 0.20, 102);
  c.lineTo(w * 0.40, 62);
  c.lineTo(w * 0.28, 62);
  c.closePath();
  c.fill();
  // Subtle rim highlight so tree edge reads against snowy night road
  c.strokeStyle = 'rgba(255,205,155,0.22)';
  c.lineWidth = 2;
  c.stroke();
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** BMW-inspired steering wheel roundel badge */
export function createRoundelTexture(): THREE.CanvasTexture {
  const s = 256;
  const cvs = document.createElement('canvas');
  cvs.width = s;
  cvs.height = s;
  const c = cvs.getContext('2d')!;
  const cx = s / 2;
  const cy = s / 2;
  c.clearRect(0, 0, s, s);
  // Outer chrome ring
  c.fillStyle = '#aeb6bf';
  c.beginPath();
  c.arc(cx, cy, 118, 0, Math.PI * 2);
  c.fill();
  // Black bezel
  c.fillStyle = '#121316';
  c.beginPath();
  c.arc(cx, cy, 108, 0, Math.PI * 2);
  c.fill();
  // Inner quadrants (classic blue & white style)
  c.fillStyle = '#e7edf4';
  c.beginPath();
  c.arc(cx, cy, 74, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#2474b5';
  c.beginPath();
  c.moveTo(cx, cy);
  c.arc(cx, cy, 74, Math.PI, Math.PI * 1.5);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(cx, cy);
  c.arc(cx, cy, 74, 0, Math.PI * 0.5);
  c.closePath();
  c.fill();
  // Crosshair
  c.strokeStyle = '#aeb6bf';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(cx - 74, cy);
  c.lineTo(cx + 74, cy);
  c.moveTo(cx, cy - 74);
  c.lineTo(cx, cy + 74);
  c.stroke();
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dynamic amber-backlit classic BMW analog instrument cluster */
export class ClusterCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  draw(
    car: CarSpec,
    speedKmh: number,
    rpm: number,
    gear: number,
    ignitionState: 'off' | 'cranking' | 'running',
    handbrake: boolean,
    highBeam: boolean,
    absActive: boolean,
  ): void {
    const c = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const powerOn = ignitionState !== 'off';
    const lit = ignitionState === 'running' || ignitionState === 'cranking';

    // Dark recessed cluster housing
    c.fillStyle = '#070606';
    c.fillRect(0, 0, w, h);

    const amber = '#ff7b28';
    const amberBright = '#ffad58';
    const red = '#ff3624';
    const dimFace = powerOn ? '#120a05' : '#0a0a0c';

    // Helper to draw dial face
    const drawDial = (
      cx: number,
      cy: number,
      rad: number,
      maxVal: number,
      majorStep: number,
      labelDiv: number,
      needleVal: number,
      redStart?: number,
    ) => {
      c.save();
      c.translate(cx, cy);
      c.fillStyle = dimFace;
      c.beginPath();
      c.arc(0, 0, rad, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = powerOn ? 'rgba(255,123,40,0.28)' : 'rgba(120,120,120,0.16)';
      c.lineWidth = 4;
      c.stroke();

      const startAng = Math.PI * 0.72;
      const sweep = Math.PI * 1.56;

      // Subtle glow inside dial
      if (powerOn) {
        const g = c.createRadialGradient(0, 0, rad * 0.1, 0, 0, rad);
        g.addColorStop(0, 'rgba(255,110,30,0.16)');
        g.addColorStop(1, 'rgba(255,80,20,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, rad, 0, Math.PI * 2);
        c.fill();
      }

      // Minor & major ticks
      const minorCount = Math.floor(maxVal / (majorStep / 2));
      for (let i = 0; i <= minorCount; i++) {
        const val = (i * majorStep) / 2;
        const frac = val / maxVal;
        const ang = startAng + frac * sweep;
        const isMajor = i % 2 === 0;
        const isRed = redStart !== undefined && val >= redStart;
        c.strokeStyle = !powerOn ? '#34363a' : isRed ? red : amberBright;
        c.lineWidth = isMajor ? 5 : 2.5;
        c.beginPath();
        c.moveTo(Math.cos(ang) * (rad - (isMajor ? 28 : 16)), Math.sin(ang) * (rad - (isMajor ? 28 : 16)));
        c.lineTo(Math.cos(ang) * (rad - 6), Math.sin(ang) * (rad - 6));
        c.stroke();

        if (isMajor) {
          const text = String(Math.round(val / labelDiv));
          c.fillStyle = !powerOn ? '#56595e' : isRed ? red : amberBright;
          c.font = `700 ${rad > 140 ? 28 : 22}px -apple-system, BlinkMacSystemFont, Helvetica Neue, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(text, Math.cos(ang) * (rad - 52), Math.sin(ang) * (rad - 52));
        }
      }

      // M3 tri-color stripe accent on E30/E46/E92/E36
      if (car.hasMStripe && rad > 140 && cx < w / 2) {
        c.fillStyle = '#409cff';
        c.fillRect(-16, 48, 8, 22);
        c.fillStyle = '#1b3f8b';
        c.fillRect(-8, 48, 8, 22);
        c.fillStyle = '#ff2f2f';
        c.fillRect(0, 48, 8, 22);
      }

      // Redline arc
      if (redStart !== undefined) {
        const rs = startAng + (redStart / maxVal) * sweep;
        const re = startAng + sweep;
        c.strokeStyle = powerOn ? red : '#442020';
        c.lineWidth = 8;
        c.beginPath();
        c.arc(0, 0, rad - 10, rs, re);
        c.stroke();
      }

      // Glowing needle
      const nFrac = Math.max(0, Math.min(1.03, needleVal / maxVal));
      const nAng = startAng + nFrac * sweep;
      c.save();
      c.rotate(nAng);
      if (powerOn) {
        c.shadowColor = '#ff5416';
        c.shadowBlur = 16;
      }
      c.fillStyle = powerOn ? '#ff461e' : '#7a3324';
      c.beginPath();
      c.moveTo(-22, -4);
      c.lineTo(rad - 18, -2);
      c.lineTo(rad - 18, 2);
      c.lineTo(-22, 4);
      c.closePath();
      c.fill();
      c.restore();

      // Center cap
      c.fillStyle = '#161618';
      c.beginPath();
      c.arc(0, 0, rad > 140 ? 22 : 14, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };

    // Fuel gauge (far left)
    drawDial(116, 330, 82, 60, 30, 1, powerOn ? 38 : 0);
    // Speedometer (left center)
    drawDial(344, 250, 178, car.maxDialKmh, 20, 1, speedKmh);
    // Tachometer (right center)
    drawDial(692, 250, 178, car.maxDialRpm, 1000, 1000, rpm, car.redline);
    // Coolant temp gauge (far right)
    drawDial(908, 330, 82, 100, 50, 1, powerOn ? 50 : 0, 85);

    // Subtle unit text
    if (powerOn) {
      c.fillStyle = amber;
      c.font = '600 18px ui-monospace, SFMono-Regular, monospace';
      c.textAlign = 'center';
      c.fillText('km/h', 344, 344);
      c.fillText('1/min x1000', 692, 344);

      // Digital amber odometer / -34.0°C strip
      c.fillStyle = '#1c0b04';
      c.fillRect(620, 368, 144, 30);
      c.fillStyle = amberBright;
      c.font = '700 20px ui-monospace, SFMono-Regular, monospace';
      c.fillText(`-34.0°C  ${gear === -1 ? 'R' : gear === 0 ? 'N' : gear}`, 692, 384);
    }

    // Bottom warning lights bar (all illuminate during key-on pre-start / cranking!)
    const preStart = ignitionState === 'off' ? false : !lit || ignitionState === 'cranking';
    const lights: Array<{ x: number; label: string; color: string; on: boolean }> = [
      { x: 185, label: 'BAT', color: '#ff3428', on: preStart },
      { x: 245, label: 'OIL', color: '#ff3428', on: preStart },
      { x: 305, label: 'CHK', color: '#ffaa22', on: preStart },
      { x: 515, label: '(!)', color: '#ff3428', on: preStart || handbrake },
      { x: 580, label: 'ABS', color: '#ffaa22', on: preStart || absActive },
      { x: 790, label: 'HI', color: '#3888ff', on: highBeam },
    ];
    for (const l of lights) {
      if (!l.on) continue;
      c.save();
      c.shadowColor = l.color;
      c.shadowBlur = 12;
      c.fillStyle = l.color;
      c.font = '700 18px ui-monospace, monospace';
      c.textAlign = 'center';
      c.fillText(l.label, l.x, 456);
      c.restore();
    }

    this.texture.needsUpdate = true;
  }
}

/** Center console Pioneer MVH-150UB stereo & -34.0°C OBC display */
export class ConsoleCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  draw(trackTitle: string, elapsedSec: number, playing: boolean, scrollPos: number): void {
    const c = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    c.fillStyle = '#090a0d';
    c.fillRect(0, 0, w, h);

    // Top row: OBC -34.0°C display + hazard/climate buttons
    c.fillStyle = '#180c05';
    c.fillRect(280, 26, 200, 62);
    c.save();
    c.shadowColor = '#ff5a1c';
    c.shadowBlur = 10;
    c.fillStyle = '#ff8b38';
    c.font = '700 32px ui-monospace, SFMono-Regular, monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('-34.0°C', 380, 58);
    c.restore();

    // Small amber buttons below OBC
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 4; col++) {
        c.fillStyle = col === 0 && r === 0 ? '#ff5522' : '#ff7b28';
        c.fillRect(288 + col * 48, 108 + r * 28, 34, 14);
      }
    }

    // Pioneer MVH-150UB unit (left/center-bottom)
    c.fillStyle = '#050608';
    c.fillRect(18, 22, 244, 152);
    c.strokeStyle = '#ff3824';
    c.lineWidth = 3;
    c.strokeRect(20, 24, 240, 148);

    // Glowing red rotary volume dial on left of unit
    c.save();
    c.shadowColor = '#ff2c1a';
    c.shadowBlur = 18;
    c.strokeStyle = '#ff3c2a';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(68, 98, 28, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    c.fillStyle = '#16171a';
    c.beginPath();
    c.arc(68, 98, 22, 0, Math.PI * 2);
    c.fill();

    // Dot-matrix white LCD scrolling track name
    c.fillStyle = '#0f1620';
    c.fillRect(108, 60, 140, 50);
    c.save();
    c.beginPath();
    c.rect(112, 62, 132, 46);
    c.clip();
    c.fillStyle = '#e8f2ff';
    c.font = '700 22px ui-monospace, SFMono-Regular, monospace';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const text = playing ? `  ${trackTitle.toUpperCase()}  •  ` : '  PAUSED  ';
    const px = 114 - ((scrollPos * 38) % (Math.max(120, text.length * 14)));
    c.fillText(text + text, px, 84);
    c.restore();

    // Little equalizer bars
    const t = elapsedSec;
    for (let i = 0; i < 6; i++) {
      const barH = playing ? 4 + Math.abs(Math.sin(t * 7 + i * 1.4)) * 16 : 3;
      c.fillStyle = '#ff4b36';
      c.fillRect(116 + i * 20, 140 - barH, 12, barH);
    }

    // Bottom climate dials (3 BMW rotary rings: red/blue/amber)
    const dials = [
      { x: 112, colA: '#3d98ff', colB: '#ff4232' },
      { x: 256, colA: '#ff7d30', colB: '#ff7d30' },
      { x: 400, colA: '#3d98ff', colB: '#ff4232' },
    ];
    for (const d of dials) {
      c.save();
      c.strokeStyle = d.colA;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(d.x, 286, 42, Math.PI * 0.75, Math.PI * 1.5);
      c.stroke();
      c.strokeStyle = d.colB;
      c.beginPath();
      c.arc(d.x, 286, 42, Math.PI * 1.5, Math.PI * 2.25);
      c.stroke();
      c.fillStyle = '#151619';
      c.beginPath();
      c.arc(d.x, 286, 30, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#ff8b38';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(d.x, 286);
      c.lineTo(d.x + 14, 266);
      c.stroke();
      c.restore();
    }

    this.texture.needsUpdate = true;
  }
}

/** Subtle windshield condensation / frost rim overlay texture */
export function createWindshieldFrostTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;
  c.clearRect(0, 0, w, h);

  // Corner & lower glass icy haze
  const g = c.createRadialGradient(w / 2, h * 0.56, w * 0.25, w / 2, h * 0.5, w * 0.62);
  g.addColorStop(0, 'rgba(200,220,245,0)');
  g.addColorStop(0.75, 'rgba(180,205,235,0.06)');
  g.addColorStop(1, 'rgba(210,228,248,0.28)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  // Fine water droplets across the glass
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 1.1) * w;
    const y = hash2(i, 8.3) * h;
    const r = 0.7 + hash2(i, 4.9) * 2.1;
    c.fillStyle = 'rgba(220,235,255,0.25)';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  return new THREE.CanvasTexture(cvs);
}
