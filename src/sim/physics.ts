import { CarSpec, torqueCurve } from '../data/cars';
import { Difficulty, GearboxMode } from '../data/storage';
import { TrackGenerator } from './track';

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: number; // 0..1
  clutch: number; // 0..1
  ignitionHeld: boolean;
  shiftUpPressed: boolean;
  shiftDownPressed: boolean;
  highBeam: boolean;
  wipersOn: boolean;
}

export interface PhysicsState {
  // Position & heading in world coordinates
  x: number;
  y: number;
  z: number;
  yaw: number; // radians, 0 facing -Z, + right
  pitch: number; // rad (nose up +)
  roll: number; // rad (lean right +)
  // Velocities in world & car frame
  vx: number;
  vy: number;
  vz: number;
  speedMs: number;
  speedKmh: number;
  forwardVel: number;
  lateralVel: number;
  yawRate: number;
  slipAngleDeg: number; // signed slip angle
  // Track projection
  s: number;
  lateralM: number;
  roadHalfWidth: number;
  onSnowbank: boolean;
  snowDepth: number; // 0 on packed ruts, 0..1 deep bank
  airborne: boolean;
  airTime: number;
  lastJumpLanded: boolean;
  // Engine & drivetrain
  ignitionState: 'off' | 'cranking' | 'running';
  crankProgress: number; // 0..1
  rpm: number;
  gear: number; // -1 R, 0 N, 1..N
  shiftAnimTimer: number; // >0 when shifting hand animation active
  wheelSpin: number; // 0..1 excess slip
  limiterActive: boolean;
  clutchKicked: boolean;
  // Suspension visual offsets
  suspPitch: number;
  suspRoll: number;
  suspBounce: number;
  suspBounceVel: number;
  steerAngle: number; // smoothed wheel angle -1..1
  // Physics extras
  handbrakeUsedRecently: number;
  throttleLoad: number;
  brakeLoad: number;
  absActive: boolean;
  gLat: number;
  gLong: number;
  // Drift scoring
  driftActive: boolean;
  currentDriftPts: number;
  driftCombo: number;
  driftTimer: number; // grace timer before banking
  driftSign: -1 | 0 | 1;
  driftSwitches: number;
  driftBankedEvent: number; // >0 for 1 tick when banked
  bankedTotalPts: number;
  driftLostEvent: boolean;
  // Crash & progress
  crashed: boolean;
  crashSpeedKmh: number;
  crashReason: string;
  crashImpact: number; // 0..1 screen shake
  landingImpact: number; // 0..1
  // Windshield & cabin
  windowOpen: number; // 0 closed .. 1 open
  wiperPhase: number; // 0..1
  windshieldFog: number; // 0..1
}

export function createInitialState(track: TrackGenerator, startRunning: boolean): PhysicsState {
  const sample = track.sampleAt(8);
  return {
    x: sample.x,
    y: sample.y,
    z: sample.z,
    yaw: sample.heading,
    pitch: Math.atan(sample.slope),
    roll: sample.bank,
    vx: 0,
    vy: 0,
    vz: 0,
    speedMs: 0,
    speedKmh: 0,
    forwardVel: 0,
    lateralVel: 0,
    yawRate: 0,
    slipAngleDeg: 0,
    s: sample.s,
    lateralM: 0,
    roadHalfWidth: sample.halfWidth,
    onSnowbank: false,
    snowDepth: 0,
    airborne: false,
    airTime: 0,
    lastJumpLanded: false,
    ignitionState: startRunning ? 'running' : 'off',
    crankProgress: startRunning ? 1 : 0,
    rpm: startRunning ? 850 : 0,
    gear: 1,
    shiftAnimTimer: 0,
    wheelSpin: 0,
    limiterActive: false,
    clutchKicked: false,
    suspPitch: 0,
    suspRoll: 0,
    suspBounce: 0,
    suspBounceVel: 0,
    steerAngle: 0,
    handbrakeUsedRecently: 0,
    throttleLoad: 0,
    brakeLoad: 0,
    absActive: false,
    gLat: 0,
    gLong: 0,
    driftActive: false,
    currentDriftPts: 0,
    driftCombo: 1,
    driftTimer: 0,
    driftSign: 0,
    driftSwitches: 0,
    driftBankedEvent: 0,
    bankedTotalPts: 0,
    driftLostEvent: false,
    crashed: false,
    crashSpeedKmh: 0,
    crashReason: '',
    crashImpact: 0,
    landingImpact: 0,
    windowOpen: 0,
    wiperPhase: 0,
    windshieldFog: 0.25,
  };
}

/**
 * Steps physics at fixed dt (typically 1/120 or 1/60s clamped).
 * Tuned for weighty, thrilling rear-wheel-drive snow drifting.
 */
export function stepPhysics(
  st: PhysicsState,
  car: CarSpec,
  track: TrackGenerator,
  input: ControlInput,
  difficulty: Difficulty,
  gearbox: GearboxMode,
  steeringSpeed: number,
  windowTargetOpen: number,
  dt: number,
  ignoreCrashes = false,
): void {
  st.driftBankedEvent = 0;
  st.driftLostEvent = false;
  st.lastJumpLanded = false;
  st.clutchKicked = false;
  st.landingImpact = Math.max(0, st.landingImpact - dt * 3.5);
  st.crashImpact = Math.max(0, st.crashImpact - dt * 2.2);
  st.shiftAnimTimer = Math.max(0, st.shiftAnimTimer - dt);
  st.handbrakeUsedRecently = Math.max(0, st.handbrakeUsedRecently - dt);

  // Smooth window travel & frost fogging
  st.windowOpen += (windowTargetOpen - st.windowOpen) * Math.min(1, dt * 4.5);
  const fogTarget = st.windowOpen > 0.1 ? 0.08 : 0.42;
  st.windshieldFog += (fogTarget - st.windshieldFog) * dt * (input.wipersOn ? 0.08 : 0.035);
  if (input.wipersOn) {
    st.wiperPhase = (st.wiperPhase + dt * 1.15) % 1;
    st.windshieldFog = Math.max(0.05, st.windshieldFog - dt * 0.4);
  } else if (st.wiperPhase > 0.01 && st.wiperPhase < 0.99) {
    st.wiperPhase = Math.min(1, st.wiperPhase + dt * 1.3);
    if (st.wiperPhase >= 0.99) st.wiperPhase = 0;
  }

  // Smooth steering angle with speed sensitivity
  const steerRate = (6.8 + (1 - Math.min(1, st.speedKmh / 150)) * 2.8) * steeringSpeed;
  st.steerAngle += (input.steer - st.steerAngle) * Math.min(1, dt * steerRate);

  if (st.crashed) {
    st.vx *= Math.max(0, 1 - dt * 6);
    st.vz *= Math.max(0, 1 - dt * 6);
    st.speedMs = Math.hypot(st.vx, st.vz);
    st.speedKmh = st.speedMs * 3.6;
    st.rpm *= Math.max(0, 1 - dt * 4);
    st.ignitionState = 'off';
    return;
  }

  // Cold-start ignition at -34.0°C
  if (st.ignitionState === 'off') {
    if (input.ignitionHeld) {
      st.ignitionState = 'cranking';
      st.crankProgress = 0.02;
    }
    st.rpm += (0 - st.rpm) * Math.min(1, dt * 8);
  } else if (st.ignitionState === 'cranking') {
    if (input.ignitionHeld) {
      st.crankProgress += dt / 1.25; // ~1.25s cold crank
      st.rpm = 240 + Math.sin(st.crankProgress * 36) * 55;
      if (st.crankProgress >= 1) {
        st.crankProgress = 1;
        st.ignitionState = 'running';
        st.rpm = car.idleRpm + 950; // cold flare!
      }
    } else {
      st.ignitionState = 'off';
      st.crankProgress = 0;
    }
  }

  // Project onto road
  const proj = track.projectWorld(st.x, st.z, st.s);
  st.s = proj.s;
  st.lateralM = proj.lateral;
  st.roadHalfWidth = proj.sample.halfWidth;
  const roadSample = proj.sample;

  const absLat = Math.abs(st.lateralM);
  const bankStart = roadSample.halfWidth - 0.35;
  st.onSnowbank = absLat > bankStart;
  st.snowDepth = st.onSnowbank ? Math.min(1, (absLat - bankStart) / 3.2) : 0;

  // Basis vectors for car heading
  const fwdX = Math.sin(st.yaw);
  const fwdZ = -Math.cos(st.yaw);
  const rightX = Math.cos(st.yaw);
  const rightZ = Math.sin(st.yaw);

  let vFwd = st.vx * fwdX + st.vz * fwdZ;
  let vLat = st.vx * rightX + st.vz * rightZ;

  // Difficulty multipliers
  const diffGrip =
    difficulty === 'arcade' ? 1.22 : difficulty === 'optimum' ? 1.0 : 0.86;
  const diffAssist =
    difficulty === 'arcade' ? 0.65 : difficulty === 'optimum' ? 0.28 : 0.0;
  const snowGripMod = 1.0 - st.snowDepth * (difficulty === 'arcade' ? 0.18 : 0.32);

  // Wheel / gear logic
  const maxGear = car.gearRatios.length;
  const running = st.ignitionState === 'running';
  if (input.handbrake > 0.2) st.handbrakeUsedRecently = 1.2;

  // Handle manual shifts
  if (gearbox === 'manual') {
    if (input.shiftUpPressed && st.gear < maxGear) {
      st.gear = st.gear === -1 ? 0 : st.gear + 1;
      st.shiftAnimTimer = 0.28;
    }
    if (input.shiftDownPressed && st.gear > -1) {
      st.gear = st.gear - 1;
      st.shiftAnimTimer = 0.28;
    }
  } else {
    // Automatic gearbox (with S reverse when stopped)
    if (vFwd < 0.8 && input.brake > 0.5 && input.throttle < 0.1) {
      st.gear = -1;
    } else if (st.gear === -1 && input.throttle > 0.2 && vFwd > -1.2) {
      st.gear = 1;
    } else if (st.gear === 0 && input.throttle > 0.1) {
      st.gear = 1;
    } else if (st.gear >= 1 && running) {
      const upshiftRpm = car.redline * (0.86 - (st.driftActive ? 0.0 : 0.08 * (1 - input.throttle)));
      const downshiftRpm = car.redline * 0.42;
      if (st.rpm > upshiftRpm && st.gear < maxGear && !st.driftActive && st.wheelSpin < 0.45) {
        st.gear += 1;
        st.shiftAnimTimer = 0.22;
      } else if (st.rpm < downshiftRpm && st.gear > 1) {
        st.gear -= 1;
        st.shiftAnimTimer = 0.2;
      }
    }
  }

  const ratio =
    st.gear === -1
      ? car.reverseRatio
      : st.gear >= 1
      ? car.gearRatios[st.gear - 1]
      : 0;
  const totalRatio = ratio * car.finalDrive;

  // Clutch & RPM simulation
  const prevRpm = st.rpm;
  let driveForce = 0;
  st.limiterActive = false;
  st.wheelSpin = Math.max(0, st.wheelSpin - dt * 2.4);

  if (running) {
    const wheelOmega = vFwd / car.wheelRadiusM;
    const coupledRpm = Math.abs(wheelOmega * totalRatio) * (60 / (Math.PI * 2));
    const clutchFree = input.clutch > 0.5 || st.gear === 0;

    if (clutchFree) {
      const freeTarget = car.idleRpm + input.throttle * (car.fuelCutRpm - car.idleRpm);
      st.rpm += (freeTarget - st.rpm) * Math.min(1, dt * (input.throttle > 0.1 ? 8.5 : 5.5));
    } else {
      // Allow realistic rear-wheel slip to push RPM ahead of road speed!
      const slipBonus = input.throttle * (st.driftActive ? 1400 : 800) * (st.gear === 1 ? 1.5 : 0.9);
      const targetRpm = Math.max(car.idleRpm, coupledRpm + (input.throttle > 0.45 ? slipBonus * 0.65 : 0));
      st.rpm += (targetRpm - st.rpm) * Math.min(1, dt * 11.0);

      // Clutch-kick burst detection
      if (prevRpm - coupledRpm > 1200 && input.clutch < 0.2 && input.throttle > 0.55) {
        st.clutchKicked = true;
        st.wheelSpin = Math.min(1, st.wheelSpin + 0.7);
      }

      if (st.rpm >= car.fuelCutRpm - 60) {
        st.rpm = car.fuelCutRpm - 180 + Math.random() * 140;
        st.limiterActive = true;
      }

      // Calculate longitudinal torque at wheels
      const torqueFactor = torqueCurve(car, st.rpm);
      const throttleEff = st.limiterActive ? 0.15 : input.throttle;
      const engineTorque = car.torqueNm * torqueFactor * throttleEff;
      const rawWheelForce =
        totalRatio !== 0 ? (engineTorque * totalRatio * 0.88) / car.wheelRadiusM : 0;

      // Snow tire traction limit ("less gas is quicker"!)
      const rearWeight = car.massKg * 9.81 * (1 - car.weightFrontBias + st.gLong * 0.08);
      const maxRearTraction = rearWeight * 0.56 * car.gripScale * diffGrip * snowGripMod;

      const absRaw = Math.abs(rawWheelForce);
      if (absRaw > maxRearTraction) {
        st.wheelSpin = Math.min(1, (absRaw - maxRearTraction) / Math.max(1, maxRearTraction));
        // Wheelspin reduces forward drive slightly (realistic packed snow!)
        const spinEfficiency = 1.0 - st.wheelSpin * 0.22;
        driveForce = Math.sign(rawWheelForce) * maxRearTraction * spinEfficiency;
      } else {
        driveForce = rawWheelForce;
      }

      // Soft engine braking when lifting throttle
      if (input.throttle < 0.05 && Math.abs(vFwd) > 2 && st.gear !== 0) {
        driveForce -= Math.sign(vFwd) * (car.massKg * 0.55);
      }
    }
  }

  // Brakes (reverse when gear === -1 in automatic mode)
  let brakeForce = 0;
  st.absActive = false;
  if (gearbox === 'automatic' && st.gear === -1 && running) {
    // In automatic reverse, S acts as throttle backward, W brakes
    if (input.brake > 0.1) {
      driveForce = -car.massKg * 3.8 * input.brake;
    }
    if (input.throttle > 0.1 && vFwd < -0.5) {
      brakeForce = car.massKg * 6.5 * input.throttle;
    }
  } else if (input.brake > 0.01) {
    const maxBrake = car.massKg * 7.8 * diffGrip * snowGripMod;
    brakeForce = input.brake * maxBrake;
    if (input.brake > 0.72 && Math.abs(vFwd) > 7) {
      st.absActive = true;
      brakeForce *= 0.88 + 0.12 * Math.sin(performance.now() * 0.045);
    }
  }

  if (input.handbrake > 0.05) {
    brakeForce += car.massKg * 4.2 * input.handbrake;
  }

  // Aerodynamic drag + snow rolling resistance + deep snowbank drag
  const aeroDrag = 0.42 * vFwd * Math.abs(vFwd);
  const rollingDrag = vFwd * 12 + Math.sign(vFwd) * 145;
  const snowbankDrag = st.onSnowbank
    ? vFwd * (110 + st.snowDepth * 780) + Math.sign(vFwd) * st.snowDepth * 1900
    : 0;

  // Slope gravity component along road tangent
  const slopeAngle = Math.atan(roadSample.slope);
  const gravityFwd = -car.massKg * 9.81 * Math.sin(slopeAngle) * Math.cos(st.yaw - roadSample.heading);

  const prevVFwd = vFwd;
  const prevVLat = vLat;

  if (!st.airborne) {
    // Apply longitudinal acceleration
    let longForce = driveForce + gravityFwd - aeroDrag - rollingDrag - snowbankDrag;
    if (Math.abs(vFwd) < 0.25 && Math.abs(driveForce) < brakeForce + 120) {
      vFwd = 0;
    } else {
      longForce -= Math.sign(vFwd) * brakeForce;
      vFwd += (longForce / car.massKg) * dt;
      // Prevent braking from reversing direction accidentally
      if (Math.sign(prevVFwd) !== 0 && Math.sign(vFwd) !== Math.sign(prevVFwd) && input.brake > 0.1 && st.gear !== -1) {
        vFwd = 0;
      }
    }

    // Clamp top speed softly
    const maxMs = (car.topSpeedKmh / 3.6) * 1.05;
    vFwd = Math.max(-20, Math.min(maxMs, vFwd));

    // Lateral snow tire & drift dynamics
    const speedAbs = Math.hypot(vFwd, vLat);
    const speedFactor = Math.min(1, speedAbs / 3.8);
    const dirSign = vFwd >= -0.2 ? 1 : -1;

    // Front steering torque
    const steerMaxRad = 0.56 - Math.min(0.22, speedAbs * 0.0045);
    const frontSteer = st.steerAngle * steerMaxRad * dirSign;

    // Desired angular response + drift kick from wheelspin/handbrake/weight transfer
    const frontGrip = 1.08 * car.gripScale * diffGrip * snowGripMod + input.brake * 0.25;
    const rearGripBase = 0.94 * car.gripScale * diffGrip * snowGripMod;
    const rearGripDrop =
      input.handbrake * 0.62 +
      st.wheelSpin * (difficulty === 'arcade' ? 0.32 : 0.44) +
      (st.clutchKicked ? 0.45 : 0) +
      Math.max(0, input.throttle - 0.5) * 0.22;
    const rearGrip = Math.max(0.22, rearGripBase - rearGripDrop);

    // Slip angle estimation
    const slipRad = speedAbs > 2.2 ? Math.atan2(vLat, Math.max(2.0, Math.abs(vFwd))) : 0;
    st.slipAngleDeg = -(slipRad * 180) / Math.PI; // positive when tail swings left while steering right

    // Yaw moment (bicycle-inspired snow dynamics)
    const steerYawTorque = frontSteer * (3.85 / car.wheelbaseM) * Math.min(22, speedAbs) * frontGrip;
    const oversteerBias = (frontGrip - rearGrip) * 2.15;
    const driftTorque =
      slipRad * oversteerBias * Math.min(1, speedAbs / 9) * (input.throttle > 0.2 ? 1.25 : 0.65);

    // Countersteer assist (Arcade / Optimum)
    const assistDamp = diffAssist * (Math.abs(st.yawRate) * 2.2 + (slipRad * -Math.sign(vFwd)) * 1.4);

    // Snowbank gentle centering pull / tug when dipping wheels wide
    const bankPull = st.onSnowbank ? Math.sign(st.lateralM) * st.snowDepth * 0.65 : 0;

    const targetYawAccel =
      (steerYawTorque + driftTorque - st.yawRate * (2.6 + rearGrip * 2.4) - assistDamp) /
      car.inertiaScale;

    st.yawRate += (targetYawAccel * speedFactor + bankPull * 0.35) * dt;
    // Clamp runaway spins slightly on Arcade/Optimum
    const maxYawRate = difficulty === 'realistic' ? 3.4 : difficulty === 'optimum' ? 2.6 : 1.9;
    st.yawRate = Math.max(-maxYawRate, Math.min(maxYawRate, st.yawRate));
    st.yaw += st.yawRate * dt;

    // Lateral friction resisting sideways slide
    const latFriction = (4.8 * rearGrip + (1 - rearGrip) * 1.25) * (st.onSnowbank ? 1.35 : 1.0);
    // Centrifugal velocity transfer from rotating frame: d(vLat)/dt = -vFwd * yawRate - latFriction * vLat
    const latAccel = -vFwd * st.yawRate - vLat * latFriction;
    vLat += latAccel * dt;

    // If going straight slowly, snap lateral drift cleanly to 0
    if (speedAbs < 1.2) {
      vLat *= Math.max(0, 1 - dt * 10);
      st.yawRate *= Math.max(0, 1 - dt * 10);
    }

    // Reconstruct world velocity
    const nFwdX = Math.sin(st.yaw);
    const nFwdZ = -Math.cos(st.yaw);
    const nRightX = Math.cos(st.yaw);
    const nRightZ = Math.sin(st.yaw);
    st.vx = nFwdX * vFwd + nRightX * vLat;
    st.vz = nFwdZ * vFwd + nRightZ * vLat;

    // G-force estimates for head inertia & air freshener pendulum
    st.gLong = Math.max(-1.6, Math.min(1.4, (vFwd - prevVFwd) / (dt * 9.81)));
    st.gLat = Math.max(-1.8, Math.min(1.8, (vLat - prevVLat + vFwd * st.yawRate * dt) / (dt * 9.81)));
  } else {
    // Airborne physics: maintain momentum & subtle pitch
    st.yaw += st.yawRate * 0.25 * dt;
    st.gLong *= Math.max(0, 1 - dt * 5);
    st.gLat *= Math.max(0, 1 - dt * 5);
  }

  // Advance X/Z position
  st.x += st.vx * dt;
  st.z += st.vz * dt;

  // Vertical terrain & jump trajectory (ride smoothly UP onto the snowbank shoulder!)
  const newProj = track.projectWorld(st.x, st.z, st.s);
  const bankLift = newProj.sample.halfWidth - 0.35;
  const bankDepth = Math.abs(newProj.lateral) > bankLift
    ? Math.min(1, (Math.abs(newProj.lateral) - bankLift) / 3.2)
    : 0;
  const groundY = newProj.sample.y + bankDepth * 0.56;
  const targetVy = newProj.sample.slope * Math.max(0, vFwd);

  if (!st.airborne) {
    // Detect launch off crest
    if (st.vy - targetVy > 2.35 && st.speedKmh > 52 && roadSample.isJump) {
      st.airborne = true;
      st.airTime = 0;
    } else {
      st.y = groundY;
      st.vy = targetVy;
    }
  } else {
    st.vy -= 9.81 * dt;
    st.y += st.vy * dt;
    st.airTime += dt;
    if (st.y <= groundY) {
      st.y = groundY;
      st.airborne = false;
      st.lastJumpLanded = st.airTime > 0.28;
      st.landingImpact = Math.min(1, Math.abs(st.vy) / 8.5);
      st.suspBounceVel -= st.landingImpact * 1.4;
      st.vy = targetVy;
    }
  }

  st.forwardVel = vFwd;
  st.lateralVel = vLat;
  st.speedMs = Math.hypot(st.vx, st.vz);
  st.speedKmh = st.speedMs * 3.6;

  // Suspension spring-damper roll/pitch/bounce
  const targetPitch = Math.max(-0.08, Math.min(0.08, -st.gLong * 0.042));
  const targetRoll = Math.max(-0.09, Math.min(0.09, st.gLat * 0.048));
  st.suspPitch += (targetPitch - st.suspPitch) * Math.min(1, dt * 8.5);
  st.suspRoll += (targetRoll - st.suspRoll) * Math.min(1, dt * 9.0);
  const omega = car.springFreqHz * Math.PI * 2;
  const bounceAccel = -omega * omega * st.suspBounce - 2 * car.dampingRatio * omega * st.suspBounceVel;
  st.suspBounceVel += bounceAccel * dt;
  st.suspBounce = Math.max(-0.14, Math.min(0.14, st.suspBounce + st.suspBounceVel * dt));

  const targetRoadPitch = Math.atan(newProj.sample.slope) * Math.cos(st.yaw - newProj.sample.heading);
  st.pitch += (targetRoadPitch + st.suspPitch - st.pitch) * Math.min(1, dt * 12);
  st.roll += (newProj.sample.bank + st.suspRoll - st.roll) * Math.min(1, dt * 12);

  // Soft outer snowbank guardrail + hard forest tree crash check (prevents driving inside spruce branches!)
  const maxBankLat = newProj.sample.halfWidth + 2.6;
  if (Math.abs(newProj.lateral) > maxBankLat) {
    if (!ignoreCrashes && st.speedKmh > 66 && Math.abs(newProj.lateral) > maxBankLat + 0.5) {
      st.crashed = true;
      st.crashSpeedKmh = Math.round(st.speedKmh);
      st.crashReason = 'Hit pine trees off the snowbank';
      st.crashImpact = 1.0;
      st.driftLostEvent = st.currentDriftPts > 0;
      st.currentDriftPts = 0;
      st.driftActive = false;
      st.driftCombo = 1;
    } else {
      // Bounce gently back along snowbank wall with heavy snow spray drag
      const sign = Math.sign(newProj.lateral);
      const rx = Math.cos(newProj.sample.heading);
      const rz = Math.sin(newProj.sample.heading);
      const pen = Math.abs(newProj.lateral) - maxBankLat;
      st.x -= rx * sign * pen * 0.9;
      st.z -= rz * sign * pen * 0.9;
      st.vx *= 0.72;
      st.vz *= 0.72;
      st.crashImpact = Math.max(st.crashImpact, Math.min(0.6, st.speedKmh / 90));
    }
  }

  // Drift scoring system
  const absSlip = Math.abs(st.slipAngleDeg);
  const validSlide = !st.airborne && absSlip >= 10 && absSlip <= 82 && st.speedKmh >= 16 && !st.onSnowbank;
  if (validSlide) {
    const sign: -1 | 1 = st.slipAngleDeg >= 0 ? 1 : -1;
    if (st.driftSign !== 0 && st.driftSign !== sign && st.driftTimer > 0) {
      // Chained direction switch!
      st.driftSwitches += 1;
      st.driftCombo = Math.min(8, st.driftCombo + 1);
    }
    st.driftSign = sign;
    st.driftActive = true;
    st.driftTimer = 1.65;
    const rate = (absSlip - 8) * (st.speedKmh / 38) * 1.45 * st.driftCombo;
    st.currentDriftPts += rate * dt;
  } else if (st.driftActive) {
    st.driftTimer -= dt;
    if (st.driftTimer <= 0) {
      const gained = Math.round(st.currentDriftPts);
      if (gained >= 15) {
        st.bankedTotalPts += gained;
        st.driftBankedEvent = gained;
      }
      st.currentDriftPts = 0;
      st.driftCombo = 1;
      st.driftActive = false;
      st.driftSign = 0;
    }
  }
}
