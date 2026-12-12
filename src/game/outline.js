/* Blue "hackable" outline: an inverted hull drawn behind the model. Back faces of a copy of the mesh,
   pushed out along smooth normals in clip space, so the rim is a constant few pixels wide at any range.
   Works for GPU-instanced humanoids (enemies.js Instanced) and plain meshes (crawlers, flyers). */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const outlineUniforms = { uWidth: { value: 0.006 }, uPulse: { value: 1 } };
export const outlineMat = new THREE.MeshBasicMaterial({ color: '#3fa9ff', side: THREE.BackSide, toneMapped: false, fog: false });
outlineMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, outlineUniforms);
  sh.vertexShader = 'uniform float uWidth;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec3 nO = normal;
  #ifdef USE_INSTANCING
    nO = mat3(instanceMatrix) * nO;
  #endif
  vec2 nC = (projectionMatrix * vec4(normalize(normalMatrix * nO), 0.0)).xy;
  gl_Position.xy += normalize(nC + 1e-6) * uWidth * gl_Position.w;`);
  sh.fragmentShader = 'uniform float uPulse;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb *= uPulse;');
};
outlineMat.userData.noHeat = true;

// Smooth-normal copy of a geometry (flat-shaded models would crack open along their edges).
const hulls = new WeakMap();
export function hullGeo(g) {
  if (!hulls.has(g)) {
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', g.attributes.position.clone());
    if (g.index) h.setIndex(g.index.clone());
    const m = mergeVertices(h, 1e-3);
    m.computeVertexNormals();
    hulls.set(g, m);
  }
  return hulls.get(g);
}

// Toggle the outline on a plain mesh hierarchy (built lazily on first use).
export function setMeshOutline(root, on) {
  if (!root) return;
  if (!root.userData.hulls) {
    if (!on) return;
    const src = [];
    root.traverse((o) => { if (o.isMesh && !o.userData.isHull && o.geometry?.attributes.position) src.push(o); });
    root.userData.hulls = src.map((o) => {
      const h = new THREE.Mesh(hullGeo(o.geometry), outlineMat);
      h.userData.isHull = true; h.userData.noHeat = true; h.castShadow = false; h.raycast = () => {};
      o.add(h); return h;
    });
  }
  for (const h of root.userData.hulls) h.visible = on;
}

export function setOutlineWidth(px) { outlineUniforms.uWidth.value = (2 * px) / Math.max(200, innerHeight); }
