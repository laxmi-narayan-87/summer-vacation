import * as THREE from 'three';

export interface SkyLightingRig {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyMesh: THREE.Mesh;
  dustPoints: THREE.Points;
  update(elapsed: number, focusPos: THREE.Vector3): void;
  dispose(): void;
}

const SUN_DIRECTION = new THREE.Vector3(-0.62, 0.46, -0.63).normalize();

const SkyVertexShader = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SkyFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.2, 1.0);

    // Coastal Konkan May-June sky: deep cerulean zenith -> humid turquoise-cream horizon
    vec3 zenith = vec3(0.14, 0.47, 0.84);
    vec3 midSky = vec3(0.42, 0.72, 0.92);
    vec3 horizon = vec3(0.83, 0.89, 0.90);
    vec3 groundBounce = vec3(0.32, 0.48, 0.30);

    vec3 sky = mix(horizon, midSky, smoothstep(0.0, 0.28, max(h, 0.0)));
    sky = mix(sky, zenith, smoothstep(0.24, 0.86, max(h, 0.0)));
    if (h < 0.0) {
      sky = mix(horizon, groundBounce, smoothstep(0.0, -0.2, h));
    }

    // Golden solar aureole & sun disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += vec3(1.0, 0.84, 0.56) * pow(sunDot, 8.0) * 0.42;
    sky += vec3(1.0, 0.95, 0.82) * smoothstep(0.9965, 0.9992, sunDot) * 2.1;

    // Towering lush tropical cumulus clouds lit by afternoon sun
    if (h > 0.02) {
      vec2 cloudUv = dir.xz / (h + 0.16) * 0.75 + vec2(uTime * 0.004, uTime * 0.002);
      float c = fbm(cloudUv);
      float density = smoothstep(0.49, 0.75, c) * smoothstep(0.02, 0.18, h) * (1.0 - smoothstep(0.62, 0.95, h));
      vec3 cloudBase = vec3(0.92, 0.91, 0.88);
      vec3 cloudRim = vec3(1.0, 0.98, 0.92);
      vec3 cloudCol = mix(cloudBase, cloudRim, smoothstep(0.45, 0.8, c) + pow(sunDot, 4.0) * 0.35);
      sky = mix(sky, cloudCol, density * 0.84);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function createSkyAndLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): SkyLightingRig {
  const skyGeo = new THREE.SphereGeometry(260, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() },
      uTime: { value: 0 }
    },
    vertexShader: SkyVertexShader,
    fragmentShader: SkyFragmentShader,
    side: THREE.BackSide,
    depthWrite: false
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(skyGeo.clone(), skyMat);
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.9;
  envSky.geometry.dispose();
  pmrem.dispose();

  // Crisp humid coastal summer horizon mist (keeps foliage deep green, no desert wash)
  scene.fog = new THREE.FogExp2(0xc8dfe3, 0.0025);

  const sunLight = new THREE.DirectionalLight(0xffe9c8, 2.85);
  sunLight.position.copy(SUN_DIRECTION).multiplyScalar(70);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const frustumHalf = 36;
  sunLight.shadow.camera.left = -frustumHalf;
  sunLight.shadow.camera.right = frustumHalf;
  sunLight.shadow.camera.top = frustumHalf;
  sunLight.shadow.camera.bottom = -frustumHalf;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 150;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.026;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Sky-blue zenith + lush green earth bounce fill
  const hemiLight = new THREE.HemisphereLight(0x91caf5, 0x57783e, 1.05);
  scene.add(hemiLight);

  // Golden afternoon pollen & firefly-like sunlit motes drifting across gardens
  const moteCount = 340;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 92;
    motePos[i * 3 + 1] = 0.4 + Math.random() * 7.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 92;
    moteSeed[i] = Math.random() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vec3 pos = position;
        pos.x += sin(uTime * 0.35 + aSeed) * 1.1;
        pos.y += sin(uTime * 0.45 + aSeed * 1.7) * 0.45;
        pos.z += cos(uTime * 0.3 + aSeed * 0.9) * 1.1;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((16.0 * uPixelRatio) / -mvPosition.z, 1.5, 5.5);
        vAlpha = 0.28 + 0.32 * sin(uTime * 1.4 + aSeed * 3.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(1.0, 0.96, 0.80, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  const texelSize = (frustumHalf * 2) / 2048;

  return {
    sunLight,
    hemiLight,
    skyMesh,
    dustPoints,
    update(elapsed: number, focusPos: THREE.Vector3) {
      skyMat.uniforms.uTime.value = elapsed;
      dustMat.uniforms.uTime.value = elapsed;
      skyMesh.position.set(focusPos.x, 0, focusPos.z);

      const snapX = Math.round(focusPos.x / texelSize) * texelSize;
      const snapZ = Math.round(focusPos.z / texelSize) * texelSize;
      sunLight.target.position.set(snapX, 0, snapZ);
      sunLight.position.set(
        snapX + SUN_DIRECTION.x * 70,
        SUN_DIRECTION.y * 70,
        snapZ + SUN_DIRECTION.z * 70
      );
      sunLight.target.updateMatrixWorld();
    },
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      envRT.dispose();
    }
  };
}
