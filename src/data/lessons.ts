import { CarId } from './cars';

export interface LessonStep {
  instruction: string;
  hint: string;
  goalType:
    | 'engine_on'
    | 'speed_reach'
    | 'brake_stop'
    | 'handbrake_drift'
    | 'power_drift'
    | 'switch_drift'
    | 'bank_points'
    | 'snowbank_exit'
    | 'jump'
    | 'manual_shift'
    | 'clutch_kick'
    | 'car_angle';
  target: number;
}

export interface LessonSpec {
  id: string;
  num: number;
  group: 'basics' | 'manual' | 'cars';
  title: string;
  subtitle: string;
  carId: CarId;
  forceManual?: boolean;
  startRunning?: boolean;
  requireCarUnlock?: CarId;
  seedOffset: number;
  curveScale: number;
  jumpBoost?: boolean;
  steps: LessonStep[];
}

export const LESSONS: LessonSpec[] = [
  {
    id: 'l1',
    num: 1,
    group: 'basics',
    title: 'Start and pull away',
    subtitle: 'Key, gas, brake',
    carId: 'e34',
    seedOffset: 101,
    curveScale: 0.15,
    steps: [
      { instruction: 'Start the engine: hold E', hint: 'At -34°C the starter takes a moment', goalType: 'engine_on', target: 1 },
      { instruction: 'Press the gas W gently and reach 40 km/h', hint: 'Wheels spin on snow: less gas is quicker', goalType: 'speed_reach', target: 40 },
      { instruction: 'Brake S smoothly back down to a stop', hint: 'ABS pulses on packed snow', goalType: 'brake_stop', target: 4 },
    ],
  },
  {
    id: 'l2',
    num: 2,
    group: 'basics',
    title: 'Brake before a bend',
    subtitle: 'What the boards mean and where to brake',
    carId: 'e34',
    seedOffset: 202,
    curveScale: 0.9,
    steps: [
      { instruction: 'Accelerate to 65 km/h', hint: 'Watch the pace note arrow up top', goalType: 'speed_reach', target: 65 },
      { instruction: 'Brake before the bend down to 35 km/h', hint: 'Slow in, smooth out on ice', goalType: 'brake_stop', target: 35 },
    ],
  },
  {
    id: 'l3',
    num: 3,
    group: 'basics',
    title: 'Handbrake slide',
    subtitle: 'The easiest way to get sideways',
    carId: 'e34',
    seedOffset: 303,
    curveScale: 0.85,
    steps: [
      { instruction: 'Build speed to 50 km/h', hint: 'Keep the wheel straight first', goalType: 'speed_reach', target: 50 },
      { instruction: 'Tap Space and steer into a 18° slide', hint: 'Countersteer as the tail swings', goalType: 'handbrake_drift', target: 18 },
    ],
  },
  {
    id: 'l4',
    num: 4,
    group: 'basics',
    title: 'Power slide',
    subtitle: 'No handbrake: the wheel and the right foot',
    carId: 'e34',
    seedOffset: 404,
    curveScale: 1.0,
    steps: [
      { instruction: 'Reach 50 km/h approaching a turn', hint: 'Load the front tyres slightly', goalType: 'speed_reach', target: 50 },
      { instruction: 'Hold a 20° power slide on throttle', hint: 'Balance angle with W and A/D', goalType: 'power_drift', target: 20 },
    ],
  },
  {
    id: 'l5',
    num: 5,
    group: 'basics',
    title: 'Change of direction',
    subtitle: 'From one slide straight into another',
    carId: 'e34',
    seedOffset: 505,
    curveScale: 1.15,
    steps: [
      { instruction: 'Swing from left slide into right slide', hint: 'Lift gas briefly to snap the weight', goalType: 'switch_drift', target: 2 },
    ],
  },
  {
    id: 'l6',
    num: 6,
    group: 'basics',
    title: 'A series for points',
    subtitle: 'How the multiplier grows and cars open',
    carId: 'e34',
    seedOffset: 606,
    curveScale: 0.95,
    steps: [
      { instruction: 'Bank 400 drift points in one run', hint: 'Straighten out for 1.5s to bank a streak', goalType: 'bank_points', target: 400 },
    ],
  },
  {
    id: 'l7',
    num: 7,
    group: 'basics',
    title: 'Out of a snowbank',
    subtitle: 'Off the road and sitting in the snow',
    carId: 'e34',
    seedOffset: 707,
    curveScale: 0.25,
    steps: [
      { instruction: 'Steer wide into the snowbank shoulder', hint: 'Feel the drag and muffled snow roar', goalType: 'snowbank_exit', target: 1 },
      { instruction: 'Ease back onto the packed ruts at 35 km/h', hint: 'Steer gently instead of slamming full gas', goalType: 'speed_reach', target: 35 },
    ],
  },
  {
    id: 'l8',
    num: 8,
    group: 'basics',
    title: 'A jump',
    subtitle: 'Take off and land straight',
    carId: 'e34',
    seedOffset: 808,
    curveScale: 0.35,
    jumpBoost: true,
    steps: [
      { instruction: 'Hit a snow crest at 65+ km/h and catch air', hint: 'Keep the wheel straight on landing', goalType: 'jump', target: 1 },
    ],
  },
  {
    id: 'l9',
    num: 9,
    group: 'manual',
    title: 'Pull away and change gears',
    subtitle: 'Lever, clutch and revs',
    carId: 'e34',
    forceManual: true,
    startRunning: true,
    seedOffset: 909,
    curveScale: 0.25,
    steps: [
      { instruction: 'Shift up with C (clutch Shift optional) into 3rd', hint: 'Listen for the engine climbing toward 5 000 rpm', goalType: 'manual_shift', target: 3 },
    ],
  },
  {
    id: 'l10',
    num: 10,
    group: 'manual',
    title: 'Clutch kick',
    subtitle: 'Break the tail loose with the engine',
    carId: 'e34',
    forceManual: true,
    startRunning: true,
    seedOffset: 1010,
    curveScale: 0.85,
    steps: [
      { instruction: 'Hold Shift while on W, then dump it in a turn', hint: 'Spiking RPM sends a shock through the rear axle', goalType: 'clutch_kick', target: 1 },
    ],
  },
  {
    id: 'l11',
    num: 11,
    group: 'cars',
    title: 'E34 · Slide by inertia',
    subtitle: 'The engine is weak: the weight of the car breaks the tail loose',
    carId: 'e34',
    startRunning: true,
    seedOffset: 1111,
    curveScale: 1.05,
    steps: [
      { instruction: 'Hold a 24° drift in the E34', hint: 'Use weight transfer before the apex', goalType: 'car_angle', target: 24 },
    ],
  },
  {
    id: 'l12',
    num: 12,
    group: 'cars',
    title: 'E30 · It lives at the top',
    subtitle: 'S14 rewards high revs and fast hands',
    carId: 'e30',
    startRunning: true,
    requireCarUnlock: 'e30',
    seedOffset: 1212,
    curveScale: 1.15,
    steps: [
      { instruction: 'Hold a 26° drift in the E30', hint: 'Short wheelbase snaps fast — catch it early', goalType: 'car_angle', target: 26 },
    ],
  },
  {
    id: 'l13',
    num: 13,
    group: 'cars',
    title: 'E46 · Gas by the drop',
    subtitle: 'Feather the throttle on the razor edge of traction',
    carId: 'e46',
    startRunning: true,
    requireCarUnlock: 'e46',
    seedOffset: 1313,
    curveScale: 1.05,
    steps: [
      { instruction: 'Hold a 28° drift in the E46', hint: 'Let the S54 sing in 2nd or 3rd', goalType: 'car_angle', target: 28 },
    ],
  },
  {
    id: 'l14',
    num: 14,
    group: 'cars',
    title: 'E92 · Kickdown',
    subtitle: 'Carry big speed through long snowy sweepers',
    carId: 'e92',
    startRunning: true,
    requireCarUnlock: 'e92',
    seedOffset: 1414,
    curveScale: 0.95,
    steps: [
      { instruction: 'Hold a 30° drift in the E92', hint: 'High-rev V8 loves sweeping fast corners', goalType: 'car_angle', target: 30 },
    ],
  },
  {
    id: 'l15',
    num: 15,
    group: 'cars',
    title: 'E36 · Deep angle',
    subtitle: '450 hp on packed winter ruts',
    carId: 'e36',
    startRunning: true,
    requireCarUnlock: 'e36',
    seedOffset: 1515,
    curveScale: 1.1,
    steps: [
      { instruction: 'Hold a 34° drift in the E36', hint: 'Commit early and ride the limiter', goalType: 'car_angle', target: 34 },
    ],
  },
];
