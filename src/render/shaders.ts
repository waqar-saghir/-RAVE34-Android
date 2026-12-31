import * as THREE from 'three';

/** Shared GLSL procedural noise (Value + FBM) for shader injection & post-processing */
export const GLSL_NOISE = /* glsl */ `
float raveHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float raveNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(raveHash21(i + vec2(0.0, 0.0)), raveHash21(i + vec2(1.0, 0.0)), u.x),
    mix(raveHash21(i + vec2(0.0, 1.0)), raveHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float raveFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * raveNoise2D(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
`;

export interface SnowShaderUniforms {
  uTime: { value: number };
  uCarPos: { value: THREE.Vector3 };
  uCarFwd: { value: THREE.Vector3 };
  uHeadlightColor: { value: THREE.Color };
  uLampColor: { value: THREE.Color };
  uLampStrength: { value: number };
  uEnableSSS: { value: number };
  uEnablePlanarRefl: { value: number };
  uReflTex: { value: THREE.Texture | null };
  uReflMatrix: { value: THREE.Matrix4 };
}

export function createSnowUniforms(reflTex: THREE.Texture | null = null): SnowShaderUniforms {
  return {
    uTime: { value: 0 },
    uCarPos: { value: new THREE.Vector3() },
    uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
    uHeadlightColor: { value: new THREE.Color(0xffd5a0) },
    uLampColor: { value: new THREE.Color(0xffa652) },
    uLampStrength: { value: 0 },
    uEnableSSS: { value: 1 },
    uEnablePlanarRefl: { value: 1 },
    uReflTex: { value: reflTex },
    uReflMatrix: { value: new THREE.Matrix4() },
  };
}

/**
 * Enhances Three.js MeshStandardMaterial for snow roads & snowbanks with:
 * - Procedural FBM ice-crystal micro-sparkle & non-tiling drift variation
 * - Subsurface Scattering (cool arctic wrap scatter + warm backlit headlight/lamp glow)
 * - View-dependent Schlick Fresnel grazing rim sheen
 * - Real Planar Reflection lookup projected onto glossy low-roughness icy tire ruts!
 */
export function enhanceSnowMaterial(
  mat: THREE.MeshStandardMaterial,
  uniforms: SnowShaderUniforms,
  isRoad: boolean,
): void {
  mat.customProgramCacheKey = () => (isRoad ? 'rave34-snow-road-v1' : 'rave34-snow-bank-v1');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vRaveWorldPos;
        varying vec3 vRaveWorldNormal;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vec4 raveWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          raveWp = instanceMatrix * raveWp;
        #endif
        raveWp = modelMatrix * raveWp;
        vRaveWorldPos = raveWp.xyz;
        vRaveWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        ${GLSL_NOISE}
        uniform float uTime;
        uniform vec3 uCarPos;
        uniform vec3 uCarFwd;
        uniform vec3 uHeadlightColor;
        uniform vec3 uLampColor;
        uniform float uLampStrength;
        uniform float uEnableSSS;
        uniform float uEnablePlanarRefl;
        uniform sampler2D uReflTex;
        uniform mat4 uReflMatrix;
        varying vec3 vRaveWorldPos;
        varying vec3 vRaveWorldNormal;
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        // Procedural FBM breakup + micro snow-crystal sparkle (view-angle dependent!)
        vec3 V_rave = normalize(cameraPosition - vRaveWorldPos);
        vec3 N_rave = normalize(vRaveWorldNormal);
        float NdotV = clamp(dot(N_rave, V_rave), 0.0, 1.0);
        float fresnel = pow(1.0 - NdotV, 3.6);

        float macroNoise = raveFbm(vRaveWorldPos.xz * 0.14);
        float sparkleGrid = raveHash21(floor(vRaveWorldPos.xz * 26.0));
        float sparkleGlint = pow(max(0.0, sin(sparkleGrid * 62.0 + dot(V_rave.xz, vec2(19.0, 13.0)))), 22.0);
        float distFromCar = length(vRaveWorldPos - uCarPos);
        float nearFade = smoothstep(55.0, 6.0, distFromCar);

        // Micro sparkle glints caught by headlights
        vec3 toFrag = normalize(vRaveWorldPos - (uCarPos + vec3(0.0, 0.8, 0.0)));
        float inBeam = smoothstep(0.55, 0.95, dot(toFrag, normalize(uCarFwd)));
        gl_FragColor.rgb += uHeadlightColor * sparkleGlint * inBeam * nearFade * 0.55;

        // Subtle procedural drift tint breakup (prevents flat/repetitive snow look)
        gl_FragColor.rgb *= mix(0.92, 1.08, macroNoise);

        // === SUBSURFACE SCATTERING (SSS) ===
        if (uEnableSSS > 0.5) {
          float sssThickness = mix(0.45, 1.0, macroNoise);
          // Cool arctic blue-cyan internal bounce in shadowed snow
          float sssCool = (0.35 + 0.65 * fresnel) * sssThickness;
          gl_FragColor.rgb += vec3(0.045, 0.085, 0.165) * sssCool * (1.0 - inBeam * 0.45);
          // Warm forward subsurface scatter where headlights & streetlamps punch through snow
          float sssWarm = inBeam * smoothstep(42.0, 4.0, distFromCar) * (0.28 + 0.52 * fresnel) * sssThickness;
          gl_FragColor.rgb += uHeadlightColor * sssWarm * 0.19;
          gl_FragColor.rgb += uLampColor * uLampStrength * fresnel * sssThickness * 0.12;
        }

        // === FRESNEL RIM SHEEN (cold moonlit grazing glint) ===
        gl_FragColor.rgb += mix(vec3(0.09, 0.14, 0.24), uHeadlightColor * 0.28, inBeam * 0.6) * fresnel * 0.72;

        // === PLANAR REFLECTION on glossy icy tire ruts (projected via reflection camera VP matrix!) ===
        ${
          isRoad
            ? /* glsl */ `
        if (uEnablePlanarRefl > 0.5) {
          float iceMask = clamp(1.0 - smoothstep(0.18, 0.62, roughnessFactor), 0.0, 1.0);
          vec4 reflClip = uReflMatrix * vec4(vRaveWorldPos, 1.0);
          vec2 reflUv = (reflClip.xy / max(0.0001, reflClip.w)) * 0.5 + 0.5;
          // Perturb reflection slightly with procedural snow ripple noise
          float rip = (raveNoise2D(vRaveWorldPos.xz * 2.2) - 0.5) * 0.014;
          reflUv += vec2(rip, rip * 0.45);
          if (reflUv.x > 0.0 && reflUv.x < 1.0 && reflUv.y > 0.0 && reflUv.y < 1.0) {
            vec3 reflCol = texture2D(uReflTex, reflUv).rgb;
            float reflWeight = (0.14 + 0.62 * fresnel) * (0.25 + 0.75 * iceMask) * smoothstep(130.0, 12.0, distFromCar);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, reflCol * 1.12), reflWeight * 0.68);
          }
        }
        `
            : ''
        }

        #include <dithering_fragment>
        `,
      );
  };
}

/**
 * Adds frosty Schlick Fresnel rim light & subtle cool subsurface scattering
 * to dark spruce pine boughs so silhouettes read crisply against the night sky.
 */
export function enhancePineMaterial(
  mat: THREE.MeshStandardMaterial,
  uHeadlightColor: { value: THREE.Color },
  uCarPos: { value: THREE.Vector3 },
): void {
  mat.customProgramCacheKey = () => 'rave34-pine-rim-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeadlightColor = uHeadlightColor;
    shader.uniforms.uCarPos = uCarPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vPineWp;\nvarying vec3 vPineWn;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 pwp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           pwp = instanceMatrix * pwp;
         #endif
         pwp = modelMatrix * pwp;
         vPineWp = pwp.xyz;
         mat3 pnMat = mat3(modelMatrix);
         #ifdef USE_INSTANCING
           pnMat = pnMat * mat3(instanceMatrix);
         #endif
         vPineWn = normalize(pnMat * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uHeadlightColor;\nuniform vec3 uCarPos;\nvarying vec3 vPineWp;\nvarying vec3 vPineWn;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 pV = normalize(cameraPosition - vPineWp);
        float pRim = pow(1.0 - clamp(dot(normalize(vPineWn), pV), 0.0, 1.0), 3.0);
        float pDist = length(vPineWp - uCarPos);
        float pNear = smoothstep(50.0, 6.0, pDist);
        // Frosty arctic moonlight rim + soft headlight wrap SSS along edges
        gl_FragColor.rgb += vec3(0.08, 0.13, 0.22) * pRim * 0.55;
        gl_FragColor.rgb += uHeadlightColor * pRim * pNear * 0.14;
        #include <dithering_fragment>
        `,
      );
  };
}

/**
 * Adds crisp grazing Fresnel rim highlights to cockpit leather, steering rim,
 * hood edge, and driver hands catching moonlight and passing streetlamps.
 */
export function enhanceCabinRimMaterial(
  mat: THREE.MeshStandardMaterial,
  uLampColor: { value: THREE.Color },
  uLampStrength: { value: number },
  rimStrength = 0.22,
): void {
  mat.customProgramCacheKey = () => `rave34-cabin-rim-${rimStrength.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLampColor = uLampColor;
    shader.uniforms.uLampStrength = uLampStrength;
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCabWp;\nvarying vec3 vCabWn;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vCabWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vCabWn = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uLampColor;\nuniform float uLampStrength;\nuniform float uRimStrength;\nvarying vec3 vCabWp;\nvarying vec3 vCabWn;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 cV = normalize(cameraPosition - vCabWp);
        float cRim = pow(1.0 - clamp(dot(normalize(vCabWn), cV), 0.0, 1.0), 3.4);
        vec3 rimCol = mix(vec3(0.32, 0.44, 0.65), uLampColor, clamp(uLampStrength * 0.9, 0.0, 1.0));
        gl_FragColor.rgb += rimCol * cRim * uRimStrength;
        #include <dithering_fragment>
        `,
      );
  };
}
