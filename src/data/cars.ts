export type CarId = 'e34' | 'e30' | 'e46' | 'e92' | 'e36';

export interface CarSpec {
  id: CarId;
  name: string;
  engine: string;
  gearboxName: string;
  hp: number;
  torqueNm: number;
  redline: number;
  idleRpm: number;
  fuelCutRpm: number;
  massKg: number;
  topSpeedKmh: number;
  maxDialKmh: number;
  maxDialRpm: number;
  wheelbaseM: number;
  trackWidthM: number;
  weightFrontBias: number;
  cgHeightM: number;
  gearRatios: number[]; // 1st..N
  reverseRatio: number;
  finalDrive: number;
  wheelRadiusM: number;
  springFreqHz: number;
  dampingRatio: number;
  gripScale: number;
  inertiaScale: number;
  cylinders: 4 | 6 | 8;
  unlockPoints: number;
  unlockPrevCar?: CarId;
  dashStyle: 'e34' | 'e30' | 'e46' | 'e92' | 'e36';
  wheelSpokes: 3 | 4;
  hoodColor: number;
  trimColor: number;
  headlightColor: number;
  headlightIntensity: number;
  hasMStripe: boolean;
  schoolTitle: string;
  schoolDesc: string;
  bio: string;
}

export const CARS: CarSpec[] = [
  {
    id: 'e34',
    name: 'E34',
    engine: 'M50B25',
    gearboxName: 'ZF S5D 310',
    hp: 192,
    torqueNm: 245,
    redline: 6500,
    idleRpm: 780,
    fuelCutRpm: 6600,
    massKg: 1445,
    topSpeedKmh: 228,
    maxDialKmh: 240,
    maxDialRpm: 7000,
    wheelbaseM: 2.76,
    trackWidthM: 1.48,
    weightFrontBias: 0.52,
    cgHeightM: 0.53,
    gearRatios: [4.2, 2.49, 1.66, 1.24, 1.0],
    reverseRatio: -3.89,
    finalDrive: 3.46,
    wheelRadiusM: 0.315,
    springFreqHz: 1.28,
    dampingRatio: 0.72,
    gripScale: 1.0,
    inertiaScale: 1.05,
    cylinders: 6,
    unlockPoints: 0,
    dashStyle: 'e34',
    wheelSpokes: 4,
    hoodColor: 0x0f1217,
    trimColor: 0x1a1512,
    headlightColor: 0xffd5a0,
    headlightIntensity: 1.0,
    hasMStripe: false,
    schoolTitle: 'E34 · Slide by inertia',
    schoolDesc: 'The engine is weak: the weight of the car breaks the tail loose',
    bio: "Dad's 1992 touring sedan. Heavy nose, silky inline-six, forgiving pendulum drift.",
  },
  {
    id: 'e30',
    name: 'E30',
    engine: 'S14B25',
    gearboxName: 'Getrag 265',
    hp: 238,
    torqueNm: 240,
    redline: 7100,
    idleRpm: 920,
    fuelCutRpm: 7250,
    massKg: 1275,
    topSpeedKmh: 248,
    maxDialKmh: 260,
    maxDialRpm: 8000,
    wheelbaseM: 2.56,
    trackWidthM: 1.41,
    weightFrontBias: 0.51,
    cgHeightM: 0.50,
    gearRatios: [3.72, 2.4, 1.77, 1.26, 1.0],
    reverseRatio: -3.45,
    finalDrive: 3.25,
    wheelRadiusM: 0.305,
    springFreqHz: 1.52,
    dampingRatio: 0.78,
    gripScale: 1.04,
    inertiaScale: 0.84,
    cylinders: 4,
    unlockPoints: 6000,
    unlockPrevCar: 'e34',
    dashStyle: 'e30',
    wheelSpokes: 3,
    hoodColor: 0x121012,
    trimColor: 0x18181b,
    headlightColor: 0xffcb8c,
    headlightIntensity: 0.92,
    hasMStripe: true,
    schoolTitle: 'E30 · It lives at the top',
    schoolDesc: 'Keep the S14 above 4 500 rpm and snap it from corner to corner',
    bio: 'Featherweight homologation coupe. Short wheelbase, eager front end, razor-sharp inline-four.',
  },
  {
    id: 'e46',
    name: 'E46',
    engine: 'S54B32',
    gearboxName: 'Getrag 420G',
    hp: 343,
    torqueNm: 365,
    redline: 7900,
    idleRpm: 880,
    fuelCutRpm: 8000,
    massKg: 1645,
    topSpeedKmh: 250,
    maxDialKmh: 300,
    maxDialRpm: 9000,
    wheelbaseM: 2.73,
    trackWidthM: 1.51,
    weightFrontBias: 0.505,
    cgHeightM: 0.50,
    gearRatios: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83],
    reverseRatio: -3.75,
    finalDrive: 3.62,
    wheelRadiusM: 0.32,
    springFreqHz: 1.62,
    dampingRatio: 0.80,
    gripScale: 1.06,
    inertiaScale: 1.0,
    cylinders: 6,
    unlockPoints: 14000,
    unlockPrevCar: 'e30',
    dashStyle: 'e46',
    wheelSpokes: 3,
    hoodColor: 0x101318,
    trimColor: 0x22252b,
    headlightColor: 0xe6eeff,
    headlightIntensity: 1.25,
    hasMStripe: true,
    schoolTitle: 'E46 · Gas by the drop',
    schoolDesc: 'S54 breaks traction in third: feather the throttle mid-drift',
    bio: 'Metallic straight-six symphony with xenons cutting hard through blizzard night.',
  },
  {
    id: 'e92',
    name: 'E92',
    engine: 'S65B40',
    gearboxName: 'Getrag GS6-53BZ',
    hp: 420,
    torqueNm: 400,
    redline: 8300,
    idleRpm: 850,
    fuelCutRpm: 8400,
    massKg: 1655,
    topSpeedKmh: 262,
    maxDialKmh: 320,
    maxDialRpm: 9000,
    wheelbaseM: 2.76,
    trackWidthM: 1.54,
    weightFrontBias: 0.515,
    cgHeightM: 0.49,
    gearRatios: [4.06, 2.4, 1.58, 1.19, 1.0, 0.87],
    reverseRatio: -3.68,
    finalDrive: 3.85,
    wheelRadiusM: 0.328,
    springFreqHz: 1.72,
    dampingRatio: 0.82,
    gripScale: 1.09,
    inertiaScale: 1.03,
    cylinders: 8,
    unlockPoints: 26000,
    unlockPrevCar: 'e46',
    dashStyle: 'e92',
    wheelSpokes: 3,
    hoodColor: 0x0d1015,
    trimColor: 0x242830,
    headlightColor: 0xf0f5ff,
    headlightIntensity: 1.35,
    hasMStripe: true,
    schoolTitle: 'E92 · Kickdown',
    schoolDesc: 'Let the 8 400 rpm V8 breathe on long high-speed sweepers',
    bio: 'High-revving naturally aspirated V8 behind a sculpted twin-hump hood.',
  },
  {
    id: 'e36',
    name: 'E36',
    engine: 'S54B32 Tuned',
    gearboxName: 'SMG II / 420G',
    hp: 450,
    torqueNm: 416,
    redline: 8600,
    idleRpm: 980,
    fuelCutRpm: 8700,
    massKg: 1535,
    topSpeedKmh: 262,
    maxDialKmh: 300,
    maxDialRpm: 9000,
    wheelbaseM: 2.70,
    trackWidthM: 1.48,
    weightFrontBias: 0.50,
    cgHeightM: 0.47,
    gearRatios: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83],
    reverseRatio: -3.75,
    finalDrive: 3.91,
    wheelRadiusM: 0.312,
    springFreqHz: 1.85,
    dampingRatio: 0.84,
    gripScale: 1.12,
    inertiaScale: 0.91,
    cylinders: 6,
    unlockPoints: 42000,
    unlockPrevCar: 'e92',
    dashStyle: 'e36',
    wheelSpokes: 3,
    hoodColor: 0x101014,
    trimColor: 0x1f2228,
    headlightColor: 0xffe4bd,
    headlightIntensity: 1.18,
    hasMStripe: true,
    schoolTitle: 'E36 · Deep angle',
    schoolDesc: 'Hold massive angle on throttle without losing exit speed',
    bio: 'Built winter weapon: welded diff feel, violent S54 swap, driver-angled cockpit.',
  },
];

export const CAR_MAP: Record<CarId, CarSpec> = Object.fromEntries(
  CARS.map((c) => [c.id, c]),
) as Record<CarId, CarSpec>;

/** Returns normalized torque factor (0.0..1.0+) for a given RPM */
export function torqueCurve(car: CarSpec, rpm: number): number {
  const norm = Math.max(0, Math.min(1.05, (rpm - car.idleRpm) / (car.redline - car.idleRpm)));
  if (car.cylinders === 4) {
    // Peakier S14 curve
    return 0.46 + 0.54 * Math.sin(Math.pow(norm, 0.82) * Math.PI * 0.92);
  }
  if (car.cylinders === 8) {
    // Broad flat V8 pull building up top
    return 0.62 + 0.38 * Math.sin(Math.pow(norm, 0.9) * Math.PI * 0.88);
  }
  // Inline-6 sweet spot
  const lowEnd = car.id === 'e34' ? 0.62 : 0.55;
  return lowEnd + (1 - lowEnd) * Math.sin(Math.pow(norm, 0.78) * Math.PI * 0.9);
}

export function getNextLockedCar(unlocked: CarId[]): CarSpec | null {
  for (const car of CARS) {
    if (!unlocked.includes(car.id)) return car;
  }
  return null;
}
