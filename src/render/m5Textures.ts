import * as THREE from 'three';
import { CarSpec } from '../data/cars';

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function heightToNormal(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const dst = octx.createImageData(w, h);
  const s = (x: number, y: number) => src[((((y % h) + h) % h) * w + (((x % w) + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (s(x + 1, y - 1) + 2 * s(x + 1, y) + s(x + 1, y + 1) - (s(x - 1, y - 1) + 2 * s(x - 1, y) + s(x - 1, y + 1))) * strength;
      const dy = (s(x - 1, y + 1) + 2 * s(x, y + 1) + s(x + 1, y + 1) - (s(x - 1, y - 1) + 2 * s(x, y - 1) + s(x + 1, y - 1))) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      dst.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst.data[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      dst.data[i + 3] = 255;
    }
  }
  octx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Iconic BMW M5 F90 Champagne-Gold / Light-Aluminum Carbon-Weave Trim
 * (#d4cda0 diagonal satin weave with crisp micro-normal & roughness maps).
 */
export function createChampagneWeaveTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const s = 512;
  const col = document.createElement('canvas');
  col.width = s;
  col.height = s;
  const c = col.getContext('2d')!;

  const hgt = document.createElement('canvas');
  hgt.width = s;
  hgt.height = s;
  const h = hgt.getContext('2d')!;

  const rgh = document.createElement('canvas');
  rgh.width = s;
  rgh.height = s;
  const r = rgh.getContext('2d')!;

  c.fillStyle = '#cfc69b';
  c.fillRect(0, 0, s, s);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, s, s);
  r.fillStyle = '#707070';
  r.fillRect(0, 0, s, s);

  // Fine satin diagonal aluminum-carbon twill weave
  const cell = 8;
  for (let y = 0; y < s; y += cell) {
    for (let x = 0; x < s; x += cell) {
      const phase = ((x / cell + y / cell) % 2) === 0;
      const g = c.createLinearGradient(x, y, x + cell, y + cell);
      if (phase) {
        g.addColorStop(0, '#c2b98a');
        g.addColorStop(0.5, '#e2dab3');
        g.addColorStop(1, '#b8af82');
      } else {
        g.addColorStop(0, '#dcd4ac');
        g.addColorStop(0.5, '#b6ad80');
        g.addColorStop(1, '#d8d0a8');
      }
      c.fillStyle = g;
      c.fillRect(x, y, cell, cell);

      h.fillStyle = phase ? '#b0b0b0' : '#585858';
      h.fillRect(x, y, cell - 1, cell - 1);

      r.fillStyle = phase ? '#5e5e5e' : '#8a8a8a';
      r.fillRect(x, y, cell, cell);
    }
  }

  // Subtle metallic brushed horizontal streak sheen
  for (let i = 0; i < 1200; i++) {
    const y = hash2(i, 2.1) * s;
    c.fillStyle = hash2(i, 5.7) > 0.5 ? 'rgba(255,250,230,0.06)' : 'rgba(90,82,55,0.05)';
    c.fillRect(0, y, s, 1);
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.2, 0.9);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = heightToNormal(hgt, 1.5);
  normalMap.repeat.set(3.2, 0.9);

  const roughnessMap = new THREE.CanvasTexture(rgh);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.2, 0.9);

  return { map, normalMap, roughnessMap };
}

/** Fine Merino black leather texture with natural grain, roughness & subtle pore normal map */
export function createMerinoLeatherTextures(repeatX = 5, repeatY = 3): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const s = 512;
  const col = document.createElement('canvas');
  col.width = s;
  col.height = s;
  const c = col.getContext('2d')!;
  const hgt = document.createElement('canvas');
  hgt.width = s;
  hgt.height = s;
  const h = hgt.getContext('2d')!;
  const rgh = document.createElement('canvas');
  rgh.width = s;
  rgh.height = s;
  const r = rgh.getContext('2d')!;

  const cImg = c.createImageData(s, s);
  const hImg = h.createImageData(s, s);
  const rImg = r.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // Pure fine random micro-grain (butter-smooth luxury Merino leather — zero wave striping!)
      const g1 = hash2(Math.floor(x / 3), Math.floor(y / 3));
      const g2 = hash2(x, y);
      const n = g2 * 0.65 + g1 * 0.35;

      const idx = (y * s + x) * 4;
      const base = 18 + Math.round(n * 8);
      cImg.data[idx] = base;
      cImg.data[idx + 1] = base;
      cImg.data[idx + 2] = base + 1;
      cImg.data[idx + 3] = 255;

      const hv = Math.round(112 + n * 32);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;

      const rv = 212 + Math.round((1 - n) * 28); // soft satin-matte finish
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  c.putImageData(cImg, 0, 0);
  h.putImageData(hImg, 0, 0);
  r.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = heightToNormal(hgt, 1.35);
  normalMap.repeat.set(repeatX, repeatY);

  const roughnessMap = new THREE.CanvasTexture(rgh);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);

  return { map, normalMap, roughnessMap };
}

/** Brushed perforated Bowers & Wilkins aluminum tweeter speaker grille */
export function createSpeakerGrilleTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const s = 256;
  const col = document.createElement('canvas');
  col.width = s;
  col.height = s;
  const c = col.getContext('2d')!;
  const hgt = document.createElement('canvas');
  hgt.width = s;
  hgt.height = s;
  const h = hgt.getContext('2d')!;

  const grad = c.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#c8ced6');
  grad.addColorStop(0.5, '#eef1f5');
  grad.addColorStop(1, '#9ca4ae');
  c.fillStyle = grad;
  c.fillRect(0, 0, s, s);
  h.fillStyle = '#dcdcdc';
  h.fillRect(0, 0, s, s);

  // Fibonacci-like micro perforations
  const step = 8;
  for (let y = 4; y < s; y += step) {
    const off = ((y / step) % 2) * (step / 2);
    for (let x = 4; x < s; x += step) {
      c.fillStyle = '#181c22';
      c.beginPath();
      c.arc(x + off, y, 2.0, 0, Math.PI * 2);
      c.fill();
      h.fillStyle = '#101010';
      h.beginPath();
      h.arc(x + off, y, 2.2, 0, Math.PI * 2);
      h.fill();
    }
  }
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, normalMap: heightToNormal(hgt, 2.2, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping) };
}

/** Brushed aluminum M Sport pedal texture with vertical black rubber traction ribs */
export function createPedalTexture(isAccelerator: boolean): THREE.CanvasTexture {
  const w = 128;
  const h = 384;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;

  const g = c.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#8e959e');
  g.addColorStop(0.5, '#dce1e8');
  g.addColorStop(1, '#8a919a');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  // Brushed vertical streaks
  for (let i = 0; i < 160; i++) {
    c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(40,45,52,0.10)';
    c.fillRect(hash2(i, 1.3) * w, 0, 1.5, h);
  }

  // Rubber grip slots
  c.fillStyle = '#111317';
  const count = isAccelerator ? 2 : 3;
  const gap = w / (count + 1);
  for (let i = 1; i <= count; i++) {
    const cx = gap * i;
    const sw = isAccelerator ? 16 : 14;
    c.beginPath();
    c.roundRect(cx - sw / 2, 34, sw, h - 72, 6);
    c.fill();
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Backlit M5 F90 steering wheel multi-function button cluster decal */
export function createWheelButtonTexture(side: 'left' | 'right'): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;

  c.fillStyle = '#121418';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(200,208,218,0.45)';
  c.lineWidth = 4;
  c.strokeRect(10, 10, w - 20, h - 20);

  // Silver thumb toggle rocker in center
  c.fillStyle = '#aeb6c0';
  c.fillRect(96, 56, 64, 80);
  c.fillStyle = '#1b1e24';
  c.fillRect(104, 88, 48, 16);

  // Backlit crisp white icons around rocker
  c.fillStyle = '#eef4ff';
  c.font = '600 22px -apple-system, Helvetica Neue, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (side === 'left') {
    c.fillText('LIM', 52, 54);
    c.fillText('SET', 52, 134);
    c.fillText('RES', 202, 54);
    c.fillText('IOI', 202, 134);
  } else {
    c.fillText('MODE', 52, 54);
    c.fillText('TEL', 52, 134);
    c.fillText('VOL +', 202, 54);
    c.fillText('VOL -', 202, 134);
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Piano-black center climate & media fascia (matching exact M5 F90 dual-zone 19.5° / 21.5° panel) */
export function createClimatePanelTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const c = cvs.getContext('2d')!;

  // Mirror piano-black background
  c.fillStyle = '#06070a';
  c.fillRect(0, 0, w, h);

  // Thin horizontal satin-chrome separator bar
  const ch = c.createLinearGradient(0, 0, w, 0);
  ch.addColorStop(0, '#5a6068');
  ch.addColorStop(0.5, '#d4dbe4');
  ch.addColorStop(1, '#5a6068');
  c.fillStyle = ch;
  c.fillRect(40, 198, w - 80, 4);

  // Upper media strip: CD slot + glowing orange/red preset buttons 1..8
  c.fillStyle = '#181a20';
  c.fillRect(180, 32, w - 360, 14);
  for (let i = 1; i <= 8; i++) {
    const bx = 138 + (i - 1) * 96;
    c.strokeStyle = 'rgba(210,218,228,0.28)';
    c.lineWidth = 2;
    c.strokeRect(bx, 90, 78, 56);
    c.fillStyle = '#e8eef5';
    c.font = '500 22px -apple-system, Helvetica Neue, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(i), bx + 39, 118);
  }
  // Red/amber accent strip above presets
  c.fillStyle = '#ff5436';
  c.fillRect(260, 68, 504, 4);

  // Dual-zone LCD display (`19.5°` left, fan bar center, `21.5°` right)
  c.fillStyle = '#0b1018';
  c.beginPath();
  c.roundRect(176, 260, w - 352, 168, 12);
  c.fill();
  c.strokeStyle = 'rgba(180,200,225,0.28)';
  c.lineWidth = 2;
  c.stroke();

  c.fillStyle = '#f2f7ff';
  c.font = '500 54px -apple-system, Helvetica Neue, sans-serif';
  c.textAlign = 'left';
  c.fillText('19.5°', 216, 336);
  c.textAlign = 'right';
  c.fillText('21.5°', w - 216, 336);

  // Subtle cyan/blue & amber temp indicators + fan bars
  c.fillStyle = '#5eb2ff';
  c.fillRect(422, 304, 180, 5);
  c.fillStyle = '#ff6b3d';
  c.fillRect(422, 354, 62, 12);
  c.fillStyle = '#6ec3ff';
  c.fillRect(540, 354, 62, 12);
  c.fillStyle = 'rgba(235,244,255,0.72)';
  c.font = '500 22px ui-monospace, SFMono-Regular, monospace';
  c.textAlign = 'center';
  c.fillText('AUTO   A/C   -34.0°C', w / 2, 404);

  // Left & Right chrome-ringed climate rotary dials
  for (const dx of [102, w - 102]) {
    c.strokeStyle = '#c8d0da';
    c.lineWidth = 10;
    c.beginPath();
    c.arc(dx, 344, 52, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#12151b';
    c.beginPath();
    c.arc(dx, 344, 46, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e8eef5';
    c.font = '600 18px -apple-system, sans-serif';
    c.textAlign = 'center';
    c.fillText('AUTO', dx, 346);
  }

  // Bottom seat-heater glowing orange dots
  for (const sx of [255, w - 255]) {
    for (let k = -1; k <= 1; k++) {
      c.fillStyle = '#ff6636';
      c.beginPath();
      c.arc(sx + k * 18, 468, 5, 0, Math.PI * 2);
      c.fill();
    }
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Dynamic high-resolution BMW M5 F90 Digital Instrument Cluster
 * (crisp white/silver backlit twin M rings matching the user's photo!).
 */
export class M5DigitalClusterCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 420;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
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

    c.fillStyle = '#04060a';
    c.fillRect(0, 0, w, h);

    if (!powerOn) {
      // Dark unlit glass screen with faint chrome gauge ring ghosts
      for (const cx of [276, 748]) {
        c.strokeStyle = 'rgba(200,210,225,0.14)';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(cx, 210, 148, Math.PI * 0.68, Math.PI * 2.32);
        c.stroke();
      }
      this.texture.needsUpdate = true;
      return;
    }

    const drawRing = (
      cx: number,
      cy: number,
      rad: number,
      maxVal: number,
      step: number,
      div: number,
      val: number,
      redStart?: number,
      isTach = false,
    ) => {
      c.save();
      c.translate(cx, cy);
      // Soft radial backlight inside ring
      const bg = c.createRadialGradient(0, 0, rad * 0.25, 0, 0, rad);
      bg.addColorStop(0, 'rgba(30,44,68,0.22)');
      bg.addColorStop(1, 'rgba(8,12,20,0.0)');
      c.fillStyle = bg;
      c.beginPath();
      c.arc(0, 0, rad, 0, Math.PI * 2);
      c.fill();

      const startAng = Math.PI * 0.70;
      const sweep = Math.PI * 1.60;

      // Crisp satin-white chrome outer arc
      c.strokeStyle = 'rgba(232,240,252,0.88)';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(0, 0, rad, startAng, startAng + sweep);
      c.stroke();

      // Dynamic glowing sweep ribbon following needle
      const frac = Math.max(0, Math.min(1, val / maxVal));
      c.strokeStyle = isTach && val >= (redStart ?? 99999) ? '#ff3a28' : '#7ab7ff';
      c.lineWidth = 7;
      c.beginPath();
      c.arc(0, 0, rad - 9, startAng, startAng + frac * sweep);
      c.stroke();

      // Ticks & numerals
      const count = Math.floor(maxVal / (step / 2));
      for (let i = 0; i <= count; i++) {
        const tv = (i * step) / 2;
        const tf = tv / maxVal;
        const ang = startAng + tf * sweep;
        const major = i % 2 === 0;
        const isRed = redStart !== undefined && tv >= redStart;
        c.strokeStyle = isRed ? '#ff3c2a' : '#eaf1fa';
        c.lineWidth = major ? 4.5 : 2;
        c.beginPath();
        c.moveTo(Math.cos(ang) * (rad - (major ? 26 : 16)), Math.sin(ang) * (rad - (major ? 26 : 16)));
        c.lineTo(Math.cos(ang) * (rad - 6), Math.sin(ang) * (rad - 6));
        c.stroke();

        if (major) {
          c.fillStyle = isRed ? '#ff4632' : '#eef4fc';
          c.font = '600 24px -apple-system, Helvetica Neue, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(String(Math.round(tv / div)), Math.cos(ang) * (rad - 48), Math.sin(ang) * (rad - 48));
        }
      }

      // Red M5 glowing needle
      c.save();
      c.rotate(startAng + frac * sweep);
      c.shadowColor = '#ff3624';
      c.shadowBlur = 14;
      c.fillStyle = '#ff4430';
      c.beginPath();
      c.moveTo(-24, -4.5);
      c.lineTo(rad - 18, -2);
      c.lineTo(rad - 18, 2);
      c.lineTo(-24, 4.5);
      c.closePath();
      c.fill();
      c.restore();

      c.fillStyle = '#12151b';
      c.beginPath();
      c.arc(0, 0, 20, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(220,230,242,0.45)';
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    };

    drawRing(262, 212, 152, car.maxDialKmh, 40, 1, speedKmh, undefined, false);
    drawRing(762, 212, 152, car.maxDialRpm, 1000, 1000, rpm, car.redline, true);

    // Center M5 digital readout (gear + crisp digital km/h + -34.0°C)
    c.fillStyle = '#eef4fc';
    c.font = '600 58px -apple-system, Helvetica Neue, sans-serif';
    c.textAlign = 'center';
    c.fillText(String(Math.round(speedKmh)), w / 2, 198);
    c.fillStyle = 'rgba(200,214,230,0.75)';
    c.font = '500 18px ui-monospace, SFMono-Regular, monospace';
    c.fillText('KM/H', w / 2, 232);

    // Gear badge box
    const gearStr = gear === -1 ? 'R' : gear === 0 ? 'N' : `M${gear}`;
    c.strokeStyle = '#ff5436';
    c.lineWidth = 2.5;
    c.strokeRect(w / 2 - 36, 256, 72, 42);
    c.fillStyle = '#ffffff';
    c.font = '700 28px ui-monospace, SFMono-Regular, monospace';
    c.fillText(gearStr, w / 2, 286);

    // Bottom info strip + M tri-color accent
    c.fillStyle = '#409cff';
    c.fillRect(w / 2 - 22, 108, 12, 22);
    c.fillStyle = '#1b3f8b';
    c.fillRect(w / 2 - 10, 108, 12, 22);
    c.fillStyle = '#ff2f2f';
    c.fillRect(w / 2 + 2, 108, 12, 22);

    c.fillStyle = 'rgba(220,232,248,0.82)';
    c.font = '500 20px ui-monospace, SFMono-Regular, monospace';
    c.fillText('-34.0°C   SPORT PLUS', w / 2, 376);

    // Subtle warning icons
    const pre = ignitionState === 'cranking';
    const warn = (x: number, txt: string, col: string, on: boolean) => {
      if (!on) return;
      c.fillStyle = col;
      c.font = '700 18px ui-monospace, monospace';
      c.fillText(txt, x, 58);
    };
    warn(430, '(!)', '#ff3624', pre || handbrake);
    warn(512, 'ABS', '#ffaa22', pre || absActive);
    warn(594, 'HI', '#4a98ff', highBeam);

    this.texture.needsUpdate = true;
  }
}

/**
 * Floating widescreen BMW iDrive 6/7 curved tablet display
 * (reproducing the exact warm amber Media tile + Map + Telemetry tiles from the photo!).
 */
export class IDriveScreenCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 360;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  draw(
    trackTitle: string,
    elapsedSec: number,
    playing: boolean,
    speedKmh: number,
    slipDeg: number,
    carName: string,
  ): void {
    const c = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Dark obsidian glassy base
    const bg = c.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0d1016');
    bg.addColorStop(1, '#05070a');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    // Top status bar
    c.fillStyle = 'rgba(255,255,255,0.68)';
    c.font = '500 19px ui-monospace, SFMono-Regular, monospace';
    c.textAlign = 'left';
    c.fillText(`${carName} · RAVE34 OS`, 32, 34);
    c.textAlign = 'right';
    c.fillText(`-34.0°C   08:42`, w - 32, 34);

    // 4 BMW iDrive horizontal cards matching the photo's exact composition!
    const cards = [
      { x: 26, w: 232, title: 'MEDIA / RADIO', accent: '#e08b3b', warm: true },
      { x: 274, w: 232, title: 'NAVIGATION', accent: '#8db4e0', warm: false },
      { x: 522, w: 232, title: 'M TELEMETRY', accent: '#d8dee8', warm: false },
      { x: 770, w: 228, title: 'WINTER STAGE', accent: '#a8b8cc', warm: false },
    ];

    cards.forEach((card, idx) => {
      c.save();
      const grad = c.createLinearGradient(card.x, 58, card.x, h - 26);
      if (card.warm) {
        grad.addColorStop(0, '#8f5222');
        grad.addColorStop(0.55, '#4c2c14');
        grad.addColorStop(1, '#1e130c');
      } else {
        grad.addColorStop(0, 'rgba(210,220,235,0.16)');
        grad.addColorStop(0.6, 'rgba(60,70,84,0.22)');
        grad.addColorStop(1, 'rgba(18,22,30,0.65)');
      }
      c.fillStyle = grad;
      c.beginPath();
      c.roundRect(card.x, 58, card.w, h - 86, 8);
      c.fill();
      c.strokeStyle = card.warm ? 'rgba(255,180,104,0.65)' : 'rgba(255,255,255,0.14)';
      c.lineWidth = card.warm ? 2.5 : 1.5;
      c.stroke();

      c.fillStyle = card.warm ? '#ffd3a0' : '#eef4fc';
      c.font = '600 17px -apple-system, Helvetica Neue, sans-serif';
      c.textAlign = 'left';
      c.fillText(card.title, card.x + 18, 92);

      if (idx === 0) {
        // Active warm amber Media tile (scrolling track + equalizer)
        c.fillStyle = '#fff5ea';
        c.font = '600 20px -apple-system, sans-serif';
        c.fillText(trackTitle.slice(0, 18), card.x + 18, 152);
        c.fillStyle = 'rgba(255,220,185,0.78)';
        c.font = '500 15px ui-monospace, monospace';
        c.fillText(playing ? 'NOW PLAYING' : 'PAUSED', card.x + 18, 182);
        for (let b = 0; b < 9; b++) {
          const bh = playing ? 10 + Math.abs(Math.sin(elapsedSec * 6.5 + b * 1.1)) * 52 : 6;
          c.fillStyle = '#ffb574';
          c.fillRect(card.x + 20 + b * 21, 290 - bh, 13, bh);
        }
      } else if (idx === 1) {
        // Mini route map graphic
        c.fillStyle = '#d4dbe4';
        c.fillRect(card.x + 20, 118, card.w - 40, 138);
        c.strokeStyle = '#ff6656';
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(card.x + 56, 240);
        c.bezierCurveTo(card.x + 82, 180, card.x + 146, 200, card.x + 178, 134);
        c.stroke();
        c.fillStyle = '#18202c';
        c.beginPath();
        c.arc(card.x + 56, 240, 6, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#c8d6e8';
        c.font = '500 15px ui-monospace, monospace';
        c.fillText('FOREST PASS · N', card.x + 18, 292);
      } else if (idx === 2) {
        // Live Drift Telemetry
        c.fillStyle = '#ffffff';
        c.font = '600 42px ui-monospace, monospace';
        c.fillText(`${Math.round(Math.abs(slipDeg))}°`, card.x + 18, 174);
        c.fillStyle = 'rgba(215,228,245,0.72)';
        c.font = '500 15px -apple-system, sans-serif';
        c.fillText('DRIFT ANGLE', card.x + 18, 202);
        c.fillStyle = '#ffb574';
        c.font = '600 26px ui-monospace, monospace';
        c.fillText(`${Math.round(speedKmh)} KM/H`, card.x + 18, 268);
      } else {
        // System / Temperature tile
        c.fillStyle = '#eef4fc';
        c.font = '600 44px ui-monospace, monospace';
        c.fillText('-34°', card.x + 18, 176);
        c.fillStyle = 'rgba(205,220,240,0.72)';
        c.font = '500 15px -apple-system, sans-serif';
        c.fillText('EXT. SNOW TEMP', card.x + 18, 204);
        c.fillStyle = '#7ab7ff';
        c.font = '500 16px ui-monospace, monospace';
        c.fillText('M xDrive · RWD', card.x + 18, 268);
      }
      c.restore();
    });

    this.texture.needsUpdate = true;
  }
}
