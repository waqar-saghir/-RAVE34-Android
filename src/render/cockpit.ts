import * as THREE from 'three';
import { CarSpec } from '../data/cars';
import { PhysicsState } from '../sim/physics';
import { RecordCamera, SeatSettings } from '../data/storage';
import {
  createRoundelTexture,
  createSoftGlowTexture,
  createWindshieldFrostTexture,
} from './textures';
import {
  createChampagneWeaveTextures,
  createClimatePanelTexture,
  createMerinoLeatherTextures,
  createPedalTexture,
  createSpeakerGrilleTextures,
  createWheelButtonTexture,
  IDriveScreenCanvas,
  M5DigitalClusterCanvas,
} from './m5Textures';
import { enhanceCabinRimMaterial } from './shaders';

/** Helper: smooth rounded-rectangle THREE.Shape centered at (0,0) */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const rr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return s;
}

/** Remap ShapeGeometry UVs from raw shape meters to normalized [0..1, 0..1] (fixes black/cropped CanvasTextures!) */
function roundedPlaneGeo(w: number, h: number, r: number, segs = 16): THREE.ShapeGeometry {
  const geo = new THREE.ShapeGeometry(roundedRectShape(w, h, r), segs);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const spanX = bb.max.x - bb.min.x || 1;
  const spanY = bb.max.y - bb.min.y || 1;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) - bb.min.x) / spanX, (uv.getY(i) - bb.min.y) / spanY);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * High-poly curved BMW M5 (F90) first-person interior faithful to the reference photo:
 * - Sculpted stitched Merino black leather multi-layer dashboard & sweeping upper cowl
 * - Champagne-gold satin diagonal aluminum-carbon weave trim flowing door-to-door & console
 * - Floating widescreen curved iDrive 6/7 tablet display with live Media/Map/Telemetry tiles
 * - Recessed digital M5 Live Cockpit cluster with white rings & glowing red needles
 * - Gloss mirror piano-black center console, dual-zone climate panel (19.5°/21.5°),
 *   sculpted M5 electronic gear selector (red M stripe), knurled iDrive rotary controller
 * - High-poly contoured 3-spoke M5 steering wheel (thumb swells, M tri-color rim stitch,
 *   satin aluminum Y-spokes, red M1/M2 paddle buttons, backlit button decals, shift paddles)
 * - Brushed perforated Bowers & Wilkins aluminum tweeter grilles, sweeping door cards,
 *   window switches, dual M wing mirrors, thin frameless rearview mirror, swinging freshener,
 *   brushed aluminum M pedals, and Merino leather split armrests & seat bolsters!
 */
export class CockpitRig {
  readonly root = new THREE.Group();
  readonly camera: THREE.PerspectiveCamera;
  readonly mirrorCamera: THREE.PerspectiveCamera;
  readonly mirrorTarget: THREE.WebGLRenderTarget;

  private cabinGroup = new THREE.Group();
  private cluster = new M5DigitalClusterCanvas();
  private idrive = new IDriveScreenCanvas();
  private steeringPivot = new THREE.Group();
  private wheelMeshGroup = new THREE.Group();
  private airFreshenerPivot = new THREE.Group();
  private wiperLeftPivot = new THREE.Group();
  private wiperRightPivot = new THREE.Group();
  private doorWindowMesh: THREE.Mesh;
  private hoodMesh: THREE.Mesh;
  private frostMesh: THREE.Mesh;
  private headlightL: THREE.SpotLight;
  private headlightR: THREE.SpotLight;
  private roadFillLight: THREE.SpotLight;
  private beamConeL: THREE.Mesh;
  private beamConeR: THREE.Mesh;
  private cabinAmbientLamp: THREE.PointLight;
  private clusterBounceLight: THREE.PointLight;
  private idriveBounceLight: THREE.PointLight;
  private roofDomeLight: THREE.PointLight;
  private gearShiftKnobGroup = new THREE.Group();

  // Air freshener pendulum physics
  private freshenerAng = 0;
  private freshenerVel = 0;
  private freshenerPitch = 0;
  private freshenerPitchVel = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private targetLookYaw = 0;
  private targetLookPitch = 0;
  private car: CarSpec;
  private shakeTime = 0;
  private rimLampColor = { value: new THREE.Color(0xcce2ff) };
  private rimLampStrength = { value: 0.0 };

  constructor(car: CarSpec, aspect: number) {
    this.car = car;
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.06, 600);
    this.camera.rotation.order = 'YXZ';

    this.mirrorTarget = new THREE.WebGLRenderTarget(512, 160, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.mirrorCamera = new THREE.PerspectiveCamera(44, 3.2, 0.4, 240);
    this.mirrorCamera.rotation.order = 'YXZ';

    // === HIGH-RES PROCEDURAL PBR MATERIALS ===
    const merino = createMerinoLeatherTextures(2.0, 2.0);
    const merinoMat = new THREE.MeshStandardMaterial({
      map: merino.map,
      normalMap: merino.normalMap,
      normalScale: new THREE.Vector2(0.10, 0.10),
      roughnessMap: merino.roughnessMap,
      roughness: 0.94,
      metalness: 0.01,
      color: 0x3b3e44, // authentic smooth matte black BMW Merino leather
    });
    enhanceCabinRimMaterial(merinoMat, this.rimLampColor, this.rimLampStrength, 0.14);

    const alcantaraMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c0f,
      roughness: 0.96,
      metalness: 0.0,
    });

    const champagne = createChampagneWeaveTextures();
    champagne.map.repeat.set(2.8, 2.8);
    champagne.normalMap.repeat.set(2.8, 2.8);
    champagne.roughnessMap.repeat.set(2.8, 2.8);
    const champagneMat = new THREE.MeshPhysicalMaterial({
      map: champagne.map,
      normalMap: champagne.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: champagne.roughnessMap,
      roughness: 0.30,
      metalness: 0.56,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
      color: 0xe6dec2,
    });

    const pianoBlackMat = new THREE.MeshPhysicalMaterial({
      color: 0x06070a,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const satinAluMat = new THREE.MeshStandardMaterial({
      color: 0xd0d5dc,
      roughness: 0.28,
      metalness: 0.88,
    });

    const redMMat = new THREE.MeshPhysicalMaterial({
      color: 0xe62b22,
      roughness: 0.24,
      metalness: 0.22,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
      emissive: 0x520804,
      emissiveIntensity: 0.55,
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe8edf4,
      roughness: 0.12,
      metalness: 0.96,
    });

    const bwTex = createSpeakerGrilleTextures();
    const bwSpeakerMat = new THREE.MeshStandardMaterial({
      map: bwTex.map,
      normalMap: bwTex.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.28,
      metalness: 0.88,
    });

    // === HEADLIGHTS (crisp bright beams with soft PCF shadows!) ===
    const targetL = new THREE.Object3D();
    targetL.position.set(-0.9, -0.55, -52);
    const targetR = new THREE.Object3D();
    targetR.position.set(0.9, -0.55, -52);
    const targetFill = new THREE.Object3D();
    targetFill.position.set(0, -0.45, -24);
    this.root.add(targetL, targetR, targetFill);

    this.headlightL = new THREE.SpotLight(car.headlightColor, 265 * car.headlightIntensity, 195, 0.72, 0.85, 1.25);
    this.headlightL.position.set(-0.78, 0.74, -1.75);
    this.headlightL.target = targetL;
    this.headlightL.castShadow = true;
    this.headlightL.shadow.mapSize.set(1024, 1024);
    this.headlightL.shadow.camera.near = 1.2;
    this.headlightL.shadow.camera.far = 90;
    this.headlightL.shadow.bias = -0.0005;
    this.headlightL.shadow.normalBias = 0.04;
    this.headlightL.shadow.radius = 4.5;

    this.headlightR = new THREE.SpotLight(car.headlightColor, 265 * car.headlightIntensity, 195, 0.72, 0.85, 1.25);
    this.headlightR.position.set(0.78, 0.74, -1.75);
    this.headlightR.target = targetR;

    this.roadFillLight = new THREE.SpotLight(car.headlightColor, 145 * car.headlightIntensity, 46, 1.05, 0.95, 1.1);
    this.roadFillLight.position.set(0, 0.95, -1.4);
    this.roadFillLight.target = targetFill;
    this.root.add(this.headlightL, this.headlightR, this.roadFillLight);

    const beamGeo = new THREE.ConeGeometry(4.6, 28, 24, 1, true);
    beamGeo.translate(0, -14, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: car.headlightColor,
      transparent: true,
      opacity: 0.024,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.beamConeL = new THREE.Mesh(beamGeo, beamMat);
    this.beamConeL.position.set(-0.74, 0.65, -1.85);
    this.beamConeR = new THREE.Mesh(beamGeo, beamMat);
    this.beamConeR.position.set(0.74, 0.65, -1.85);
    this.root.add(this.beamConeL, this.beamConeR);

    const mistTex = createSoftGlowTexture();
    const mistSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mistTex,
        color: car.headlightColor,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mistSprite.position.set(0, 0.95, -13.5);
    mistSprite.scale.set(18, 5.2, 1);
    this.root.add(mistSprite);

    // === SCULPTED CURVED M5 EXTERIOR HOOD (smooth beveled twin power-dome!) ===
    const hoodMat = new THREE.MeshPhysicalMaterial({
      color: car.hoodColor,
      roughness: 0.32,
      metalness: 0.65,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    const hoodShape = roundedRectShape(1.66, 1.48, 0.18);
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.03,
      bevelSegments: 6,
      curveSegments: 24,
    });
    hoodGeo.rotateX(Math.PI / 2);
    this.hoodMesh = new THREE.Mesh(hoodGeo, hoodMat);
    this.hoodMesh.position.set(0, 0.865, -1.48);
    this.hoodMesh.rotation.x = 0.048;
    this.cabinGroup.add(this.hoodMesh);

    // === ENCLOSED HIGH-POLY CABIN SHELL ===
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 1.9), alcantaraMat);
    floorPan.position.set(0, 0.28, -0.05);
    const kickWall = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.62, 0.1), alcantaraMat);
    kickWall.position.set(0, 0.56, -0.84);
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.35, 0.1), alcantaraMat);
    rearWall.position.set(0, 0.88, 0.90);
    const roof = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(1.82, 1.35, 0.14), {
        depth: 0.06,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.04,
        bevelSegments: 5,
      }).rotateX(Math.PI / 2),
      alcantaraMat,
    );
    roof.position.set(0, 1.46, 0.02);
    this.cabinGroup.add(floorPan, kickWall, rearWall, roof);

    // Sculpted swept A-pillars (TubeGeometry smooth bezier curves!)
    const makePillar = (side: -1 | 1) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.82, 0.92, -0.62),
        new THREE.Vector3(side * 0.77, 1.15, -0.44),
        new THREE.Vector3(side * 0.71, 1.39, -0.22),
        new THREE.Vector3(side * 0.67, 1.45, -0.06),
      ]);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.052, 16, false), alcantaraMat);
      this.cabinGroup.add(mesh);

      // Iconic triangular brushed aluminum Bowers & Wilkins tweeter sail panel!
      const twShape = new THREE.Shape();
      twShape.moveTo(0, 0);
      twShape.lineTo(0.14, 0.02);
      twShape.lineTo(0.03, 0.19);
      twShape.closePath();
      const twGeo = new THREE.ExtrudeGeometry(twShape, {
        depth: 0.016,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 4,
      });
      const tw = new THREE.Mesh(twGeo, bwSpeakerMat);
      tw.position.set(side * 0.785, 0.91, -0.48);
      tw.rotation.y = side > 0 ? Math.PI * 0.56 : -Math.PI * 0.56;
      tw.rotation.x = side > 0 ? 0.08 : 0.08;
      this.cabinGroup.add(tw);
    };
    makePillar(-1);
    makePillar(1);

    // === LEFT & RIGHT SCULPTED DOOR CARDS WITH CHAMPAGNE TRIM & SWITCHES ===
    const buildDoor = (side: -1 | 1) => {
      const dg = new THREE.Group();
      const doorMain = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(1.36, 0.64, 0.07), {
          depth: 0.07,
          bevelEnabled: true,
          bevelThickness: 0.03,
          bevelSize: 0.03,
          bevelSegments: 6,
        }),
        merinoMat,
      );
      doorMain.rotation.y = Math.PI / 2;
      doorMain.position.set(side * 0.85, 0.64, -0.10);
      dg.add(doorMain);

      // Sweeping champagne-gold upper door trim band extending seamlessly up to dash!
      const trimShape = roundedRectShape(1.30, 0.088, 0.030);
      const doorTrim = new THREE.Mesh(
        new THREE.ExtrudeGeometry(trimShape, {
          depth: 0.022,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.01,
          bevelSegments: 5,
        }),
        champagneMat,
      );
      doorTrim.rotation.y = Math.PI / 2;
      doorTrim.rotation.z = side > 0 ? 0.04 : -0.04;
      doorTrim.position.set(side * 0.802, 0.835, -0.22);
      dg.add(doorTrim);

      // Sculpted curved leather door armrest / grab handle
      const pullCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.77, 0.70, -0.42),
        new THREE.Vector3(side * 0.73, 0.68, -0.22),
        new THREE.Vector3(side * 0.73, 0.65, 0.14),
        new THREE.Vector3(side * 0.77, 0.68, 0.34),
      ]);
      dg.add(new THREE.Mesh(new THREE.TubeGeometry(pullCurve, 24, 0.036, 16, false), merinoMat));

      // Lower B&W speaker oval grille
      const spk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.018, 28).rotateZ(Math.PI / 2),
        bwSpeakerMat,
      );
      spk.position.set(side * 0.79, 0.50, -0.34);
      dg.add(spk);

      // Brushed door handle lever
      const hdl = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.11), satinAluMat);
      hdl.position.set(side * 0.79, 0.81, -0.26);
      dg.add(hdl);

      this.cabinGroup.add(dg);
    };
    buildDoor(-1);
    buildDoor(1);

    // Lowerable left side window glass
    this.doorWindowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.48),
      new THREE.MeshPhysicalMaterial({
        color: 0xaec8e8,
        transparent: true,
        opacity: 0.08,
        roughness: 0.06,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.doorWindowMesh.position.set(-0.81, 1.18, -0.10);
    this.doorWindowMesh.rotation.y = Math.PI / 2;
    this.cabinGroup.add(this.doorWindowMesh);

    // === WINDSHIELD FROST & ANIMATED WIPERS ===
    this.frostMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.66, 0.64),
      new THREE.MeshBasicMaterial({
        map: createWindshieldFrostTexture(),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
    );
    this.frostMesh.position.set(0, 1.15, -0.58);
    this.frostMesh.rotation.x = -0.35;
    this.cabinGroup.add(this.frostMesh);

    const wiperMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.5 });
    const makeWiper = (pivotX: number) => {
      const p = new THREE.Group();
      p.position.set(pivotX, 0.90, -0.78);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.016, 0.02), wiperMat);
      blade.position.set(0.26, 0.015, 0.02);
      p.add(blade);
      return p;
    };
    this.wiperLeftPivot = makeWiper(-0.56);
    this.wiperRightPivot = makeWiper(0.06);
    this.cabinGroup.add(this.wiperLeftPivot, this.wiperRightPivot);

    // === REAL-TIME MIRRORS (Frameless center trapezoid + Dual M Wing Mirrors!) ===
    const mirrorMat = new THREE.MeshBasicMaterial({ map: this.mirrorTarget.texture });
    mirrorMat.map!.repeat.x = -1;
    mirrorMat.map!.offset.x = 1;

    // Sleek frameless rounded trapezoid interior mirror (centered high like photo!)
    const rvmShape = roundedRectShape(0.27, 0.078, 0.022);
    const rvmHousing = new THREE.Mesh(
      new THREE.ExtrudeGeometry(rvmShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.006,
        bevelSegments: 5,
        curveSegments: 16,
      }),
      pianoBlackMat,
    );
    rvmHousing.position.set(0.0, 1.335, -0.36);
    const rvmGlass = new THREE.Mesh(
      roundedPlaneGeo(0.256, 0.066, 0.018, 16),
      mirrorMat,
    );
    rvmGlass.position.set(0, 0, 0.032);
    rvmHousing.add(rvmGlass);
    const rvmStem = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.013, 0.14, 16), pianoBlackMat);
    rvmStem.position.set(0.0, 1.41, -0.38);
    this.cabinGroup.add(rvmHousing, rvmStem);

    // Dual sculpted aerodynamic M wing mirrors (Left & Right!)
    const makeWingMirror = (side: -1 | 1) => {
      const wg = new THREE.Group();
      const wmShape = roundedRectShape(0.185, 0.105, 0.034);
      const housing = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wmShape, {
          depth: 0.038,
          bevelEnabled: true,
          bevelThickness: 0.014,
          bevelSize: 0.010,
          bevelSegments: 6,
        }),
        pianoBlackMat,
      );
      const glass = new THREE.Mesh(
        roundedPlaneGeo(0.165, 0.086, 0.024, 16),
        mirrorMat,
      );
      glass.position.set(0, 0, 0.054);
      housing.add(glass);
      wg.add(housing);
      wg.position.set(side * 0.94, 1.00, -0.45);
      wg.rotation.y = side < 0 ? 0.30 : -0.30;
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.038, 0.04), pianoBlackMat);
      stalk.position.set(side * 0.84, 0.98, -0.46);
      this.cabinGroup.add(wg, stalk);
    };
    makeWingMirror(-1);
    makeWingMirror(1);

    // Minimalist subtle pine air freshener hidden cleanly off-center on mirror right corner (tiny string)
    this.airFreshenerPivot.position.set(0.11, 1.29, -0.36);
    const fCord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0014, 0.0014, 0.06, 6),
      new THREE.MeshBasicMaterial({ color: 0x090a0c }),
    );
    fCord.position.y = -0.03;
    this.airFreshenerPivot.add(fCord);
    this.cabinGroup.add(this.airFreshenerPivot);

    // === HIGH-POLY SCULPTED BMW M5 F90 DASHBOARD ===
    // 1. Lower sculpted Merino leather dash body (smooth rounded extrude)
    const dashBodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(1.66, 0.25, 0.055), {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.03,
      bevelSegments: 8,
      curveSegments: 24,
    });
    const dashBody = new THREE.Mesh(dashBodyGeo, merinoMat);
    dashBody.position.set(0, 0.69, -0.86);
    this.cabinGroup.add(dashBody);

    // 2. Curved Merino leather upper cowl wrapping seamlessly across windshield base
    const cowlGeo = new THREE.ExtrudeGeometry(roundedRectShape(1.68, 0.095, 0.04), {
      depth: 0.50,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.035,
      bevelSegments: 8,
      curveSegments: 28,
    });
    const dashCowl = new THREE.Mesh(cowlGeo, merinoMat);
    dashCowl.position.set(0, 0.895, -0.88);
    dashCowl.rotation.x = 0.04;
    this.cabinGroup.add(dashCowl);

    // 3. Curved arched leather instrument binnacle hood above digital M5 cluster
    const hoodCurve = new THREE.Shape();
    hoodCurve.moveTo(-0.24, -0.06);
    hoodCurve.lineTo(-0.23, 0.07);
    hoodCurve.quadraticCurveTo(0, 0.145, 0.23, 0.07);
    hoodCurve.lineTo(0.24, -0.06);
    hoodCurve.lineTo(0.20, -0.06);
    hoodCurve.lineTo(0.195, 0.055);
    hoodCurve.quadraticCurveTo(0, 0.118, -0.195, 0.055);
    hoodCurve.lineTo(-0.20, -0.06);
    hoodCurve.closePath();
    const binnacleArch = new THREE.Mesh(
      new THREE.ExtrudeGeometry(hoodCurve, {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 6,
        curveSegments: 32,
      }),
      merinoMat,
    );
    binnacleArch.position.set(-0.34, 0.865, -0.54);
    this.cabinGroup.add(binnacleArch);

    // Recessed BMW M5 Digital Live Cockpit cluster plane (raised slightly for full visibility above wheel hub!)
    const clusterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.39, 0.16),
      new THREE.MeshBasicMaterial({ map: this.cluster.texture }),
    );
    clusterPlane.position.set(-0.34, 0.868, -0.352);
    clusterPlane.rotation.x = -0.06;
    this.cabinGroup.add(clusterPlane);

    // 4. SIGNATURE CHAMPAGNE-GOLD ALUMINUM-CARBON WEAVE TRIM (clean split outside binnacle!)
    const makeTrimWing = (w: number, cx: number) => {
      const s = roundedRectShape(w, 0.068, 0.018);
      const mesh = new THREE.Mesh(
        new THREE.ExtrudeGeometry(s, {
          depth: 0.026,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.009,
          bevelSegments: 6,
          curveSegments: 24,
        }),
        champagneMat,
      );
      mesh.position.set(cx, 0.822, -0.388);
      this.cabinGroup.add(mesh);
    };
    makeTrimWing(0.16, -0.74); // Left wing tucked fully clear of cluster binnacle
    makeTrimWing(0.94, 0.34);  // Wide sweeping passenger wing across dash

    // Subtle glowing warm-white ambient light strip tucked beneath the passenger champagne trim
    const ambStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.004, 0.008),
      new THREE.MeshBasicMaterial({ color: 0xffe4b8 }),
    );
    ambStrip.position.set(0.34, 0.778, -0.348);
    this.cabinGroup.add(ambStrip);

    // 5. FLOATING WIDESCREEN CURVED BMW iDRIVE TABLET DISPLAY (sleek lower mount so road opens wide!)
    const idBezel = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.40, 0.126, 0.014), {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 5,
        curveSegments: 20,
      }),
      pianoBlackMat,
    );
    idBezel.position.set(0.06, 0.952, -0.45);
    idBezel.rotation.x = -0.06;
    const idScreen = new THREE.Mesh(
      roundedPlaneGeo(0.380, 0.110, 0.010, 18),
      new THREE.MeshBasicMaterial({ map: this.idrive.texture }),
    );
    idScreen.position.set(0, 0, 0.024);
    idBezel.add(idScreen);
    // Satin silver bottom lip strip under iDrive tablet
    const idLip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.006, 0.014), satinAluMat);
    idLip.position.set(0, -0.064, 0.016);
    idBezel.add(idLip);
    // Sleek pedestal connecting floating screen into dashboard cowl
    const idStand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.055), pianoBlackMat);
    idStand.position.set(0.06, 0.895, -0.47);
    this.cabinGroup.add(idBezel, idStand);

    // 6. SCULPTED PIANO-BLACK CENTER VENT + MEDIA + DUAL-ZONE CLIMATE FASCIA
    const ventFrame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.44, 0.076, 0.018), {
        depth: 0.026,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 5,
      }),
      pianoBlackMat,
    );
    ventFrame.position.set(0.05, 0.775, -0.372);
    // Chrome air vent divider blades + glowing red hazard triangle center!
    for (const vx of [-0.12, 0.12]) {
      for (const vy of [-0.01, 0.012]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.014), satinAluMat);
        blade.position.set(vx, vy, 0.036);
        ventFrame.add(blade);
      }
    }
    const hazard = new THREE.Mesh(
      new THREE.ConeGeometry(0.014, 0.022, 3),
      redMMat,
    );
    hazard.position.set(0, 0.0, 0.038);
    ventFrame.add(hazard);
    this.cabinGroup.add(ventFrame);

    // Left & right side hexagonal air vents
    for (const svx of [-0.66, 0.64]) {
      const sv = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(0.13, 0.058, 0.014), {
          depth: 0.024,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
          bevelSegments: 4,
        }),
        pianoBlackMat,
      );
      sv.position.set(svx, 0.775, -0.376);
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.004, 0.012), satinAluMat);
      sb.position.set(0, 0, 0.031);
      sv.add(sb);
      this.cabinGroup.add(sv);
    }

    // Piano-black climate & media control deck (`19.5°` / `21.5°`) with normalized UVs!
    const climateDeck = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.36, 0.165, 0.02), {
        depth: 0.03,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 5,
      }),
      pianoBlackMat,
    );
    climateDeck.position.set(0.05, 0.655, -0.358);
    climateDeck.rotation.x = -0.20;
    const climateFace = new THREE.Mesh(
      roundedPlaneGeo(0.34, 0.15, 0.014, 16),
      new THREE.MeshBasicMaterial({ map: createClimatePanelTexture() }),
    );
    climateFace.position.set(0, 0, 0.042);
    climateDeck.add(climateFace);
    // Physical 3D chrome-knurled climate rotary knobs projecting from panel!
    for (const kx of [-0.13, 0.13]) {
      const kRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.018, 0.018, 32).rotateX(Math.PI / 2),
        chromeMat,
      );
      kRing.position.set(kx, -0.032, 0.046);
      climateDeck.add(kRing);
    }
    this.cabinGroup.add(climateDeck);

    // Glovebox metallic latch handle on passenger side
    const gloveLatch = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.020, 0.016), satinAluMat);
    gloveLatch.position.set(0.46, 0.625, -0.382);
    this.cabinGroup.add(gloveLatch);

    // === SCULPTED CENTER CONSOLE, CHAMPAGNE DECK, M5 SHIFTER & iDRIVE CONTROLLER ===
    const consoleBase = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.34, 0.72, 0.055), {
        depth: 0.19,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.022,
        bevelSegments: 6,
      }).rotateX(Math.PI / 2),
      merinoMat,
    );
    consoleBase.position.set(0.05, 0.56, -0.06);
    this.cabinGroup.add(consoleBase);

    // Champagne-gold aluminum-carbon center console upper surround panel
    const conTrim = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.28, 0.52, 0.038), {
        depth: 0.016,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 5,
      }).rotateX(Math.PI / 2),
      champagneMat,
    );
    conTrim.position.set(0.05, 0.588, -0.10);
    this.cabinGroup.add(conTrim);

    // Mirror piano-black switch bezel inset
    const conPiano = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.21, 0.34, 0.028), {
        depth: 0.012,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 4,
      }).rotateX(Math.PI / 2),
      pianoBlackMat,
    );
    conPiano.position.set(0.05, 0.598, -0.04);
    this.cabinGroup.add(conPiano);

    // Iconic M5 Electronic Gear Selector with red M accent stripe & leather boot!
    const bootPts = [
      new THREE.Vector2(0.052, 0.0),
      new THREE.Vector2(0.038, 0.03),
      new THREE.Vector2(0.022, 0.065),
      new THREE.Vector2(0.016, 0.085),
    ];
    const boot = new THREE.Mesh(new THREE.LatheGeometry(bootPts, 32), merinoMat);
    boot.position.set(0.02, 0.595, -0.07);
    this.cabinGroup.add(boot);

    this.gearShiftKnobGroup.position.set(0.02, 0.675, -0.07);
    const knobBody = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.048, 0.095, 0.020), {
        depth: 0.034,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.010,
        bevelSegments: 6,
        curveSegments: 20,
      }).rotateX(Math.PI / 2),
      pianoBlackMat,
    );
    knobBody.rotation.x = -0.32;
    const knobChrome = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.010, 0.058), satinAluMat);
    knobChrome.position.set(0, 0.016, 0.014);
    const knobRedStripe = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.068), redMMat);
    knobRedStripe.position.set(0.0, 0.022, -0.004);
    this.gearShiftKnobGroup.add(knobBody, knobChrome, knobRedStripe);
    this.cabinGroup.add(this.gearShiftKnobGroup);

    // Knurled circular iDrive rotary touch controller (LatheGeometry 48 segs!)
    const idrivePts = [
      new THREE.Vector2(0.040, 0.0),
      new THREE.Vector2(0.040, 0.010),
      new THREE.Vector2(0.036, 0.012),
      new THREE.Vector2(0.036, 0.028),
      new THREE.Vector2(0.032, 0.031),
      new THREE.Vector2(0.0, 0.032),
    ];
    const idriveDial = new THREE.Mesh(new THREE.LatheGeometry(idrivePts, 48), chromeMat);
    idriveDial.position.set(0.115, 0.598, 0.03);
    const idriveTop = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 48), pianoBlackMat);
    idriveTop.position.set(0.115, 0.630, 0.03);
    this.cabinGroup.add(idriveDial, idriveTop);

    // Split stitched black Merino leather center armrest
    for (const ax of [-0.02, 0.12]) {
      const arm = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(0.125, 0.42, 0.038), {
          depth: 0.075,
          bevelEnabled: true,
          bevelThickness: 0.028,
          bevelSize: 0.020,
          bevelSegments: 6,
          curveSegments: 20,
        }).rotateX(Math.PI / 2),
        merinoMat,
      );
      arm.position.set(ax, 0.615, 0.34);
      this.cabinGroup.add(arm);
    }

    // === BRUSHED ALUMINUM M PEDALS (footwell!) ===
    const footRest = new THREE.Mesh(
      new THREE.BoxGeometry(0.078, 0.25, 0.012),
      new THREE.MeshStandardMaterial({ map: createPedalTexture(false), roughness: 0.38, metalness: 0.78 }),
    );
    footRest.position.set(-0.56, 0.43, -0.74);
    footRest.rotation.x = -0.35;
    const brakePedal = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.068, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.72, metalness: 0.4 }),
    );
    brakePedal.position.set(-0.34, 0.45, -0.73);
    brakePedal.rotation.x = -0.28;
    const accelPedal = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.21, 0.012),
      new THREE.MeshStandardMaterial({ map: createPedalTexture(true), roughness: 0.38, metalness: 0.78 }),
    );
    accelPedal.position.set(-0.18, 0.41, -0.75);
    accelPedal.rotation.x = -0.32;
    this.cabinGroup.add(footRest, brakePedal, accelPedal);

    // === STITCHED MERINO LEATHER M SPORT SEAT TOPS (framing bottom edge!) ===
    for (const sx of [-0.36, 0.36]) {
      const cushion = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(0.46, 0.44, 0.08), {
          depth: 0.09,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.035,
          bevelSegments: 8,
          curveSegments: 24,
        }).rotateX(Math.PI / 2),
        merinoMat,
      );
      cushion.position.set(sx, 0.47, 0.36);
      this.cabinGroup.add(cushion);
    }

    // === HIGH-POLY BMW M5 F90 3-SPOKE STEERING WHEEL ===
    this.steeringPivot.position.set(-0.34, 0.768, -0.17);
    this.steeringPivot.rotation.x = -0.22;

    const colHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.056, 0.24, 32).rotateX(Math.PI / 2),
      alcantaraMat,
    );
    colHub.position.z = -0.12;
    this.steeringPivot.add(colHub);

    // Thick contoured ergonomic steering rim (28 tubular x 96 radial segments + thumb swells!)
    const rimGeo = new THREE.TorusGeometry(0.168, 0.0195, 28, 96);
    const rimPos = rimGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rimPos.count; i++) {
      const vx = rimPos.getX(i);
      const vy = rimPos.getY(i);
      const vz = rimPos.getZ(i);
      const ang = Math.atan2(vy, vx);
      // Ergonomic sculpted 10-and-2 swells (like real M5 wheel!)
      const swellL = Math.exp(-Math.pow((ang - 2.45) / 0.28, 2));
      const swellR = Math.exp(-Math.pow((ang - 0.69) / 0.28, 2));
      const mult = 1.0 + (swellL + swellR) * 0.038;
      rimPos.setXYZ(i, vx * mult, vy * mult, vz * (1 + (swellL + swellR) * 0.14));
    }
    rimGeo.computeVertexNormals();
    const rim = new THREE.Mesh(rimGeo, merinoMat);
    this.wheelMeshGroup.add(rim);

    // Sculpted circular central leather airbag boss with satin chrome bevel ring & BMW Roundel!
    const bossPts = [
      new THREE.Vector2(0.0, 0.036),
      new THREE.Vector2(0.048, 0.034),
      new THREE.Vector2(0.068, 0.022),
      new THREE.Vector2(0.072, 0.0),
      new THREE.Vector2(0.066, -0.028),
      new THREE.Vector2(0.0, -0.028),
    ];
    const bossGeo = new THREE.LatheGeometry(bossPts, 48).rotateX(Math.PI / 2);
    const airbagBoss = new THREE.Mesh(bossGeo, merinoMat);
    const bossRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.0032, 16, 48), chromeMat);
    bossRing.position.z = 0.026;
    const roundel = new THREE.Mesh(
      new THREE.CircleGeometry(0.025, 36),
      new THREE.MeshBasicMaterial({ map: createRoundelTexture(), transparent: true }),
    );
    roundel.position.z = 0.0375;
    this.wheelMeshGroup.add(airbagBoss, bossRing, roundel);

    // Brushed Satin-Aluminum Split Lower Y-Spoke with hollow cutout (signature M5 F90!)
    const yShape = new THREE.Shape();
    yShape.moveTo(-0.030, -0.056);
    yShape.lineTo(0.030, -0.056);
    yShape.lineTo(0.024, -0.158);
    yShape.lineTo(-0.024, -0.158);
    yShape.closePath();
    const yHole = new THREE.Path();
    yHole.moveTo(-0.009, -0.078);
    yHole.lineTo(0.009, -0.078);
    yHole.lineTo(0.007, -0.140);
    yHole.lineTo(-0.007, -0.140);
    yHole.closePath();
    yShape.holes.push(yHole);
    const ySpoke = new THREE.Mesh(
      new THREE.ExtrudeGeometry(yShape, {
        depth: 0.020,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 5,
      }),
      satinAluMat,
    );
    ySpoke.position.z = -0.010;
    this.wheelMeshGroup.add(ySpoke);

    // Twin Satin-Aluminum Horizontal Spokes + Backlit Button Clusters + RED M1 & M2 Buttons!
    const buildWheelSpoke = (side: -1 | 1) => {
      const spShape = roundedRectShape(0.098, 0.052, 0.014);
      const sp = new THREE.Mesh(
        new THREE.ExtrudeGeometry(spShape, {
          depth: 0.018,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.005,
          bevelSegments: 5,
        }),
        satinAluMat,
      );
      sp.position.set(side * 0.112, 0.004, -0.008);
      sp.rotation.z = side * -0.08;
      this.wheelMeshGroup.add(sp);

      // Backlit button panel decal
      const btn = new THREE.Mesh(
        new THREE.PlaneGeometry(0.068, 0.044),
        new THREE.MeshBasicMaterial({ map: createWheelButtonTexture(side < 0 ? 'left' : 'right') }),
      );
      btn.position.set(side * 0.114, 0.004, 0.0175);
      btn.rotation.z = side * -0.08;
      this.wheelMeshGroup.add(btn);

      // Signature RED M1 (left) & M2 (right) shortcut paddle buttons!
      const mBtn = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(0.024, 0.019, 0.006), {
          depth: 0.010,
          bevelEnabled: true,
          bevelThickness: 0.004,
          bevelSize: 0.003,
          bevelSegments: 4,
        }),
        redMMat,
      );
      mBtn.position.set(side * 0.074, 0.044, -0.006);
      mBtn.rotation.z = side * 0.42;
      this.wheelMeshGroup.add(mBtn);

      // Brushed-aluminum & red-trimmed steering column shift paddles behind spokes!
      const paddle = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedRectShape(0.024, 0.078, 0.006), {
          depth: 0.006,
          bevelEnabled: true,
          bevelThickness: 0.002,
          bevelSize: 0.002,
          bevelSegments: 3,
        }),
        satinAluMat,
      );
      paddle.position.set(side * 0.115, 0.036, -0.032);
      paddle.rotation.z = side * -0.18;
      this.wheelMeshGroup.add(paddle);
    };
    buildWheelSpoke(-1);
    buildWheelSpoke(1);

    // Steering wheel turn & wiper stalks
    for (const sSide of [-1, 1]) {
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.009, 0.012, 0.11, 14).rotateZ(Math.PI / 2),
        alcantaraMat,
      );
      stalk.position.set(sSide * 0.095, 0.005, -0.055);
      this.steeringPivot.add(stalk);
    }

    this.steeringPivot.add(this.wheelMeshGroup);
    this.cabinGroup.add(this.steeringPivot);

    // === REFINED M5 CABIN LIGHTING (balanced cool-neutral sheen, zero glare blobs!) ===
    this.clusterBounceLight = new THREE.PointLight(0xaacdff, 0.24, 0.55, 2);
    this.clusterBounceLight.position.set(-0.34, 0.85, -0.26);
    this.idriveBounceLight = new THREE.PointLight(0xdce6f5, 0.18, 0.65, 2);
    this.idriveBounceLight.position.set(0.06, 0.96, -0.28);
    this.roofDomeLight = new THREE.PointLight(0xd8e4f5, 0.42, 2.5, 1.5);
    this.roofDomeLight.position.set(0.0, 1.28, -0.02);
    this.cabinAmbientLamp = new THREE.PointLight(0xc8dcf5, 0.36, 2.3, 1.5);
    this.cabinAmbientLamp.position.set(-0.46, 1.06, 0.08);
    this.cabinGroup.add(this.clusterBounceLight, this.idriveBounceLight, this.roofDomeLight, this.cabinAmbientLamp);

    this.root.add(this.cabinGroup);
    this.root.add(this.camera);
  }

  applyCar(car: CarSpec): void {
    this.car = car;
    (this.hoodMesh.material as THREE.MeshPhysicalMaterial).color.setHex(car.hoodColor);
    this.headlightL.color.setHex(car.headlightColor);
    this.headlightR.color.setHex(car.headlightColor);
    this.roadFillLight.color.setHex(car.headlightColor);
    (this.beamConeL.material as THREE.MeshBasicMaterial).color.setHex(car.headlightColor);
    (this.beamConeR.material as THREE.MeshBasicMaterial).color.setHex(car.headlightColor);
  }

  setLookOffset(yaw: number, pitch: number): void {
    this.targetLookYaw = Math.max(-1.05, Math.min(1.05, yaw));
    this.targetLookPitch = Math.max(-0.38, Math.min(0.45, pitch));
  }

  resetLook(): void {
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
  }

  update(
    st: PhysicsState,
    highBeam: boolean,
    handbrake: boolean,
    seat: SeatSettings,
    recordCam: RecordCamera,
    lampColor: THREE.Color,
    lampStrength: number,
    trackTitle: string,
    radioElapsed: number,
    radioPlaying: boolean,
    inMenu: boolean,
    dt: number,
  ): void {
    this.shakeTime += dt;

    this.root.position.set(st.x, st.y + st.suspBounce, st.z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = -st.yaw;
    this.root.rotation.x = st.pitch;
    this.root.rotation.z = -st.roll;

    const beamPow = highBeam ? 380 : 265;
    this.headlightL.intensity = beamPow * this.car.headlightIntensity;
    this.headlightR.intensity = beamPow * this.car.headlightIntensity;
    this.headlightL.distance = highBeam ? 250 : 195;
    this.headlightR.distance = highBeam ? 250 : 195;
    (this.beamConeL.material as THREE.MeshBasicMaterial).opacity = highBeam ? 0.042 : 0.024;
    (this.beamConeR.material as THREE.MeshBasicMaterial).opacity = highBeam ? 0.042 : 0.024;

    this.cabinAmbientLamp.color.copy(lampColor);
    this.cabinAmbientLamp.intensity = 0.16 + lampStrength * 0.72;
    this.rimLampColor.value.copy(lampColor);
    this.rimLampStrength.value = lampStrength;
    this.clusterBounceLight.intensity = st.ignitionState !== 'off' ? 0.36 : 0.04;
    this.idriveBounceLight.intensity = 0.34 + (radioPlaying ? 0.12 : 0);

    // Steering wheel smooth rotation
    this.wheelMeshGroup.rotation.z = -st.steerAngle * 1.95;

    // Subtle M5 shifter tilt on gear shift
    const shiftPull = st.shiftAnimTimer > 0 ? Math.sin((st.shiftAnimTimer / 0.28) * Math.PI) : 0;
    this.gearShiftKnobGroup.rotation.x = -shiftPull * 0.16;

    // Tiny mirror pendulum cord reaction
    const targetAng = st.gLat * 0.5;
    this.freshenerVel += (18 * (targetAng - this.freshenerAng) - 3.4 * this.freshenerVel) * dt;
    this.freshenerAng += this.freshenerVel * dt;
    this.airFreshenerPivot.rotation.z = Math.max(-0.55, Math.min(0.55, this.freshenerAng));
    this.freshenerPitchVel += (18 * (-st.gLong * 0.28 - this.freshenerPitch) - 3.4 * this.freshenerPitchVel) * dt;
    this.freshenerPitch += this.freshenerPitchVel * dt;
    this.airFreshenerPivot.rotation.x = Math.max(-0.32, Math.min(0.32, this.freshenerPitch));

    // Wipers & side window
    const wArc = Math.sin(st.wiperPhase * Math.PI) * 1.48;
    this.wiperLeftPivot.rotation.z = -wArc;
    this.wiperRightPivot.rotation.z = -wArc;
    this.doorWindowMesh.position.y = 1.18 - st.windowOpen * 0.44;
    (this.frostMesh.material as THREE.MeshBasicMaterial).opacity = st.windshieldFog * 0.28;

    // Live M5 Digital Cockpit & Floating iDrive Widescreen Display updates
    this.cluster.draw(
      this.car,
      st.speedKmh,
      st.rpm,
      st.gear,
      st.ignitionState,
      handbrake,
      highBeam,
      st.absActive,
    );
    this.idrive.draw(
      trackTitle,
      radioElapsed,
      radioPlaying,
      st.speedKmh,
      st.slipAngleDeg,
      this.car.name,
    );

    // Wide cinematic camera framing matching the M5 F90 reference photo!
    this.lookYaw += (this.targetLookYaw - this.lookYaw) * Math.min(1, dt * 8);
    this.lookPitch += (this.targetLookPitch - this.lookPitch) * Math.min(1, dt * 8);

    const focalMm = Math.max(14, Math.min(34, seat.focalLengthMm));
    const baseFov = (2 * Math.atan(12.2 / focalMm) * 180) / Math.PI;
    const speedFovAdd = Math.min(1, st.speedKmh / 180) * 8 * seat.speedFov;
    const nextFov = baseFov + speedFovAdd;
    if (Math.abs(this.camera.fov - nextFov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const speedRatio = Math.min(1, st.speedKmh / 140);
    const engineAmp = (st.ignitionState === 'running' ? 0.0008 : 0) * seat.engineShake;
    const roadAmp = speedRatio * 0.0035 * seat.bumpShake;
    const driftAmp = (Math.abs(st.slipAngleDeg) / 40) * 0.004 * seat.driftShake;
    const impactAmp = st.landingImpact * 0.028 + st.crashImpact * 0.05;
    const sx = Math.sin(this.shakeTime * 31) * (roadAmp + driftAmp + impactAmp);
    const sy = Math.cos(this.shakeTime * 43) * (roadAmp + engineAmp + impactAmp * 0.9);

    if (recordCam === 'phone' && !inMenu) {
      this.camera.position.set(0.32 + sx, 1.07 + sy, 0.42);
      this.camera.rotation.set(-0.08 + this.lookPitch, 0.18 + this.lookYaw, -0.04 + st.gLat * 0.05);
    } else {
      const leanX = -st.gLat * 0.018 * seat.speedLean;
      const leanZ = st.gLong * 0.016 * seat.speedLean;
      // Elevated realistic driver sightline: clear sweeping road view OVER the hood while keeping full M5 cockpit framed!
      this.camera.position.set(
        -0.24 + seat.offsetXCm / 100 + leanX + sx,
        1.19 + seat.offsetYCm / 100 + sy,
        0.24 + seat.offsetZCm / 100 + leanZ,
      );
      const basePitchRad = ((seat.pitchDeg - 4) * Math.PI) / 180;
      const driftLook =
        -Math.max(-0.18, Math.min(0.18, ((st.slipAngleDeg * Math.PI) / 180) * 0.30)) * seat.speedLean;
      this.camera.rotation.set(
        basePitchRad - 0.175 + this.lookPitch,
        -0.06 + this.lookYaw + driftLook,
        -st.gLat * 0.020 * seat.speedLean,
      );
    }

    this.mirrorCamera.position.set(st.x, st.y + 1.08 + st.suspBounce, st.z);
    this.mirrorCamera.rotation.set(-0.04 - st.pitch, -st.yaw + Math.PI, st.roll);
  }

  renderMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    this.cabinGroup.visible = false;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.mirrorTarget);
    renderer.clear();
    renderer.render(scene, this.mirrorCamera);
    renderer.setRenderTarget(prevTarget);
    this.cabinGroup.visible = true;
  }

  dispose(): void {
    this.mirrorTarget.dispose();
  }
}
