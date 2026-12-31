import { CarId } from './cars';

export type Difficulty = 'arcade' | 'optimum' | 'realistic';
export type GearboxMode = 'automatic' | 'manual';
export type SteeringInput = 'keys' | 'mouse' | 'controller';
export type GraphicsPreset = 'smooth' | 'balanced' | 'beautiful' | 'manual';
export type RecordCamera = 'fpv' | 'phone';
export type Language = 'EN' | 'RU' | 'DE' | 'FR' | 'ES' | 'PT' | 'AR' | 'JA' | 'ZH';

export interface SeatSettings {
  focalLengthMm: number; // 14..32 (18 default)
  offsetXCm: number; // -15..15
  offsetYCm: number; // -12..12
  offsetZCm: number; // -20..20
  pitchDeg: number; // -12..14 (+4 default)
  speedFov: number; // 0..1
  speedLean: number; // 0..1
  bumpShake: number; // 0..2
  driftShake: number; // 0..2
  engineShake: number; // 0..2
}

export interface AudioSettings {
  master: number; // 0..1
  tyres: number; // 0..1
  engine: number; // 0..1
  exhaust: number; // 0..1
  radio: number; // 0..1
  muted: boolean;
}

export interface RenderFeatures {
  volumetricFog: boolean;
  planarReflection: boolean;
  sss: boolean;
  ssao: boolean;
  shadows: boolean;
  motionBlur: boolean;
}

export interface GraphicsSettings {
  mode: GraphicsPreset;
  renderScale: number; // 0.5..1.0
  fpsLimit: 30 | 60 | 120 | 0; // 0 = unlimited
  showFps: boolean;
  aa: 'auto' | 'off' | '2x' | '4x';
  features: RenderFeatures;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  carId: CarId;
  mode: 'endless' | 'sprint';
  stageId?: string;
  difficulty: Difficulty;
  points?: number;
  timeSec?: number;
  distanceM?: number;
  date: string;
}

export interface SaveData {
  profileName: string;
  isGuest: boolean;
  tutorialSeen: boolean;
  language: Language;
  selectedCar: CarId;
  unlockedCars: CarId[];
  driftPoints: number;
  carPoints: Record<CarId, number>;
  bestEndless: Record<CarId, number>;
  bestSprint: Record<string, number>; // `${stageId}:${carId}:${difficulty}` -> seconds
  completedLessons: string[];
  difficulty: Difficulty;
  gearbox: GearboxMode;
  steering: SteeringInput;
  steeringSpeed: number; // 0.4..1.8
  showHud: boolean;
  showPoints: boolean;
  recordCamera: RecordCamera;
  autoRecord: boolean;
  seat: SeatSettings;
  audio: AudioSettings;
  graphics: GraphicsSettings;
  leaderboard: LeaderboardEntry[];
}

const STORAGE_KEY = 'rave34_save_v1';

export const DEFAULT_SEAT: SeatSettings = {
  focalLengthMm: 18,
  offsetXCm: 0,
  offsetYCm: 0,
  offsetZCm: 0,
  pitchDeg: 4,
  speedFov: 0.45,
  speedLean: 0.65,
  bumpShake: 0.75,
  driftShake: 0.65,
  engineShake: 0.55,
};

export const DEFAULT_SAVE: SaveData = {
  profileName: 'Guest',
  isGuest: true,
  tutorialSeen: false,
  language: 'EN',
  selectedCar: 'e34',
  unlockedCars: ['e34'],
  driftPoints: 0,
  carPoints: { e34: 0, e30: 0, e46: 0, e92: 0, e36: 0 },
  bestEndless: { e34: 0, e30: 0, e46: 0, e92: 0, e36: 0 },
  bestSprint: {},
  completedLessons: [],
  difficulty: 'optimum',
  gearbox: 'automatic',
  steering: 'keys',
  steeringSpeed: 1.0,
  showHud: true,
  showPoints: true,
  recordCamera: 'fpv',
  autoRecord: false,
  seat: { ...DEFAULT_SEAT },
  audio: {
    master: 0.8,
    tyres: 1.0,
    engine: 1.0,
    exhaust: 1.0,
    radio: 0.35,
    muted: false,
  },
  graphics: {
    mode: 'balanced',
    renderScale: 1.0,
    fpsLimit: 0,
    showFps: false,
    aa: 'auto',
    features: {
      volumetricFog: true,
      planarReflection: true,
      sss: true,
      ssao: true,
      shadows: true,
      motionBlur: true,
    },
  },
  leaderboard: [],
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      carPoints: { ...DEFAULT_SAVE.carPoints, ...(parsed.carPoints ?? {}) },
      bestEndless: { ...DEFAULT_SAVE.bestEndless, ...(parsed.bestEndless ?? {}) },
      bestSprint: { ...(parsed.bestSprint ?? {}) },
      seat: { ...DEFAULT_SEAT, ...(parsed.seat ?? {}) },
      audio: { ...DEFAULT_SAVE.audio, ...(parsed.audio ?? {}) },
      graphics: {
        ...DEFAULT_SAVE.graphics,
        ...(parsed.graphics ?? {}),
        features: {
          ...DEFAULT_SAVE.graphics.features,
          ...(parsed.graphics?.features ?? {}),
        },
      },
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard : [],
      unlockedCars:
        Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length > 0
          ? parsed.unlockedCars
          : ['e34'],
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}
