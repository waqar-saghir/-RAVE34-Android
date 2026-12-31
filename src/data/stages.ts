export interface StageSpec {
  id: string;
  index: number;
  name: string;
  lengthM: number;
  seed: number;
  roadWidthM: number;
  lampIntervalM: number; // 0 = mostly dark forest
  treeDensity: number;
  curveIntensity: number;
  jumpFrequency: number;
  snowIntensity: number;
  lampWarmChance: number;
  fogDensity: number;
  description: string;
}

export const STAGES: StageSpec[] = [
  {
    id: 'prologue',
    index: 1,
    name: 'Prologue',
    lengthM: 2500,
    seed: 1034,
    roadWidthM: 9.2,
    lampIntervalM: 64,
    treeDensity: 0.92,
    curveIntensity: 0.82,
    jumpFrequency: 0.18,
    snowIntensity: 1.0,
    lampWarmChance: 0.55,
    fogDensity: 0.0145,
    description: 'Lit winter road out of town. Sweeping bends and packed ruts.',
  },
  {
    id: 'jumps',
    index: 2,
    name: 'Jumps',
    lengthM: 4400,
    seed: 2048,
    roadWidthM: 8.6,
    lampIntervalM: 82,
    treeDensity: 0.85,
    curveIntensity: 0.78,
    jumpFrequency: 0.92,
    snowIntensity: 1.05,
    lampWarmChance: 0.45,
    fogDensity: 0.014,
    description: 'Fast crests and blind snow rollers. Line up straight before takeoff.',
  },
  {
    id: 'serpentine',
    index: 3,
    name: 'Serpentine',
    lengthM: 3700,
    seed: 3091,
    roadWidthM: 8.0,
    lampIntervalM: 90,
    treeDensity: 1.0,
    curveIntensity: 1.38,
    jumpFrequency: 0.12,
    snowIntensity: 1.15,
    lampWarmChance: 0.65,
    fogDensity: 0.016,
    description: 'Tight linked switchbacks down a snowy pine ridge.',
  },
  {
    id: 'white-field',
    index: 4,
    name: 'White Field',
    lengthM: 5900,
    seed: 4127,
    roadWidthM: 10.6,
    lampIntervalM: 145,
    treeDensity: 0.34,
    curveIntensity: 0.95,
    jumpFrequency: 0.42,
    snowIntensity: 1.45,
    lampWarmChance: 0.35,
    fogDensity: 0.0195,
    description: 'Open frozen tundra with drifting snow and scarce streetlights.',
  },
  {
    id: 'black-forest',
    index: 5,
    name: 'Black Forest',
    lengthM: 5100,
    seed: 5510,
    roadWidthM: 7.4,
    lampIntervalM: 220,
    treeDensity: 1.25,
    curveIntensity: 1.18,
    jumpFrequency: 0.32,
    snowIntensity: 1.2,
    lampWarmChance: 0.25,
    fogDensity: 0.0185,
    description: 'Narrow dark pine corridor. Only headlights and red reflectors.',
  },
  {
    id: 'long-night',
    index: 6,
    name: 'Long Night',
    lengthM: 9300,
    seed: 9340,
    roadWidthM: 8.5,
    lampIntervalM: 108,
    treeDensity: 0.95,
    curveIntensity: 1.12,
    jumpFrequency: 0.55,
    snowIntensity: 1.3,
    lampWarmChance: 0.5,
    fogDensity: 0.0165,
    description: 'The full winter endurance test across forest, field, and ridge.',
  },
];

export const ENDLESS_SPEC: StageSpec = {
  id: 'endless',
  index: 0,
  name: 'Endless Rally',
  lengthM: 999999,
  seed: 34034,
  roadWidthM: 9.0,
  lampIntervalM: 72,
  treeDensity: 0.95,
  curveIntensity: 0.95,
  jumpFrequency: 0.36,
  snowIntensity: 1.1,
  lampWarmChance: 0.52,
  fogDensity: 0.015,
  description: 'Infinite winter night road. Chain slides for points.',
};

export const SCHOOL_SPEC: StageSpec = {
  id: 'school',
  index: 0,
  name: 'Driving School',
  lengthM: 18000,
  seed: 7701,
  roadWidthM: 11.0,
  lampIntervalM: 58,
  treeDensity: 0.65,
  curveIntensity: 0.68,
  jumpFrequency: 0.35,
  snowIntensity: 0.9,
  lampWarmChance: 0.6,
  fogDensity: 0.0135,
  description: 'Wide lit snow training road.',
};

export const TOTAL_SPRINT_KM = STAGES.reduce((acc, s) => acc + s.lengthM, 0) / 1000;
