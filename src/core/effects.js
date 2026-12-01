/* Camera feed post-processing: analog static, digital breakup, thermal (heat) vision, underwater tint. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FeedShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    res: { value: new THREE.Vector2(1, 1) },
    analog: { value: 0 },
    staticAmt: { value: 0 },
    pixelate: { value: 0 },
    thermal: { value: 0 },
    blackHot: { value: 0 },
    underwater: { value: 0 },
    damage: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time, analog, staticAmt, pixelate, thermal, blackHot, underwater, damage;
    uniform vec2 res;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      if (pixelate > 0.001) {
        vec2 cells = res / mix(1.0, 48.0, pixelate);
        uv = (floor(uv * cells) + 0.5) / cells;
      }
      if (analog > 0.5) {
        float line = floor(uv.y * 240.0);
        uv.x += (hash(vec2(line, floor(time * 30.0))) - 0.5) * 0.008 * staticAmt;
        float band = step(0.97 - staticAmt * 0.15, hash(vec2(floor(time * 9.0), floor(uv.y * 14.0))));
        uv.x += band * 0.04 * staticAmt;
      }
      vec4 c = texture2D(tDiffuse, uv);
      vec3 col = c.rgb;
      if (analog > 0.5) {
        col.r = texture2D(tDiffuse, uv + vec2(0.0018, 0.0)).r;
        col.b = texture2D(tDiffuse, uv - vec2(0.0018, 0.0)).b;
      }
      if (thermal > 0.5) {
        vec2 o = 1.5 / res;
        vec4 s = c * 0.4 + (texture2D(tDiffuse, uv + vec2(o.x, 0.0)) + texture2D(tDiffuse, uv - vec2(o.x, 0.0)) +
                            texture2D(tDiffuse, uv + vec2(0.0, o.y)) + texture2D(tDiffuse, uv - vec2(0.0, o.y))) * 0.15;
        float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
        float hot = 1.0 - smoothstep(0.25, 0.75, s.a);           // heat materials write alpha 0
        float v = mix(pow(l, 0.75) * 0.4 + 0.04, 0.6 + 0.4 * l, hot);
        v += (hash(uv * res + time) - 0.5) * 0.05;
        if (blackHot > 0.5) v = 1.0 - v;
        col = vec3(v);
      }
      if (underwater > 0.5) col = mix(col, vec3(0.03, 0.22, 0.26) * (0.5 + col), 0.6);
      if (analog > 0.5) {
        col *= 0.93 + 0.07 * sin(uv.y * res.y * 1.4);
        float snow = hash(uv * res + fract(time) * 91.7);
        col = mix(col, vec3(snow), clamp(staticAmt * 0.9, 0.0, 0.95));
        float roll = smoothstep(0.0, 0.08, fract(uv.y * 0.6 - time * 0.25)) * smoothstep(0.2, 0.08, fract(uv.y * 0.6 - time * 0.25));
        col *= 1.0 - roll * 0.25 * staticAmt;
        col = mix(col, vec3(dot(col, vec3(0.333))), 0.15);
      }
      col *= 1.0 - 0.38 * pow(length(vUv - 0.5) * 1.25, 2.0);
      col = mix(col, vec3(1.0, 0.0, 0.0), damage * 0.45);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Feed {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.pass = new ShaderPass(FeedShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.pass);
    this.composer.addPass(new OutputPass());
    this.u = this.pass.uniforms;
    this.frozen = false;
  }
  setSize(w, h, dpr) {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.u.res.value.set(w * dpr, h * dpr);
  }
  setScene(scene, camera) { this.renderPass.scene = scene; this.renderPass.camera = camera; }
  render(t) {
    if (this.frozen) return;
    this.u.time.value = t;
    // Skip the feed pass (one full-screen shader) when no effect is showing, e.g. on foot.
    const u = this.u;
    this.pass.enabled = u.analog.value > 0.5 || u.pixelate.value > 0.001 || u.thermal.value > 0.5 || u.underwater.value > 0.5 || u.damage.value > 0.01 || this.vignette;
    this.composer.render();
  }
}

/* Heat materials: hot objects are swapped to these while thermal is on. They write alpha 0 so the
   feed shader can tell them apart from the (cold) environment. */
const heatMats = new Map();
function heatMaterial(heat) {
  const key = Math.round(heat * 20);
  if (!heatMats.has(key)) {
    heatMats.set(key, new THREE.ShaderMaterial({
      uniforms: { heat: { value: key / 20 } },
      vertexShader: `varying vec3 vN;
        void main() {
          vec4 p = vec4(position, 1.0); vec3 n = normal;
          #ifdef USE_INSTANCING
            p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
          #endif
          vN = normalize(normalMatrix * n);
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: 'uniform float heat; varying vec3 vN; void main(){ float l = 0.7 + 0.3 * max(dot(normalize(vN), normalize(vec3(0.3, 0.8, 0.5))), 0.0); gl_FragColor = vec4(vec3(heat * l), 0.0); }',
      blending: THREE.NoBlending,
    }));
  }
  return heatMats.get(key);
}

export class Thermal {
  constructor() { this.on = false; this.items = new Set(); }
  // Register a hot object (all meshes beneath it). heat 0..1.
  add(root, heat) {
    root.traverse((m) => {
      if (!m.isMesh || m.userData.noHeat) return;
      m.userData.heat = m.userData.heat ?? heat;
      m.userData.baseMat = m.material;
      this.items.add(m);
      if (this.on) m.material = heatMaterial(m.userData.heat);
    });
  }
  remove(root) {
    root.traverse((m) => {
      if (!this.items.has(m)) return;
      m.material = m.userData.baseMat;
      this.items.delete(m);
    });
  }
  setHeat(mesh, heat) {
    mesh.userData.heat = heat;
    if (this.on && this.items.has(mesh)) mesh.material = heatMaterial(heat);
  }
  set(on) {
    this.on = on;
    for (const m of this.items) m.material = on ? heatMaterial(m.userData.heat) : m.userData.baseMat;
  }
}
