import * as THREE from 'three';
import { TrackGenerator, RoadsideProp } from '../sim/track';
import {
  createBokehFlakeTexture,
  createChevronTexture,
  createReflectorTexture,
  createSnowGroundTextures,
  createSnowRoadTextures,
  createSoftGlowTexture,
} from './textures';
import {
  createSnowUniforms,
  enhancePineMaterial,
  enhanceSnowMaterial,
  SnowShaderUniforms,
} from './shaders';

interface TrackChunk {
  index: number;
  sStart: number;
  sEnd: number;
  group: THREE.Group;
  lamps: Array<{ pos: THREE.Vector3; warm: boolean; color: number }>;
}

const CHUNK_LEN = 120; // meters per streamed chunk
const CHUNKS_AHEAD = 6;
const CHUNKS_BEHIND = 2;

export class WinterWorld {
  readonly scene: THREE.Scene;
  readonly fog: THREE.FogExp2;
  private track: TrackGenerator;
  private chunks = new Map<number, TrackChunk>();

  // Shared materials & textures
  private roadMat: THREE.MeshStandardMaterial;
  private bankMat: THREE.MeshStandardMaterial;
  private spruceMat: THREE.MeshStandardMaterial;
  private spruceDepthMat: THREE.MeshDepthMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private reflectorMat: THREE.MeshStandardMaterial;
  private chevronLeftMat: THREE.MeshStandardMaterial;
  private chevronRightMat: THREE.MeshStandardMaterial;
  private glowTex: THREE.CanvasTexture;
  private bokehTex: THREE.CanvasTexture;
  private lampConeWarmMat: THREE.MeshBasicMaterial;
  private lampConeCoolMat: THREE.MeshBasicMaterial;

  // Shared geometries
  private poleGeo: THREE.CylinderGeometry;
  private armGeo: THREE.BoxGeometry;
  private bulbGeo: THREE.SphereGeometry;
  private reflectorGeo: THREE.BoxGeometry;
  private boardGeo: THREE.PlaneGeometry;
  private coneGeo: THREE.ConeGeometry;
  private sprucePlaneGeo: THREE.PlaneGeometry;
  private finishGroup: THREE.Group | null = null;

  // Pooled dynamic streetlamp point lights (smoothly snapped to nearest lamps!)
  private lampLights: THREE.PointLight[] = [];
  private activeLampData: Array<{ pos: THREE.Vector3; warm: boolean; color: number }> = [];

  // Headlights attached externally via rig, exposed here for world illumination tuning
  readonly taillightGlow: THREE.PointLight;
  readonly moonHemi: THREE.HemisphereLight;
  readonly skyDome: THREE.Mesh;

  // Snowfall systems
  private snowPoints: THREE.Points;
  private snowPos: Float32Array;
  private snowVel: Float32Array;
  private bokehPoints: THREE.Points;
  private bokehPos: Float32Array;
  private sprayPoints: THREE.Points;
  private sprayPos: Float32Array;
  private sprayLife: Float32Array;
  private sprayCursor = 0;

  // Ambient cabin color sampling output (for lighting the driver's hands/dash as you pass under lamps!)
  nearbyLampColor = new THREE.Color(0x0c1424);
  nearbyLampStrength = 0;

  // Real-time planar reflection target for glossy icy tire ruts
  readonly reflTarget: THREE.WebGLRenderTarget;
  readonly reflCamera: THREE.PerspectiveCamera;
  readonly snowUniforms: SnowShaderUniforms;
  private roadMeshes: THREE.Mesh[] = [];
  private reflMatrix = new THREE.Matrix4();

  constructor(track: TrackGenerator) {
    this.track = track;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050a);
    this.fog = new THREE.FogExp2(0x0a1019, track.spec.fogDensity);
    this.scene.fog = this.fog;

    // Sky dome with subtle Arctic winter night horizon glow
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x010308) },
        horizonColor: { value: new THREE.Color(0x0f1927) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.45));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Subtle cold moonlit ambient bounce so snowy pines read dramatically against black sky
    this.moonHemi = new THREE.HemisphereLight(0x3a5278, 0x161c26, 0.58);
    this.scene.add(this.moonHemi);

    // Subtle warm taillight reflection behind car (far enough back not to bleed red into dash!)
    this.taillightGlow = new THREE.PointLight(0xff6b22, 34, 28, 1.8);
    this.scene.add(this.taillightGlow);

    // Planar reflection render target (512x288 mirrors overhead lamps, pines & sky across icy road!)
    this.reflTarget = new THREE.WebGLRenderTarget(512, 288, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.reflCamera = new THREE.PerspectiveCamera(64, 16 / 9, 0.2, 420);
    this.snowUniforms = createSnowUniforms(this.reflTarget.texture);

    // Procedural PBR textures (normalMap, roughnessMap, aoMap)
    const roadTex = createSnowRoadTextures();
    this.roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.map,
      normalMap: roadTex.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: roadTex.roughnessMap,
      aoMap: roadTex.aoMap,
      aoMapIntensity: 0.92,
      roughness: 0.90,
      metalness: 0.14,
      color: 0xaab8ca, // crisp darker wet-packed winter road against bright white snowbanks!
    });
    enhanceSnowMaterial(this.roadMat, this.snowUniforms, true);

    const groundTex = createSnowGroundTextures();
    this.bankMat = new THREE.MeshStandardMaterial({
      map: groundTex.map,
      normalMap: groundTex.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: groundTex.roughnessMap,
      roughness: 0.96,
      metalness: 0.02,
      color: 0xe6effa, // bright untouched powdery snow flanking the darker road ribbon!
    });
    enhanceSnowMaterial(this.bankMat, this.snowUniforms, false);

    // Real photorealistic snow-laden spruce tree cutout texture (alpha-matted PNG!)
    const texLoader = new THREE.TextureLoader();
    const spruceTex = texLoader.load(`${import.meta.env.BASE_URL}textures/spruce_tree.png`);
    spruceTex.colorSpace = THREE.SRGBColorSpace;
    spruceTex.anisotropy = 8;

    this.spruceMat = new THREE.MeshStandardMaterial({
      map: spruceTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0.0,
      color: 0x7a8ea4, // rich nocturnal winter tone so headlights never clip nearby boughs pure white!
    });
    enhancePineMaterial(this.spruceMat, this.snowUniforms.uHeadlightColor, this.snowUniforms.uCarPos);
    // Feathered silhouette shadows cast onto snowbanks!
    this.spruceDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: spruceTex,
      alphaTest: 0.38,
    });
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.7, metalness: 0.55 });
    this.reflectorMat = new THREE.MeshStandardMaterial({
      map: createReflectorTexture(),
      emissive: 0xff4526,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    this.chevronLeftMat = new THREE.MeshStandardMaterial({
      map: createChevronTexture(-1),
      emissive: 0x45120c,
      emissiveIntensity: 0.9,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    this.chevronRightMat = new THREE.MeshStandardMaterial({
      map: createChevronTexture(1),
      emissive: 0x45120c,
      emissiveIntensity: 0.9,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });

    this.glowTex = createSoftGlowTexture();
    this.bokehTex = createBokehFlakeTexture();

    this.lampConeWarmMat = new THREE.MeshBasicMaterial({
      color: 0xffa652,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.lampConeCoolMat = new THREE.MeshBasicMaterial({
      color: 0xc2dfff,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // Shared geometries
    this.poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 8.2, 6);
    this.armGeo = new THREE.BoxGeometry(3.2, 0.12, 0.12);
    this.bulbGeo = new THREE.SphereGeometry(0.24, 8, 8);
    this.reflectorGeo = new THREE.BoxGeometry(0.16, 1.25, 0.09);
    this.boardGeo = new THREE.PlaneGeometry(1.4, 0.72);
    this.coneGeo = new THREE.ConeGeometry(8.2, 8.4, 12, 1, true);

    // Aspect matches cropped spruce_tree.png (543 x 640 => ~0.85 width/height); sleek enough not to overhang road
    this.sprucePlaneGeo = new THREE.PlaneGeometry(7.8, 10.6);
    this.sprucePlaneGeo.translate(0, 5.0, 0);

    // Pooled dynamic streetlamp point lights (5 lights cover 350m ahead/behind beautifully)
    for (let i = 0; i < 5; i++) {
      const pl = new THREE.PointLight(0xffad62, 0, 58, 1.55);
      this.scene.add(pl);
      this.lampLights.push(pl);
    }

    // 1. Main 3D falling snow field (streaks across headlights)
    const snowCount = 1600;
    this.snowPos = new Float32Array(snowCount * 3);
    this.snowVel = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 34;
      this.snowPos[i * 3 + 1] = Math.random() * 14 - 1.5;
      this.snowPos[i * 3 + 2] = -Math.random() * 38 + 4;
      this.snowVel[i * 3] = (Math.random() - 0.5) * 1.4;
      this.snowVel[i * 3 + 1] = -(2.4 + Math.random() * 2.2);
      this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      map: this.bokehTex,
      color: 0xeaf2ff,
      size: 0.14,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.scene.add(this.snowPoints);

    // 2. Signature warm close-glass bokeh snowflakes (softer & subtler!)
    const bokehCount = 65;
    this.bokehPos = new Float32Array(bokehCount * 3);
    for (let i = 0; i < bokehCount; i++) {
      this.bokehPos[i * 3] = (Math.random() - 0.5) * 11;
      this.bokehPos[i * 3 + 1] = Math.random() * 5.2 + 0.3;
      this.bokehPos[i * 3 + 2] = -(2.2 + Math.random() * 8.5);
    }
    const bokehGeo = new THREE.BufferGeometry();
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(this.bokehPos, 3));
    const bokehMat = new THREE.PointsMaterial({
      map: this.bokehTex,
      color: 0xffd2a0,
      size: 0.25,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.bokehPoints = new THREE.Points(bokehGeo, bokehMat);
    this.bokehPoints.frustumCulled = false;
    this.scene.add(this.bokehPoints);

    // 3. Rear wheel snow spray (visible in rearview & side mirrors!)
    const sprayCount = 180;
    this.sprayPos = new Float32Array(sprayCount * 3);
    this.sprayLife = new Float32Array(sprayCount);
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      map: this.glowTex,
      color: 0xdce6f4,
      size: 2.2,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(sprayGeo, sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.scene.add(this.sprayPoints);

    // Build initial chunks
    this.updateChunks(0);
    if (track.spec.id !== 'endless' && track.spec.id !== 'school') {
      this.buildFinishGantry(track.spec.lengthM);
    }
  }

  setTrack(track: TrackGenerator): void {
    // Clear existing chunks
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
    }
    this.chunks.clear();
    if (this.finishGroup) {
      this.scene.remove(this.finishGroup);
      this.finishGroup = null;
    }
    this.track = track;
    this.fog.density = track.spec.fogDensity;
    this.updateChunks(0);
    if (track.spec.id !== 'endless' && track.spec.id !== 'school') {
      this.buildFinishGantry(track.spec.lengthM);
    }
  }

  private buildFinishGantry(lengthM: number): void {
    const sample = this.track.sampleAt(lengthM);
    const g = new THREE.Group();
    g.position.set(sample.x, sample.y, sample.z);
    g.rotation.y = -sample.heading;

    const hw = sample.halfWidth + 1.4;
    const pillarGeo = new THREE.BoxGeometry(0.45, 6.2, 0.45);
    const pMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.6 });
    const leftP = new THREE.Mesh(pillarGeo, pMat);
    leftP.position.set(-hw, 3.1, 0);
    const rightP = new THREE.Mesh(pillarGeo, pMat);
    rightP.position.set(hw, 3.1, 0);
    const barGeo = new THREE.BoxGeometry(hw * 2 + 0.5, 1.0, 0.5);
    const bannerCanvas = document.createElement('canvas');
    bannerCanvas.width = 512;
    bannerCanvas.height = 96;
    const bc = bannerCanvas.getContext('2d')!;
    bc.fillStyle = '#0c0d11';
    bc.fillRect(0, 0, 512, 96);
    bc.fillStyle = '#ff6656';
    bc.fillRect(0, 0, 512, 10);
    bc.fillRect(0, 86, 512, 10);
    bc.fillStyle = '#eef1f4';
    bc.font = '700 44px -apple-system, Helvetica Neue, sans-serif';
    bc.textAlign = 'center';
    bc.textBaseline = 'middle';
    bc.fillText('FINISH  ·  RAVE34', 256, 48);
    const bannerTex = new THREE.CanvasTexture(bannerCanvas);
    bannerTex.colorSpace = THREE.SRGBColorSpace;
    const barMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(0, 6.1, 0);

    const glowL = new THREE.PointLight(0xff6656, 45, 32, 1.4);
    glowL.position.set(0, 5.4, 1.5);
    g.add(leftP, rightP, bar, glowL);
    this.finishGroup = g;
    this.scene.add(g);
  }

  private buildChunk(index: number): TrackChunk {
    const sStart = index * CHUNK_LEN;
    const sEnd = sStart + CHUNK_LEN;
    this.track.ensureLength(sEnd + 16);

    const group = new THREE.Group();
    const lamps: Array<{ pos: THREE.Vector3; warm: boolean; color: number }> = [];

    // Build road ribbon & wide snowy banks
    const segs = Math.ceil(CHUNK_LEN / this.track.ds);
    const roadVerts: number[] = [];
    const roadUvs: number[] = [];
    const roadIdx: number[] = [];

    const bankVerts: number[] = [];
    const bankUvs: number[] = [];
    const bankIdx: number[] = [];

    const bankCols = [-58, -18, -6.4, -1.6, 0, 1.6, 6.4, 18, 58]; // relative lateral to edge? Let's define absolute!
    for (let i = 0; i <= segs; i++) {
      const s = sStart + i * this.track.ds;
      const sample = this.track.sampleAt(Math.max(0, s));
      const rx = Math.cos(sample.heading);
      const rz = Math.sin(sample.heading);
      const hw = sample.halfWidth;
      const v = s / 16.0;

      // Road vertices (left edge, right edge)
      const bankTilt = Math.sin(sample.bank) * hw;
      roadVerts.push(sample.x - rx * hw, sample.y + bankTilt, sample.z - rz * hw);
      roadVerts.push(sample.x + rx * hw, sample.y - bankTilt, sample.z + rz * hw);
      roadUvs.push(0, v);
      roadUvs.push(1, v);

      if (i < segs) {
        const b = i * 2;
        roadIdx.push(b, b + 1, b + 2);
        roadIdx.push(b + 1, b + 3, b + 2);
      }

      // Flanking snowbanks extending far into the forest
      for (let c = 0; c < bankCols.length; c++) {
        const off = bankCols[c];
        const lat = off === 0 ? 0 : off > 0 ? hw - 0.15 + off : -hw + 0.15 + off;
        let elev = 0;
        if (Math.abs(off) >= 1.5 && Math.abs(off) <= 7.0) {
          elev = 0.54; // realistic snowy shoulder berm
        } else if (Math.abs(off) > 7.0) {
          elev = 0.95 + Math.sin(s * 0.04 + c * 1.1) * 0.55;
        } else {
          elev = -0.06; // sits cleanly beneath road ribbon
        }
        bankVerts.push(sample.x + rx * lat, sample.y + elev, sample.z + rz * lat);
        bankUvs.push(lat / 12.0, s / 16.0);
      }
      if (i < segs) {
        const row = bankCols.length;
        for (let c = 0; c < row - 1; c++) {
          const a = i * row + c;
          const b = a + 1;
          const d = (i + 1) * row + c;
          const e = d + 1;
          bankIdx.push(a, b, d);
          bankIdx.push(b, e, d);
        }
      }
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    rGeo.setAttribute('uv1', new THREE.Float32BufferAttribute(roadUvs, 2));
    rGeo.setIndex(roadIdx);
    rGeo.computeVertexNormals();
    const rMesh = new THREE.Mesh(rGeo, this.roadMat);
    rMesh.receiveShadow = true;
    rMesh.userData.isRoad = true;
    this.roadMeshes.push(rMesh);
    group.add(rMesh);

    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bankVerts, 3));
    bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bankUvs, 2));
    bGeo.setIndex(bankIdx);
    bGeo.computeVertexNormals();
    const bMesh = new THREE.Mesh(bGeo, this.bankMat);
    bMesh.receiveShadow = true;
    group.add(bMesh);

    // Populate props (skip negative chunks except background pines)
    if (sStart >= 0) {
      const props = this.track.generateProps(sStart, sEnd);
      this.addPropsToChunk(group, props, lamps);
    }

    this.scene.add(group);
    return { index, sStart, sEnd, group, lamps };
  }

  private addPropsToChunk(
    group: THREE.Group,
    props: RoadsideProp[],
    lamps: Array<{ pos: THREE.Vector3; warm: boolean; color: number }>,
  ): void {
    const trees = props.filter((p) => p.type === 'tree' || p.type === 'hazard_tree');
    if (trees.length > 0) {
      // 3 intersecting planes per tree (0° / 60° / 120°) = photoreal 3D volume from every angle!
      const totalPlanes = trees.length * 3;
      const spruceInst = new THREE.InstancedMesh(this.sprucePlaneGeo, this.spruceMat, totalPlanes);
      spruceInst.customDepthMaterial = this.spruceDepthMat;
      spruceInst.castShadow = true;
      spruceInst.receiveShadow = true;

      const dummy = new THREE.Object3D();
      let cursor = 0;
      const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
      trees.forEach((p) => {
        const sc = p.scale * 1.08;
        for (const aOff of angles) {
          dummy.position.set(p.x, p.y - 0.15, p.z);
          dummy.rotation.set(0, p.heading + aOff, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          spruceInst.setMatrixAt(cursor++, dummy.matrix);
        }
      });
      group.add(spruceInst);
    }

    const reflectors = props.filter((p) => p.type === 'reflector');
    if (reflectors.length > 0) {
      const refInst = new THREE.InstancedMesh(this.reflectorGeo, this.reflectorMat, reflectors.length);
      refInst.castShadow = true;
      const dummy = new THREE.Object3D();
      reflectors.forEach((p, idx) => {
        dummy.position.set(p.x, p.y + 0.65, p.z);
        dummy.rotation.set(0, -p.heading, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        refInst.setMatrixAt(idx, dummy.matrix);
      });
      group.add(refInst);
    }

    for (const p of props) {
      if (p.type === 'board') {
        const mesh = new THREE.Mesh(
          this.boardGeo,
          p.boardDir && p.boardDir > 0 ? this.chevronRightMat : this.chevronLeftMat,
        );
        mesh.position.set(p.x, p.y + 1.15, p.z);
        mesh.rotation.y = -p.heading;
        group.add(mesh);
      } else if (p.type === 'lamp') {
        const warm = Boolean(p.warmLamp);
        const color = warm ? 0xffa652 : 0xd2e7ff;
        const lampGroup = new THREE.Group();
        lampGroup.position.set(p.x, p.y, p.z);
        lampGroup.rotation.y = -p.heading;

        const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
        pole.position.y = 4.1;
        const armDir = -p.side; // reach over the road
        const arm = new THREE.Mesh(this.armGeo, this.poleMat);
        arm.position.set(armDir * 1.5, 8.15, 0);

        const bx = armDir * 3.0;
        const by = 8.0;
        const bulb = new THREE.Mesh(
          this.bulbGeo,
          new THREE.MeshBasicMaterial({ color: warm ? 0xffddb2 : 0xf2f8ff }),
        );
        bulb.position.set(bx, by, 0);

        // Volumetric halo sprite
        const haloMat = new THREE.SpriteMaterial({
          map: this.glowTex,
          color,
          transparent: true,
          opacity: warm ? 0.85 : 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.position.set(bx, by, 0);
        halo.scale.set(9.5, 9.5, 1);

        // Subtle atmospheric cone reaching toward snow road
        const cone = new THREE.Mesh(this.coneGeo, warm ? this.lampConeWarmMat : this.lampConeCoolMat);
        cone.position.set(bx, by - 4.2, 0);

        lampGroup.add(pole, arm, bulb, halo, cone);
        group.add(lampGroup);

        // World bulb position for pooled PointLight
        const rx = Math.cos(p.heading);
        const rz = Math.sin(p.heading);
        lamps.push({
          pos: new THREE.Vector3(p.x + rx * bx, p.y + by - 0.6, p.z + rz * bx),
          warm,
          color,
        });
      }
    }
  }

  updateChunks(carS: number): void {
    const curChunk = Math.floor(carS / CHUNK_LEN);
    const keepMin = curChunk - CHUNKS_BEHIND;
    const keepMax = curChunk + CHUNKS_AHEAD;

    // Remove stale chunks
    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < keepMin || idx > keepMax) {
        this.scene.remove(chunk.group);
        chunk.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData.isRoad) {
            const ri = this.roadMeshes.indexOf(obj);
            if (ri >= 0) this.roadMeshes.splice(ri, 1);
          }
        });
        this.chunks.delete(idx);
      }
    }

    // Create missing chunks
    for (let idx = keepMin; idx <= keepMax; idx++) {
      if (!this.chunks.has(idx)) {
        this.chunks.set(idx, this.buildChunk(idx));
      }
    }

    // Collect lamp world positions for nearest-lamp lighting pool
    this.activeLampData.length = 0;
    for (const chunk of this.chunks.values()) {
      for (const l of chunk.lamps) {
        this.activeLampData.push(l);
      }
    }
  }

  updateLightsAndWeather(
    carPos: THREE.Vector3,
    carYaw: number,
    carVx: number,
    carVz: number,
    slipAngleDeg: number,
    speedMs: number,
    onSnowbank: boolean,
    dt: number,
  ): void {
    this.skyDome.position.copy(carPos);

    // Taillight glow 5.4m behind car (lights snow behind in mirrors without red cabin bleed!)
    const backX = -Math.sin(carYaw) * 5.4;
    const backZ = Math.cos(carYaw) * 5.4;
    this.taillightGlow.position.set(carPos.x + backX, carPos.y + 0.9, carPos.z + backZ);

    // Snap pooled streetlamp lights to the 5 nearest lamps
    this.activeLampData.sort((a, b) => a.pos.distanceToSquared(carPos) - b.pos.distanceToSquared(carPos));
    let closestWarm = 0;
    let closestColor = 0x0b1322;
    for (let i = 0; i < this.lampLights.length; i++) {
      const pl = this.lampLights[i];
      const data = this.activeLampData[i];
      if (data) {
        const dist = data.pos.distanceTo(carPos);
        pl.position.copy(data.pos);
        pl.color.setHex(data.color);
        pl.intensity = dist < 140 ? (data.warm ? 128 : 112) : 0;
        if (i === 0) {
          closestWarm = Math.max(0, 1 - dist / 28);
          closestColor = data.color;
        }
      } else {
        pl.intensity = 0;
      }
    }
    this.nearbyLampColor.setHex(closestColor);
    this.nearbyLampStrength = closestWarm;

    // Slight atmospheric fog warmth shift when under a sodium lamp
    const targetFog = new THREE.Color(0x0a1019).lerp(
      this.nearbyLampColor.clone().multiplyScalar(0.24),
      this.nearbyLampStrength * 0.48,
    );
    this.fog.color.lerp(targetFog, Math.min(1, dt * 3.5));

    // Attach snowfall volume centered around car & oriented along car heading
    this.snowPoints.position.copy(carPos);
    this.snowPoints.rotation.y = -carYaw;
    this.bokehPoints.position.copy(carPos);
    this.bokehPoints.rotation.y = -carYaw;

    const fwdX = Math.sin(carYaw);
    const fwdZ = -Math.cos(carYaw);
    const rightX = Math.cos(carYaw);
    const rightZ = Math.sin(carYaw);
    const relFwd = carVx * fwdX + carVz * fwdZ;
    const relLat = carVx * rightX + carVz * rightZ;

    const snowIntensity = this.track.spec.snowIntensity;
    const sCount = this.snowPos.length / 3;
    for (let i = 0; i < sCount; i++) {
      let px = this.snowPos[i * 3];
      let py = this.snowPos[i * 3 + 1];
      let pz = this.snowPos[i * 3 + 2];
      px += (this.snowVel[i * 3] - relLat * 0.85) * dt;
      py += this.snowVel[i * 3 + 1] * snowIntensity * dt;
      pz += (this.snowVel[i * 3 + 2] + relFwd * 0.88) * dt;

      if (pz > 4) pz -= 42;
      if (pz < -38) pz += 42;
      if (px > 17) px -= 34;
      if (px < -17) px += 34;
      if (py < -1.5) py += 15;
      if (py > 13.5) py -= 15;

      this.snowPos[i * 3] = px;
      this.snowPos[i * 3 + 1] = py;
      this.snowPos[i * 3 + 2] = pz;
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    // Close bokeh snowflakes drifting across windshield
    const bCount = this.bokehPos.length / 3;
    for (let i = 0; i < bCount; i++) {
      let px = this.bokehPos[i * 3];
      let py = this.bokehPos[i * 3 + 1];
      let pz = this.bokehPos[i * 3 + 2];
      px -= relLat * 0.45 * dt;
      py -= (1.8 + (i % 5) * 0.3) * dt;
      pz += (relFwd * 0.52 + 0.5) * dt;
      if (pz > -1.4) pz = -10.2;
      if (pz < -10.5) pz = -1.6;
      if (px > 5.5) px -= 11;
      if (px < -5.5) px += 11;
      if (py < 0.2) py = 5.4;
      this.bokehPos[i * 3] = px;
      this.bokehPos[i * 3 + 1] = py;
      this.bokehPos[i * 3 + 2] = pz;
    }
    this.bokehPoints.geometry.attributes.position.needsUpdate = true;

    // Rear-wheel snow spray plume (seen in mirrors!)
    const spraying = speedMs > 6 && (Math.abs(slipAngleDeg) > 10 || onSnowbank);
    if (spraying) {
      for (const side of [-0.85, 0.85]) {
        const idx = this.sprayCursor % this.sprayLife.length;
        this.sprayCursor++;
        this.sprayPos[idx * 3] = carPos.x - fwdX * 2.2 + rightX * side + (Math.random() - 0.5) * 0.6;
        this.sprayPos[idx * 3 + 1] = carPos.y + 0.45 + Math.random() * 0.3;
        this.sprayPos[idx * 3 + 2] = carPos.z - fwdZ * 2.2 + rightZ * side + (Math.random() - 0.5) * 0.6;
        this.sprayLife[idx] = 1.0;
      }
    }
    for (let i = 0; i < this.sprayLife.length; i++) {
      if (this.sprayLife[i] > 0) {
        this.sprayLife[i] = Math.max(0, this.sprayLife[i] - dt * 1.15);
        this.sprayPos[i * 3 + 1] += dt * 0.85;
      } else {
        this.sprayPos[i * 3 + 1] = -999;
      }
    }
    this.sprayPoints.geometry.attributes.position.needsUpdate = true;
  }

  /** Renders true planar reflection across the active road height plane y = planeY */
  renderPlanarReflection(
    renderer: THREE.WebGLRenderer,
    mainCamera: THREE.PerspectiveCamera,
    planeY: number,
    hideObj: THREE.Object3D,
  ): void {
    const camPos = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const camUp = new THREE.Vector3(0, 1, 0);
    mainCamera.getWorldPosition(camPos);
    mainCamera.getWorldDirection(camDir);
    camUp.applyQuaternion(mainCamera.getWorldQuaternion(new THREE.Quaternion()));

    this.reflCamera.fov = mainCamera.fov;
    this.reflCamera.aspect = mainCamera.aspect;
    this.reflCamera.near = 0.25;
    this.reflCamera.far = 420;
    this.reflCamera.position.set(camPos.x, 2 * planeY - camPos.y, camPos.z);
    const target = new THREE.Vector3(
      camPos.x + camDir.x * 20,
      2 * planeY - (camPos.y + camDir.y * 20),
      camPos.z + camDir.z * 20,
    );
    this.reflCamera.up.set(camUp.x, -camUp.y, camUp.z).normalize();
    this.reflCamera.lookAt(target);
    this.reflCamera.updateMatrixWorld(true);
    this.reflCamera.updateProjectionMatrix();

    this.reflMatrix.multiplyMatrices(this.reflCamera.projectionMatrix, this.reflCamera.matrixWorldInverse);
    this.snowUniforms.uReflMatrix.value.copy(this.reflMatrix);

    const prevHide = hideObj.visible;
    hideObj.visible = false;
    for (const rm of this.roadMeshes) rm.visible = false;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.reflTarget);
    renderer.clear();
    renderer.render(this.scene, this.reflCamera);
    renderer.setRenderTarget(prevTarget);

    for (const rm of this.roadMeshes) rm.visible = true;
    hideObj.visible = prevHide;
  }

  dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
    }
    this.chunks.clear();
    this.roadMeshes.length = 0;
    this.reflTarget.dispose();
  }
}
