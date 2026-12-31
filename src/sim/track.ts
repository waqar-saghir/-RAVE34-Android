import { StageSpec } from '../data/stages';

export interface RoadSample {
  s: number; // arc length in m
  x: number; // world X
  y: number; // world Y (elevation)
  z: number; // world Z (forward negative by convention or positive — we use Z increasing = forward along track? Let's use Z negative = forward so Three.js camera looks down -Z!)
  heading: number; // yaw angle in radians (0 = facing -Z, + = right? Let's define clearly: dir = (sin(h), 0, -cos(h)))
  curvature: number; // d(heading)/ds (rad/m), + = right turn, - = left turn
  slope: number; // dy/ds
  halfWidth: number;
  bank: number; // road roll rad
  isJump: boolean;
}

export interface PaceNote {
  distanceM: number; // meters ahead
  direction: -1 | 0 | 1; // -1 left, 0 crest/jump, +1 right
  severity: 1 | 2 | 3 | 4 | 5 | 6; // 1 hairpin .. 6 gentle
  suggestedKmh: number;
  label: string;
}

export interface RoadsideProp {
  s: number;
  side: -1 | 1;
  offsetM: number;
  type: 'lamp' | 'reflector' | 'board' | 'tree' | 'hazard_tree';
  scale: number;
  heading: number;
  x: number;
  y: number;
  z: number;
  warmLamp?: boolean;
  boardDir?: -1 | 1;
}

/** Deterministic PRNG */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates smooth centerline road samples at uniform DS spacing.
 * Supports streaming extension for Endless Rally.
 */
export class TrackGenerator {
  readonly spec: StageSpec;
  readonly ds = 4.0; // 4m sample step
  readonly samples: RoadSample[] = [];
  readonly paceSegments: Array<{ sStart: number; sEnd: number; direction: -1 | 0 | 1; severity: 1 | 2 | 3 | 4 | 5 | 6; speedKmh: number }> = [];
  private rng: () => number;
  private curX = 0;
  private curY = 0;
  private curZ = 0;
  private curHeading = 0;
  private targetCurv = 0;
  private curCurv = 0;
  private targetSlope = 0;
  private curSlope = 0;
  private segmentRemain = 0;
  private jumpRemain = 0;
  private jumpTotal = 0;
  private lastPaceSign = 0;
  private lastPaceS = -200;

  constructor(spec: StageSpec, seedOverride?: number, initialStraightM = 200) {
    this.spec = spec;
    this.rng = mulberry32(seedOverride ?? spec.seed);
    this.segmentRemain = initialStraightM;
    // Seed initial sample
    this.samples.push({
      s: 0,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      curvature: 0,
      slope: 0,
      halfWidth: spec.roadWidthM * 0.5,
      bank: 0,
      isJump: false,
    });
    // Start straight
    this.ensureLength(1600);
  }

  ensureLength(targetS: number): void {
    const needed = Math.ceil(targetS / this.ds) + 4;
    while (this.samples.length < needed) {
      this.pushNextSample();
    }
  }

  private pushNextSample(): void {
    const idx = this.samples.length;
    const s = idx * this.ds;
    const ci = this.spec.curveIntensity;

    this.segmentRemain -= this.ds;
    if (this.segmentRemain <= 0) {
      const r = this.rng();
      if (s < 320) {
        // Gentle opening bend after start
        this.targetCurv = (this.rng() < 0.5 ? -1 : 1) * 0.0045 * ci;
        this.segmentRemain = 120 + this.rng() * 140;
      } else if (r < 0.24) {
        // Straight
        this.targetCurv = 0;
        this.segmentRemain = 90 + this.rng() * 170;
      } else if (r < 0.62) {
        // Sweeping rally bend
        const sign = this.rng() < 0.5 ? -1 : 1;
        this.targetCurv = sign * (0.0045 + this.rng() * 0.0075) * ci;
        this.segmentRemain = 110 + this.rng() * 160;
      } else if (r < 0.88) {
        // Tight corner
        const sign = this.curCurv > 0.001 ? -1 : this.curCurv < -0.001 ? 1 : this.rng() < 0.5 ? -1 : 1;
        this.targetCurv = sign * (0.011 + this.rng() * 0.009) * ci;
        this.segmentRemain = 75 + this.rng() * 95;
      } else {
        // Hairpin / deep drift corner
        const sign = this.curCurv >= 0 ? -1 : 1;
        this.targetCurv = sign * (0.019 + this.rng() * 0.008) * Math.min(1.3, ci);
        this.segmentRemain = 55 + this.rng() * 48;
      }

      // Clamp maximum curvature so road never self-intersects immediately
      this.targetCurv = Math.max(-0.028, Math.min(0.028, this.targetCurv));

      // Elevation slope variation
      if (this.jumpRemain <= 0) {
        const sr = this.rng();
        if (sr < this.spec.jumpFrequency * 0.35 && s > 260 && Math.abs(this.targetCurv) < 0.011) {
          this.jumpTotal = 92;
          this.jumpRemain = this.jumpTotal;
          this.targetSlope = 0;
          this.paceSegments.push({
            sStart: s,
            sEnd: s + this.jumpTotal,
            direction: 0,
            severity: 4,
            speedKmh: 95,
          });
        } else {
          this.targetSlope = (this.rng() - 0.5) * 0.075;
        }
      }

      // Record pace note for upcoming corner
      if (Math.abs(this.targetCurv) > 0.004 && s > 120) {
        const absK = Math.abs(this.targetCurv);
        const dir: -1 | 1 = this.targetCurv > 0 ? 1 : -1;
        let severity: 1 | 2 | 3 | 4 | 5 | 6 = 5;
        let speedKmh = 115;
        if (absK > 0.022) { severity = 1; speedKmh = 45; }
        else if (absK > 0.016) { severity = 2; speedKmh = 58; }
        else if (absK > 0.0115) { severity = 3; speedKmh = 72; }
        else if (absK > 0.0075) { severity = 4; speedKmh = 88; }
        else if (absK > 0.0052) { severity = 5; speedKmh = 105; }
        else { severity = 6; speedKmh = 122; }

        if (dir !== this.lastPaceSign || s - this.lastPaceS > 95) {
          this.paceSegments.push({
            sStart: s + 18,
            sEnd: s + this.segmentRemain,
            direction: dir,
            severity,
            speedKmh,
          });
          this.lastPaceSign = dir;
          this.lastPaceS = s;
        }
      }
    }

    // Smooth curvature & slope
    this.curCurv += (this.targetCurv - this.curCurv) * 0.085;

    let isJump = false;
    let extraDy = 0;
    if (this.jumpRemain > 0) {
      const p = 1 - this.jumpRemain / this.jumpTotal;
      // Smooth ramp-up, sharp crest, landing slope
      const prevH = Math.sin(Math.PI * Math.pow(Math.max(0, p - this.ds / this.jumpTotal), 0.78)) * 3.1;
      const curH = Math.sin(Math.PI * Math.pow(Math.min(1, p), 0.78)) * 3.1;
      extraDy = curH - prevH;
      this.jumpRemain -= this.ds;
      isJump = p > 0.1 && p < 0.75;
    }

    this.curSlope += (this.targetSlope - this.curSlope) * 0.055;
    // Keep elevation bounded softly near 0..18m so fog & sky stay dramatic
    if (this.curY > 18) this.curSlope -= 0.0025;
    if (this.curY < -14) this.curSlope += 0.0025;

    const midHeading = this.curHeading + this.curCurv * this.ds * 0.5;
    this.curX += Math.sin(midHeading) * this.ds;
    this.curZ -= Math.cos(midHeading) * this.ds;
    this.curY += this.curSlope * this.ds + extraDy;
    this.curHeading += this.curCurv * this.ds;

    const dy = (this.curY - this.samples[idx - 1].y) / this.ds;
    const bank = Math.max(-0.06, Math.min(0.06, -this.curCurv * 2.2));
    const halfWidth = this.spec.roadWidthM * 0.5;

    this.samples.push({
      s,
      x: this.curX,
      y: this.curY,
      z: this.curZ,
      heading: this.curHeading,
      curvature: this.curCurv,
      slope: dy,
      halfWidth,
      bank,
      isJump,
    });
  }

  sampleAt(s: number): RoadSample {
    const clampedS = Math.max(0, s);
    this.ensureLength(clampedS + 80);
    const fIdx = clampedS / this.ds;
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(this.samples.length - 1, i0 + 1);
    const t = fIdx - i0;
    const a = this.samples[i0];
    const b = this.samples[i1];
    return {
      s: clampedS,
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      heading: a.heading + (b.heading - a.heading) * t,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
      slope: a.slope + (b.slope - a.slope) * t,
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
      bank: a.bank + (b.bank - a.bank) * t,
      isJump: a.isJump || b.isJump,
    };
  }

  /** Given world (x, z) and hint arc length sHint, returns closest s, signed lateral offset (+right), and sample */
  projectWorld(x: number, z: number, sHint: number): { s: number; lateral: number; sample: RoadSample } {
    this.ensureLength(sHint + 140);
    const minIdx = Math.max(0, Math.floor((sHint - 40) / this.ds));
    const maxIdx = Math.min(this.samples.length - 2, Math.ceil((sHint + 80) / this.ds));
    let bestS = sHint;
    let bestDistSq = Infinity;
    for (let i = minIdx; i <= maxIdx; i++) {
      const a = this.samples[i];
      const b = this.samples[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dx = x - px;
      const dz = z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = a.s + t * this.ds;
      }
    }
    const sample = this.sampleAt(bestS);
    const rx = Math.cos(sample.heading);
    const rz = Math.sin(sample.heading);
    const lateral = (x - sample.x) * rx + (z - sample.z) * rz;
    return { s: bestS, lateral, sample };
  }

  getNextPaceNote(curS: number): PaceNote | null {
    for (const seg of this.paceSegments) {
      const dist = seg.sStart - curS;
      if (dist >= -10 && dist <= 650) {
        const clampedDist = Math.max(0, Math.round(dist));
        const label =
          seg.direction === 0
            ? 'JUMP / CREST'
            : `${seg.direction < 0 ? 'L' : 'R'}${seg.severity}`;
        return {
          distanceM: clampedDist,
          direction: seg.direction,
          severity: seg.severity,
          suggestedKmh: seg.speedKmh,
          label,
        };
      }
    }
    return null;
  }

  /** Deterministically generate props for a track chunk [sStart, sEnd) */
  generateProps(sStart: number, sEnd: number): RoadsideProp[] {
    this.ensureLength(sEnd + 40);
    const props: RoadsideProp[] = [];
    const chunkRng = mulberry32(Math.floor(sStart * 7.3 + this.spec.seed * 13.7));

    // Streetlamps
    const interval = this.spec.lampIntervalM;
    if (interval > 0) {
      const firstLamp = Math.ceil(sStart / interval) * interval;
      for (let s = firstLamp; s < sEnd; s += interval) {
        const sample = this.sampleAt(s);
        // Alternating or right-side lamp pole overhanging the road
        const side: -1 | 1 = Math.floor(s / interval) % 2 === 0 ? 1 : -1;
        const offset = sample.halfWidth + 2.2;
        const rx = Math.cos(sample.heading);
        const rz = Math.sin(sample.heading);
        const warm = chunkRng() < this.spec.lampWarmChance;
        props.push({
          s,
          side,
          offsetM: offset,
          type: 'lamp',
          scale: 1,
          heading: sample.heading,
          x: sample.x + rx * side * offset,
          y: sample.y,
          z: sample.z + rz * side * offset,
          warmLamp: warm,
        });
      }
    }

    // Reflector posts every 14m cleanly outlining both road edges (unmistakable curves ahead!)
    for (let s = Math.ceil(sStart / 14) * 14; s < sEnd; s += 14) {
      const sample = this.sampleAt(s);
      const rx = Math.cos(sample.heading);
      const rz = Math.sin(sample.heading);
      for (const side of [-1, 1] as const) {
        const offset = sample.halfWidth + 0.55;
        props.push({
          s,
          side,
          offsetM: offset,
          type: 'reflector',
          scale: 1,
          heading: sample.heading,
          x: sample.x + rx * side * offset,
          y: sample.y + 0.14,
          z: sample.z + rz * side * offset,
        });
      }
    }

    // Corner chevron boards on outside of tight turns
    for (let s = Math.ceil(sStart / 18) * 18; s < sEnd; s += 18) {
      const sample = this.sampleAt(s);
      if (Math.abs(sample.curvature) > 0.0115) {
        const outsideSide: -1 | 1 = sample.curvature > 0 ? -1 : 1;
        const offset = sample.halfWidth + 1.8;
        const rx = Math.cos(sample.heading);
        const rz = Math.sin(sample.heading);
        props.push({
          s,
          side: outsideSide,
          offsetM: offset,
          type: 'board',
          scale: 1,
          heading: sample.heading,
          x: sample.x + rx * outsideSide * offset,
          y: sample.y + 0.18,
          z: sample.z + rz * outsideSide * offset,
          boardDir: sample.curvature > 0 ? 1 : -1,
        });
      }
    }

    // Pine trees
    const step = 6.5 / Math.max(0.25, this.spec.treeDensity);
    for (let s = sStart; s < sEnd; s += step) {
      const sample = this.sampleAt(s);
      const rx = Math.cos(sample.heading);
      const rz = Math.sin(sample.heading);
      const countPerRow = this.spec.treeDensity > 0.6 ? 3 : 1;
      for (const side of [-1, 1] as const) {
        for (let k = 0; k < countPerRow; k++) {
          if (chunkRng() > 0.78 && k > 0) continue;
          const jitterS = (chunkRng() - 0.5) * 5.0;
          const nearEdge = k === 0;
          const minOff = sample.halfWidth + (nearEdge ? 6.8 : 11.0 + k * 7.8);
          const off = minOff + chunkRng() * (nearEdge ? 4.8 : 9.0);
          const scale = 0.78 + chunkRng() * 0.92;
          const isHazard = nearEdge && off < sample.halfWidth + 5.6;
          props.push({
            s: s + jitterS,
            side,
            offsetM: off,
            type: isHazard ? 'hazard_tree' : 'tree',
            scale,
            heading: chunkRng() * Math.PI * 2,
            x: sample.x + rx * side * off + Math.sin(sample.heading) * jitterS,
            y: sample.y + (off - sample.halfWidth) * 0.03,
            z: sample.z + rz * side * off - Math.cos(sample.heading) * jitterS,
          });
        }
      }
    }

    return props;
  }
}
