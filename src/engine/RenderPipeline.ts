import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type GraphicsQuality = 'high' | 'balanced';

const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uIntensity: { value: 0.0014 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIntensity;
    varying vec2 vUv;

    void main() {
      // Heat shimmer concentrated near upper-mid horizon, fading cleanly near bottom foreground
      float band = smoothstep(0.28, 0.72, vUv.y) * (1.0 - smoothstep(0.75, 0.98, vUv.y));
      float waveX = sin(vUv.y * 55.0 - uTime * 3.4 + vUv.x * 16.0) * 0.65
                  + cos(vUv.y * 92.0 - uTime * 5.1) * 0.35;
      float waveY = cos(vUv.x * 48.0 + uTime * 2.9) * 0.45;
      vec2 offset = vec2(waveX, waveY) * uIntensity * band;
      vec3 col = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).rgb;

      // Subtle warm May-June golden sunlight tint & soft corner vignette
      float dist = length(vUv - 0.5);
      float vignette = smoothstep(0.95, 0.32, dist);
      col *= mix(0.86, 1.03, vignette);
      col += vec3(0.025, 0.014, 0.002) * (1.0 - vUv.y * 0.5);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class RenderPipeline {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly hazePass: ShaderPass;
  private quality: GraphicsQuality = 'high';

  constructor(canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.26,
      0.55,
      0.88
    );
    this.composer.addPass(this.bloomPass);

    this.hazePass = new ShaderPass(HeatHazeShader);
    this.composer.addPass(this.hazePass);
    this.composer.addPass(new OutputPass());
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const dpr = quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
    this.bloomPass.enabled = quality === 'high';
    this.hazePass.uniforms.uIntensity.value = quality === 'high' ? 0.0014 : 0.0005;
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  public render(elapsedTime: number): void {
    this.hazePass.uniforms.uTime.value = elapsedTime;
    this.composer.render();
  }

  public dispose(): void {
    this.composer.dispose();
    this.renderer.dispose();
  }
}
