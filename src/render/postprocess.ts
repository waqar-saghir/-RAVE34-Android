import * as THREE from 'three';
import { GLSL_NOISE } from './shaders';

export interface PostProcessFlags {
  volumetricFog: boolean;
  ssao: boolean;
  motionBlur: boolean;
  bloom: boolean;
  exposure: number;
}

export interface LampUniformData {
  pos: THREE.Vector3;
  color: THREE.Color;
  strength: number;
}

/**
 * Custom WebGL2 HDR Cinematic Post-Processing Pipeline:
 * 1. HDR scene render target + hardware DepthTexture
 * 2. Half-resolution Bright-Pass + Separable Gaussian Bloom (creamy halation around lamps/gauges)
 * 3. Unified final shader pass:
 *    - Screen-Space Ambient Occlusion (SSAO) via depth-aware spiral sampling
 *    - Ray-marched Volumetric Fog with 3D/2D FBM procedural noise & headlight/streetlamp scattering
 *    - Velocity-driven radial/drift directional Motion Blur (masking center gauges crisp)
 *    - ACES Filmic Tone Mapping (Stephen Hill / Narkowicz fitted curve + arctic color grade)
 *    - Subtle procedural film-grain dither (eliminates night sky banding)
 */
export class CinematicComposer {
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadMesh: THREE.Mesh;

  readonly sceneTarget: THREE.WebGLRenderTarget;
  private bloomTargetA: THREE.WebGLRenderTarget;
  private bloomTargetB: THREE.WebGLRenderTarget;

  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;

  private width = 1280;
  private height = 720;

  constructor(width: number, height: number) {
    this.width = Math.max(16, Math.round(width));
    this.height = Math.max(16, Math.round(height));

    const depthTex = new THREE.DepthTexture(this.width, this.height);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;

    this.sceneTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: depthTex,
    });

    const bw = Math.max(8, this.width >> 1);
    const bh = Math.max(8, this.height >> 1);
    this.bloomTargetA = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    });
    this.bloomTargetB = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    });

    const vert = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    // Bright-pass extract for dreamy bloom around streetlamps & amber gauges
    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float knee = smoothstep(uThreshold * 0.65, uThreshold * 1.5, lum);
          // Soft clamp prevents single-pixel specular glints from creating blocky bloom artifacts
          vec3 softCol = min(col, vec3(2.8));
          gl_FragColor = vec4(softCol * knee * 0.62, 1.0);
        }
      `,
      uniforms: {
        tDiffuse: { value: this.sceneTarget.texture },
        uThreshold: { value: 0.72 },
      },
      depthTest: false,
      depthWrite: false,
    });

    // Separable Gaussian blur pass
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
          sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
          sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
          sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
      uniforms: {
        tDiffuse: { value: this.bloomTargetA.texture },
        uDir: { value: new THREE.Vector2(1 / bw, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });

    // Final Cinematic Composite: SSAO + Volumetric Fog + Motion Blur + Bloom + ACES Filmic
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tBloom;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uTime;
        uniform float uExposure;
        uniform float uEnableVolumetric;
        uniform float uEnableSSAO;
        uniform float uEnableMotionBlur;
        uniform float uEnableBloom;
        uniform float uSpeedNorm;
        uniform float uYawRate;
        uniform float uHeadlightBoost;
        uniform vec3 uHeadlightColor;
        uniform vec3 uLampColor;
        uniform float uLampStrength;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;

        float linearDepth(float d) {
          float z = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
        }

        // ACES Filmic tone mapping (Krzysztof Narkowicz analytical fit)
        vec3 acesFilm(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        vec3 toSRGB(vec3 lin) {
          return pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
        }

        void main() {
          vec2 texel = 1.0 / uResolution;
          float rawDepth = texture2D(tDepth, vUv).r;
          float centerZ = linearDepth(rawDepth);

          // === 1. VELOCITY-DRIVEN MOTION BLUR (masked to exterior world depth > 1.25m!) ===
          vec3 hdr = vec3(0.0);
          float worldBlurMask = smoothstep(1.25, 3.0, centerZ);
          float blurStrength = uEnableMotionBlur * clamp(uSpeedNorm * 0.011, 0.0, 0.016) * worldBlurMask;
          float yawStreak = uEnableMotionBlur * clamp(uYawRate * 0.006, -0.010, 0.010) * worldBlurMask;
          if (blurStrength > 0.0004 || abs(yawStreak) > 0.0004) {
            vec2 focus = vec2(0.5, 0.56);
            vec2 radial = vUv - focus;
            vec2 vel = radial * blurStrength + vec2(yawStreak, 0.0);
            float jitter = (raveHash21(vUv * uResolution) - 0.5) * 0.08;
            float totalW = 0.0;
            for (int i = 0; i < 12; i++) {
              float t = (float(i) / 11.0) - 0.5 + jitter / 11.0;
              vec2 sUv = clamp(vUv + vel * t, vec2(0.001), vec2(0.999));
              // Reject bleeding from foreground cabin pixels onto blurred road/trees
              float sz = linearDepth(texture2D(tDepth, sUv).r);
              float depthOk = smoothstep(1.1, 2.2, sz);
              float w = (1.0 - abs(t) * 0.45) * mix(0.08, 1.0, depthOk);
              hdr += texture2D(tDiffuse, sUv).rgb * w;
              totalW += w;
            }
            hdr /= max(0.001, totalW);
          } else {
            hdr = texture2D(tDiffuse, vUv).rgb;
          }

          // === 2. SCREEN-SPACE AMBIENT OCCLUSION (SSAO) ===
          if (uEnableSSAO > 0.5 && centerZ < 180.0) {
            float aoSum = 0.0;
            float radius = mix(6.0, 1.8, clamp(centerZ / 60.0, 0.0, 1.0));
            const float angles[8] = float[8](0.0, 0.785, 1.571, 2.356, 3.142, 3.927, 4.712, 5.498);
            for (int i = 0; i < 8; i++) {
              float a = angles[i] + raveHash21(vUv * 512.0) * 0.4;
              float rStep = (mod(float(i), 2.0) < 0.5 ? 0.55 : 1.0) * radius;
              vec2 offset = vec2(cos(a), sin(a)) * texel * rStep;
              float sz = linearDepth(texture2D(tDepth, clamp(vUv + offset, vec2(0.0), vec2(1.0))).r);
              float diff = centerZ - sz;
              // Count nearby closer occluders while rejecting far silhouette edges
              float occ = smoothstep(0.015, 0.12, diff) * smoothstep(2.8, 0.25, diff);
              aoSum += occ;
            }
            float aoFactor = 1.0 - clamp(aoSum * 0.095, 0.0, 0.48);
            hdr *= aoFactor;
          }

          // === 3. VOLUMETRIC FOG with PROCEDURAL FBM NOISE ===
          if (uEnableVolumetric > 0.5) {
            // Only scatter outside close cabin glass (depth > 1.35m)
            float worldMask = smoothstep(1.15, 2.8, centerZ);
            float fogAmt = 1.0 - exp(-centerZ * uFogDensity * 0.92);

            // Swirling drifting wind-blown snow mist
            vec2 mistUv = vUv * vec2(4.2, 2.6) + vec2(uTime * 0.06, -uTime * 0.03);
            float mistNoise = raveFbm(mistUv);
            float lowMist = smoothstep(0.88, 0.22, vUv.y); // denser near snowy road surface!

            // Volumetric dual-headlight forward scatter cone (Henyey-Greenstein-like glow)
            float coneDist = length((vUv - vec2(0.50, 0.51)) * vec2(1.0, 2.1));
            float headlightShaft = exp(-coneDist * coneDist * 11.0) * (0.28 + 0.72 * mistNoise) * uHeadlightBoost;
            float scatterDepth = smoothstep(1.8, 22.0, centerZ);

            // Add cold swirling ambient mist + softer headlight volumetric scatter so road markings stay crisp!
            vec3 volMist = uFogColor * fogAmt * mistNoise * 0.20 * lowMist;
            vec3 volBeams = uHeadlightColor * headlightShaft * scatterDepth * 0.085;
            vec3 volLamp = uLampColor * uLampStrength * (0.3 + 0.7 * mistNoise) * smoothstep(0.15, 0.85, vUv.y) * fogAmt * 0.09;
            hdr += (volMist + volBeams + volLamp) * worldMask;
          }

          // === 4. SOFT HDR BLOOM HALATION ===
          if (uEnableBloom > 0.5) {
            vec3 bloom = texture2D(tBloom, vUv).rgb;
            hdr += bloom * 0.48;
          }

          // === 5. ACES FILMIC TONE MAPPING + ARCTIC NIGHT GRADE ===
          hdr *= uExposure;
          vec3 mapped = acesFilm(hdr);
          // Subtle cinematic split-tone: deep arctic cool shadows, gentle warm highlights
          float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
          mapped = mix(mapped * vec3(0.95, 0.99, 1.07), mapped * vec3(1.03, 1.00, 0.96), smoothstep(0.32, 0.85, lum));

          vec3 srgb = toSRGB(mapped);

          // Fine procedural film-grain dither (breaks dark winter sky banding!)
          float grain = (raveHash21(vUv * uResolution + fract(uTime) * 37.0) - 0.5) * 0.012;
          srgb = clamp(srgb + grain, 0.0, 1.0);

          gl_FragColor = vec4(srgb, 1.0);
        }
      `,
      uniforms: {
        tDiffuse: { value: this.sceneTarget.texture },
        tDepth: { value: depthTex },
        tBloom: { value: this.bloomTargetA.texture },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uNear: { value: 0.06 },
        uFar: { value: 600 },
        uTime: { value: 0 },
        uExposure: { value: 1.18 },
        uEnableVolumetric: { value: 1 },
        uEnableSSAO: { value: 1 },
        uEnableMotionBlur: { value: 1 },
        uEnableBloom: { value: 1 },
        uSpeedNorm: { value: 0 },
        uYawRate: { value: 0 },
        uHeadlightBoost: { value: 1 },
        uHeadlightColor: { value: new THREE.Color(0xffd5a0) },
        uLampColor: { value: new THREE.Color(0xffa652) },
        uLampStrength: { value: 0 },
        uFogColor: { value: new THREE.Color(0x101c2d) },
        uFogDensity: { value: 0.015 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat);
    this.quadScene.add(this.quadMesh);
  }

  setSize(width: number, height: number): void {
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sceneTarget.setSize(w, h);
    const bw = Math.max(8, w >> 1);
    const bh = Math.max(8, h >> 1);
    this.bloomTargetA.setSize(bw, bh);
    this.bloomTargetB.setSize(bw, bh);
    this.finalMat.uniforms.uResolution.value.set(w, h);
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    flags: PostProcessFlags,
    params: {
      time: number;
      speedKmh: number;
      yawRate: number;
      highBeam: boolean;
      headlightColor: number;
      lampColor: THREE.Color;
      lampStrength: number;
      fogColor: THREE.Color;
      fogDensity: number;
    },
  ): void {
    // 1. Render main 3D scene into HDR HalfFloat target (with hardware DepthTexture)
    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. Half-res Bloom extract + separable Gaussian blur (H + V)
    if (flags.bloom) {
      this.quadMesh.material = this.brightMat;
      renderer.setRenderTarget(this.bloomTargetA);
      renderer.render(this.quadScene, this.quadCamera);

      const bw = this.bloomTargetA.width;
      const bh = this.bloomTargetA.height;

      this.blurMat.uniforms.tDiffuse.value = this.bloomTargetA.texture;
      this.blurMat.uniforms.uDir.value.set(1.6 / bw, 0);
      this.quadMesh.material = this.blurMat;
      renderer.setRenderTarget(this.bloomTargetB);
      renderer.render(this.quadScene, this.quadCamera);

      this.blurMat.uniforms.tDiffuse.value = this.bloomTargetB.texture;
      this.blurMat.uniforms.uDir.value.set(0, 1.6 / bh);
      renderer.setRenderTarget(this.bloomTargetA);
      renderer.render(this.quadScene, this.quadCamera);
    }

    // 3. Final ACES Filmic composite to screen
    const u = this.finalMat.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uTime.value = params.time;
    u.uExposure.value = flags.exposure;
    u.uEnableVolumetric.value = flags.volumetricFog ? 1 : 0;
    u.uEnableSSAO.value = flags.ssao ? 1 : 0;
    u.uEnableMotionBlur.value = flags.motionBlur ? 1 : 0;
    u.uEnableBloom.value = flags.bloom ? 1 : 0;
    u.uSpeedNorm.value = Math.min(1.5, params.speedKmh / 110);
    u.uYawRate.value = params.yawRate;
    u.uHeadlightBoost.value = params.highBeam ? 1.45 : 1.0;
    u.uHeadlightColor.value.setHex(params.headlightColor);
    u.uLampColor.value.copy(params.lampColor);
    u.uLampStrength.value = params.lampStrength;
    u.uFogColor.value.copy(params.fogColor);
    u.uFogDensity.value = params.fogDensity;

    this.quadMesh.material = this.finalMat;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.sceneTarget.dispose();
    this.bloomTargetA.dispose();
    this.bloomTargetB.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.finalMat.dispose();
  }
}
