/* Offline model converter: FBX (assets-src/models) -> small embedded JS modules (src/assets).
   Geometry is baked to metres, re-centred and quantized (int16 positions, int8 normals, uint16 UVs)
   and stored as base64 so the game can build meshes synchronously, with no loaders at runtime.
   Run: node tools/convert-models.mjs   (assets are CC0; see README credits) */
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
globalThis.self = globalThis;
const fs = await import('fs');
const THREE = await import('three');
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
const { mergeGeometries, mergeVertices } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');

const SRC = 'assets-src/models/', OUT = 'src/assets/';
fs.mkdirSync(OUT, { recursive: true });
console.warn = () => {};

function load(name) {
  const buf = fs.readFileSync(SRC + name + '.fbx');
  const g = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  g.updateMatrixWorld(true);
  return g;
}

// World-space copy of a mesh's geometry (skinned meshes in bind pose), with a per-vertex material index.
function worldGeo(mesh) {
  const src = mesh.geometry, n = src.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), mat = new Float32Array(n);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(src.attributes.position, i);
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i, v);
    v.applyMatrix4(mesh.matrixWorld);
    pos.set([v.x, v.y, v.z], i * 3);
    v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm).normalize();
    nor.set([v.x, v.y, v.z], i * 3);
    if (src.attributes.uv) uv.set([src.attributes.uv.getX(i), src.attributes.uv.getY(i)], i * 2);
  }
  const groups = src.groups.length ? src.groups : [{ start: 0, count: src.index ? src.index.count : n, materialIndex: 0 }];
  const mats = [].concat(mesh.material);
  const idx = src.index ? src.index.array : null;
  for (const gr of groups) for (let k = gr.start; k < gr.start + gr.count; k++) mat[idx ? idx[k] : k] = MAT_IDS[mats[gr.materialIndex]?.name] ?? 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('mat', new THREE.BufferAttribute(mat, 1));
  if (idx) g.setIndex(Array.from(idx));
  return g.index ? g.toNonIndexed() : g;
}
let MAT_IDS = {};

const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
// Quantize one geometry. Positions in [-R, R] m -> int16.
function pack(g, R, uvMap = (u, v) => [u, v]) {
  g.deleteAttribute('mat');
  const m = mergeVertices(g, 1e-4);
  const p = m.attributes.position, nrm = m.attributes.normal, uv = m.attributes.uv, n = p.count;
  const P = new Int16Array(n * 3), N = new Int8Array(n * 3), U = new Uint16Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = Math.round((p.array[i * 3 + k] / R) * 32767); N[i * 3 + k] = Math.round(nrm.array[i * 3 + k] * 127); }
    const [u, v] = uvMap(uv.array[i * 2], uv.array[i * 2 + 1], i);
    U[i * 2] = Math.round(Math.min(1, Math.max(0, u)) * 65535); U[i * 2 + 1] = Math.round(Math.min(1, Math.max(0, v)) * 65535);
  }
  const I = n > 65535 ? new Uint32Array(m.index.array) : new Uint16Array(m.index.array);
  return { R, n, p: b64(P), nn: b64(N), uv: b64(U), i: b64(I), i32: n > 65535 };
}

// ---------------------------------------------------------------- soldier
{
  MAT_IDS = { Body_Material: 0, BootAndSkin_Material: 1, Head_Material: 2 };
  const src = load('soldier');
  const bones = {}, meshes = {};
  src.traverse((o) => { if (o.isBone) bones[o.name.replace('mixamorig', '')] = o; if (o.isMesh) meshes[o.name.split('_')[0]] = o; });
  const S = 0.98 / bones.Hips.getWorldPosition(new THREE.Vector3()).y;
  const hips0 = bones.Hips.getWorldPosition(new THREE.Vector3());
  // Model faces +z in an A-pose; the game's figures face -z. Flip 180 deg about y, scale to metres, hips at origin x/z.
  const W = new THREE.Matrix4().makeScale(S, S, S).premultiply(new THREE.Matrix4().makeRotationY(Math.PI));
  const toGame = (v) => { const r = v.clone().sub(new THREE.Vector3(hips0.x, 0, hips0.z)).applyMatrix4(W); return r; };
  const J = (name) => toGame(bones[name].getWorldPosition(new THREE.Vector3()));
  const geoOf = (...names) => mergeGeometries(names.map((nm) => { const g = worldGeo(meshes[nm]); g.translate(-hips0.x, 0, -hips0.z); g.applyMatrix4(W); return g; }));
  const down = new THREE.Vector3(0, -1, 0);
  // Put geometry into a pivot frame: origin at joint, limb segment (a->b) rotated to hang straight down.
  const inFrame = (g, joint, a, b) => {
    g.translate(-joint.x, -joint.y, -joint.z);
    if (a && b) { const q = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), down); g.applyQuaternion(q); }
    return g;
  };
  const hipsJ = J('Hips'), spine = J('Spine'), neck = J('Neck');
  const pivots = {
    pelvis: { at: [0, hipsJ.y, 0], geo: inFrame(geoOf('hips'), hipsJ) },
    chest: { at: spine.clone().sub(hipsJ).toArray(), geo: inFrame(geoOf('body'), spine) },
    head: { at: neck.clone().sub(spine).toArray(), geo: inFrame(geoOf('head'), neck) },
  };
  for (const [side, L, tag] of [[1, 'Right', 'r'], [-1, 'Left', 'l']]) {
    const arm = J(L + 'Arm'), fore = J(L + 'ForeArm'), hand = J(L + 'Hand'), up = J(L + 'UpLeg'), leg = J(L + 'Leg'), foot = J(L + 'Foot');
    pivots['sh' + tag] = { at: arm.clone().sub(spine).toArray(), geo: inFrame(geoOf('armhi' + tag), arm, arm, fore) };
    pivots['el' + tag] = { at: [0, -arm.distanceTo(fore), 0], geo: inFrame(geoOf('armlo' + tag, 'hand' + tag), fore, fore, hand) };
    pivots['hip' + tag] = { at: up.clone().sub(hipsJ).toArray(), geo: inFrame(geoOf('leghi' + tag), up, up, leg) };
    pivots['kn' + tag] = { at: [0, -up.distanceTo(leg), 0], geo: inFrame(geoOf('leglo' + tag, 'foot' + tag), leg, leg, foot) };
  }
  // Atlas (768x512): body 512x512 at (0,0); boots/skin 256 at (512,0); head 256 at (512,256). Image y is top-down.
  const RECT = [[0, 0, 512, 512], [512, 0, 256, 256], [512, 256, 256, 256]];
  const out = {};
  for (const [k, pv] of Object.entries(pivots)) {
    const mat = pv.geo.attributes.mat.array;
    const g = pv.geo;
    // Remap UVs per material into the atlas before welding.
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const [x, y, w, h] = RECT[mat[i]];
      let u = uv.getX(i) % 1, v = uv.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1;
      uv.setXY(i, (x + u * w) / 768, 1 - (y + (1 - v) * h) / 512);
    }
    out[k] = { at: pv.at.map((n) => +n.toFixed(4)), g: pack(g, 1.2) };
  }
  fs.writeFileSync(OUT + 'soldierModel.js', `// Generated by tools/convert-models.mjs from assets-src/models/soldier.fbx (CC0). Do not edit.\nexport default ${JSON.stringify(out)};\n`);
  console.log('soldier', Object.entries(out).map(([k, v]) => `${k}:${v.g.n}`).join(' '), 'scale', S.toFixed(5));
}

// ---------------------------------------------------------------- rifle (first person)
{
  MAT_IDS = {};
  const src = load('rifle');
  const parts = {};
  const box = new THREE.Box3().setFromObject(src), c = box.getCenter(new THREE.Vector3());
  src.traverse((o) => { if (o.isMesh) parts[o.name.replace('Weapon_3_New_', '').replace('Weapon_3_New', 'Body')] = o; });
  // Barrel along the model's longest axis; find it and orient barrel to -z (game forward).
  const s = box.getSize(new THREE.Vector3());
  const out = {};
  for (const [k, m] of Object.entries(parts)) {
    const g = worldGeo(m); g.translate(-c.x, -c.y, -c.z);
    if (s.z >= s.x && s.z >= s.y) {} else if (s.x >= s.y) g.rotateY(Math.PI / 2);
    g.rotateY(Math.PI); // stock was toward -z; barrel now points -z (forward)
    const b = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
    out[k] = { g: pack(g, 0.6), box: [b.min.toArray(), b.max.toArray()].map((a) => a.map((n) => +n.toFixed(3))) };
  }
  fs.writeFileSync(OUT + 'rifleModel.js', `// Generated by tools/convert-models.mjs from assets-src/models/rifle.fbx (CC0). Do not edit.\nexport default ${JSON.stringify(out)};\n`);
  console.log('rifle', Object.entries(out).map(([k, v]) => `${k}:${v.g.n} ${JSON.stringify(v.box)}`).join('\n  '));
}

// ---------------------------------------------------------------- props (palette atlas UVs kept as-is)
{
  MAT_IDS = {};
  const out = {};
  for (const name of ['buildingSmall01', 'door', 'lampPost', 'rubblePile', 'window']) {
    const src = load(name);
    const geos = []; src.traverse((o) => { if (o.isMesh) geos.push(worldGeo(o)); });
    const g = mergeGeometries(geos);
    g.scale(0.01, 0.01, 0.01); // cm -> m
    g.computeBoundingBox();
    const b = g.boundingBox, c = b.getCenter(new THREE.Vector3());
    g.translate(-c.x, -b.min.y, -c.z); // centred, standing on y = 0
    g.computeBoundingBox();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    out[name] = { g: pack(g, Math.max(s.x, s.y, s.z) + 0.01), size: s.toArray().map((n) => +n.toFixed(3)) };
  }
  fs.writeFileSync(OUT + 'propModels.js', `// Generated by tools/convert-models.mjs from assets-src/models/*.fbx (CC0). Do not edit.\nexport default ${JSON.stringify(out)};\n`);
  console.log('props', Object.entries(out).map(([k, v]) => `${k}:${v.g.n} ${v.size}`).join(' | '));
}
