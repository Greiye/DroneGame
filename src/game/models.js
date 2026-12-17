/* Runtime side of tools/convert-models.mjs: decode the embedded, quantized model data into
   BufferGeometries, plus shared materials (soldier atlas with per-kit recolouring, palette atlas). */
import * as THREE from 'three';
import SOLDIER from '../assets/soldierModel.js';
import PROPS from '../assets/propModels.js';
import KIT from '../assets/kitModels.js';
import ROBOT from '../assets/robotModel.js';
import KORI from '../assets/koriModel.js';

const BASE = import.meta.env?.BASE_URL ?? '/';
const raw = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };

export function decodeGeo(d) {
  const g = new THREE.BufferGeometry();
  const P = new Int16Array(raw(d.p)), N = new Int8Array(raw(d.nn)), U = new Uint16Array(raw(d.uv));
  const pos = new Float32Array(P.length), nor = new Float32Array(N.length), uv = new Float32Array(U.length);
  for (let i = 0; i < P.length; i++) pos[i] = (P[i] / 32767) * d.R;
  for (let i = 0; i < N.length; i++) nor[i] = N[i] / 127;
  for (let i = 0; i < U.length; i++) uv[i] = U[i] / 65535;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(d.i32 ? new Uint32Array(raw(d.i)) : new Uint16Array(raw(d.i)), 1));
  g.computeBoundingSphere();
  return g;
}

const texCache = new Map();
export function modelTexture(file) {
  if (!texCache.has(file)) {
    const t = new THREE.TextureLoader().load(BASE + 'models/' + file);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    texCache.set(file, t);
  }
  return texCache.get(file);
}

// ---------- soldier ----------
// Suit colours per rebel kit: [base (the tan cloth), panels (the grey reinforcements)].
export const KIT_COLORS = {
  rifle: ['#b39a74', '#7d8378'],
  gunner: ['#6f7448', '#3f4a33'],
  marksman: ['#7a6142', '#59663f'],
  breacher: ['#7c7f82', '#2b2d30'],
  hacker: ['#33405e', '#5a3f78'],
  crossbow: ['#6e5a3a', '#3e4a36'],
  survivor: ['#8a8070', '#6a6258'],
  player: ['#a08c68', '#5f6a5a'],
};
const soldierGeos = {};
for (const [k, v] of Object.entries(SOLDIER)) soldierGeos[k] = decodeGeo(v.g);
const soldierMats = new Map();
// The suit's tan cloth is the saturated part of the body texture and the panels are the greyer part,
// so the shader splits them by saturation and repaints each with the kit colour, keeping the shading.
export function soldierMaterial(kit = 'rifle', jitter = 0) {
  const key = kit + ':' + jitter.toFixed(2);
  if (soldierMats.has(key)) return soldierMats.get(key);
  const [a, b] = KIT_COLORS[kit] || KIT_COLORS.rifle;
  const base = new THREE.Color(a).offsetHSL(0, 0, jitter), panel = new THREE.Color(b).offsetHSL(0, 0, jitter * 0.6);
  const m = new THREE.MeshStandardMaterial({ map: modelTexture('soldier.png'), roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBase = { value: base }; sh.uniforms.uPanel = { value: panel };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uBase; uniform vec3 uPanel;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      if (vMapUv.x < 0.6666) {
        vec3 c = diffuseColor.rgb;
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        float sat = (mx - mn) / max(mx, 1e-3);
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        float tan = smoothstep(0.24, 0.34, sat);
        vec3 tint = mix(uPanel / 0.28, uBase / 0.42, tan);
        diffuseColor.rgb = clamp(tint * lum * 0.55, 0.0, 1.0);
      }`);
  };
  m.customProgramCacheKey = () => 'soldier-kit';
  m.userData.heat = 0.8;
  soldierMats.set(key, m);
  return m;
}
export const soldierGeo = (pivot) => soldierGeos[pivot];
export const soldierJoint = (pivot) => SOLDIER[pivot].at;

// ---------- machine endoskeleton (tools/cut-robot.py; rigged base mesh, CC0) ----------
const robotGeos = {};
export const robotGeo = (pivot) => (robotGeos[pivot] ||= decodeGeo(ROBOT[pivot].g));
export const robotJoint = (pivot) => ROBOT[pivot].at;

// ---------- KORI, the player's operator (tools/cut-kori.py; made in Tripo, own 512 px texture) ----------
const koriGeos = {};
export const koriGeo = (pivot) => (koriGeos[pivot] ||= decodeGeo(KORI[pivot].g));
export const koriJoint = (pivot) => KORI[pivot].at;
let koriMat = null;
export function koriMaterial() {
  if (!koriMat) { koriMat = new THREE.MeshStandardMaterial({ map: modelTexture('kori.webp'), roughness: 0.85, metalness: 0 }); koriMat.userData.heat = 0.9; }
  return koriMat;
}

// ---------- props (palette atlas) ----------
let paletteMat = null;
export function paletteMaterial() {
  if (!paletteMat) paletteMat = new THREE.MeshStandardMaterial({ map: modelTexture('palette.png'), roughness: 0.85, metalness: 0.05 });
  return paletteMat;
}
const propGeos = {};
export function propGeo(name) { return (propGeos[name] ||= decodeGeo(PROPS[name].g)); }
export const propSize = (name) => PROPS[name].size;

// ---------- hand-made building kit (tools/cut-kit.py; one texture atlas) ----------
const kitGeos = {};
export const KIT_NAMES = Object.keys(KIT);
export function kitGeo(name) { return (kitGeos[name] ||= decodeGeo(KIT[name].g)); }
export const kitSize = (name) => KIT[name].size; // [x (frontage), y (height), z (depth)], door faces -z
export const kitTexture = () => modelTexture('kit.webp');

// ---------- first-person rifle (lazy: ~190 KB of geometry) ----------
let riflePromise = null;
export function loadRifle() {
  riflePromise ||= import('../assets/rifleModel.js').then(({ default: R }) => {
    const parts = {};
    for (const [k, v] of Object.entries(R)) parts[k] = decodeGeo(v.g);
    return parts;
  });
  return riflePromise;
}
