/* Procedural low-poly bot models assembled from the chosen parts. Forward is -Z, up is +Y. */
import * as THREE from 'three';
import { resolve } from './parts.js';
import { buildLocoMesh } from './locomeshes.js';
import { buildSparrowFrame } from './sparrowMesh.js';

const matCache = new Map();
const mat = (color, opts = {}) => {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, ...opts }));
  return matCache.get(key);
};
const box = (w, h, d, color, opts) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)); m.castShadow = true; return m; };
const cyl = (rt, rb, h, color, seg = 12, opts) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, opts)); m.castShadow = true; return m; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

export function buildBotMesh(design, opts = {}) {
  const P = resolve(design, { loco: opts.loco });
  const s = P.frame.scale;
  const heavy = P.frame.id === 'frame-heavy';
  const frameCol = heavy ? '#5d6452' : P.frame.cold ? '#4a525c' : P.frame.sealed ? '#2f3b3a' : '#23272e';
  const accent = opts.color || (heavy ? '#d9a21b' : '#ff8a1f');
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(s);
  root.add(body);
  const out = { group: root, body, props: [], wheels: [], spinAxis: 'y', type: P.loco.type, bombs: [] };

  // ---------- locomotion + frame ----------
  let top = 0.06, front = -0.22, bottom = -0.06, half;
  const t = P.loco.type;
  const sparrow = t === 'quad' && P.loco.shape === 'sparrow';
  if (sparrow) {
    ({ half, top, front, bottom } = buildSparrowFrame(body, out, { heavy }));
  } else if (t === 'quad') {
    body.add(box(0.3, heavy ? 0.13 : 0.09, 0.42, frameCol));
    if (heavy) { body.add(at(box(0.34, 0.03, 0.46, '#454b3d'), 0, 0.075, 0)); body.add(at(box(0.36, 0.06, 0.08, '#454b3d'), 0, 0, -0.24)); }
    const arms = [[0.4, -0.4], [-0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]];
    for (const [x, z] of arms) {
      const arm = box(0.05, 0.03, 0.62, frameCol);
      arm.position.set(x / 2, 0, z / 2);
      arm.rotation.y = Math.atan2(x, z);
      body.add(arm);
      body.add(at(cyl(0.045, 0.045, 0.07, '#5a606b'), x, 0.04, z));
      const prop = new THREE.Group();
      prop.position.set(x, 0.085, z);
      prop.add(box(0.48, 0.008, 0.035, '#d6dbe2'));
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.004, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12, depthWrite: false }));
      disc.userData.noHeat = true;
      prop.add(disc);
      body.add(prop);
      out.props.push(prop);
      body.add(at(box(0.03, 0.02, 0.03, z < 0 ? '#3ddc97' : '#ff4d5e', { emissive: z < 0 ? '#3ddc97' : '#ff4d5e', emissiveIntensity: 0.8 }), x, -0.02, z));
    }
    half = new THREE.Vector3(0.44, 0.07, 0.44);
    top = heavy ? 0.07 : 0.05; front = -0.21; bottom = -0.07;
  } else if (t === 'wheels') {
    body.add(at(box(0.5, 0.08, 0.86, '#2b2b2b'), 0, -0.02, 0));
    body.add(at(box(0.56, heavy ? 0.2 : 0.14, 0.7, frameCol), 0, 0.1, 0.02));
    body.add(at(box(0.6, 0.05, 0.2, accent), 0, 0.12, -0.38));
    if (heavy) { body.add(at(box(0.6, 0.18, 0.06, '#454b3d'), 0, 0.08, -0.46)); body.add(at(box(0.04, 0.16, 0.6, '#454b3d'), 0.3, 0.1, 0)); body.add(at(box(0.04, 0.16, 0.6, '#454b3d'), -0.3, 0.1, 0)); }
    body.add(at(box(0.5, 0.03, 0.04, '#111'), 0, 0.26, 0.25));
    const wr = 0.17;
    for (const [x, z] of [[0.36, -0.34], [-0.36, -0.34], [0.36, 0.34], [-0.36, 0.34]]) {
      const w = new THREE.Group();
      const tire = cyl(wr, wr, 0.14, '#141414', 16); tire.rotation.z = Math.PI / 2;
      const hub = box(0.15, wr * 1.2, 0.06, '#c9ced6');
      w.add(tire, hub);
      w.position.set(x, -0.1, z);
      w.userData.base = new THREE.Vector3(x, -0.1, z);
      body.add(w);
      out.wheels.push(w);
    }
    out.wheelRadius = wr * s;
    out.wheelPoints = out.wheels.map((w) => w.userData.base.clone().multiplyScalar(s));
    half = new THREE.Vector3(0.3, 0.12, 0.45);
    top = heavy ? 0.2 : 0.17; front = -0.44; bottom = -0.27;
  } else if (t === 'boat') {
    body.add(at(box(0.62, 0.26, 1.2, '#f2f2f2'), 0, 0, 0.12));
    const bow = box(0.44, 0.26, 0.44, '#f2f2f2'); bow.rotation.y = Math.PI / 4; body.add(at(bow, 0, 0, -0.48));
    body.add(at(box(0.64, 0.06, 1.22, '#1d3557'), 0, -0.11, 0.12));
    body.add(at(box(0.5, 0.04, 0.9, heavy ? '#5d6452' : '#c9a27a'), 0, 0.14, 0.15));
    body.add(at(box(0.16, 0.22, 0.2, '#151515'), 0, 0.04, 0.78));
    const prop = new THREE.Group();
    prop.position.set(0, -0.16, 0.84);
    prop.add(box(0.2, 0.025, 0.02, '#aaa'));
    body.add(prop);
    out.props.push(prop);
    out.spinAxis = 'z';
    out.propPoint = new THREE.Vector3(0, -0.16 * s, 0.84 * s);
    half = new THREE.Vector3(0.32, 0.14, 0.72);
    top = 0.16; front = -0.62; bottom = -0.14;
  } else if (t === 'wing') {
    body.add(box(0.16, 0.16, 1.15, '#f1f3f6'));
    body.add(at(box(0.18, 0.18, 0.18, accent), 0, 0, -0.58));
    body.add(at(box(1.9, 0.035, 0.32, '#f1f3f6'), 0, 0.07, -0.08));
    body.add(at(box(0.3, 0.04, 0.33, accent), 0.82, 0.07, -0.08));
    body.add(at(box(0.3, 0.04, 0.33, accent), -0.82, 0.07, -0.08));
    body.add(at(box(0.62, 0.025, 0.18, '#f1f3f6'), 0, 0.02, 0.52));
    body.add(at(box(0.025, 0.22, 0.2, accent), 0, 0.12, 0.54));
    if (heavy) body.add(at(box(0.2, 0.06, 0.8, '#5d6452'), 0, -0.1, 0));
    const prop = new THREE.Group();
    prop.position.set(0, 0, -0.69);
    prop.add(box(0.5, 0.03, 0.015, '#222'));
    body.add(prop);
    out.props.push(prop);
    out.spinAxis = 'z';
    half = new THREE.Vector3(0.1, 0.09, 0.6);
    out.wingHalf = new THREE.Vector3(0.95, 0.02, 0.16);
    top = 0.09; front = -0.66; bottom = -0.09;
  } else {
    const r = buildLocoMesh(t, { body, out, heavy, frameCol, accent });
    half = r.half; top = r.top; front = r.front; bottom = r.bottom;
  }
  // Transformers carry the folded second locomotion as a visible pod.
  if (P.loco2) body.add(at(box(0.16, 0.05, 0.12, '#7c3aed', { emissive: '#6d28d9', emissiveIntensity: 0.6 }), 0, top + 0.02, -0.06));

  // ---------- battery ----------
  const big = P.battery.capacity >= 20;
  const bat = box(0.14, big ? 0.08 : 0.055, big ? 0.26 : 0.18, big ? '#2563eb' : '#facc15');
  bat.position.set(0, sparrow ? 0.045 : top + (big ? 0.04 : 0.028), sparrow ? 0.12 : 0.06); // Iron Sparrow: tucked into the spine
  bat.userData.heat = 0.85;
  if (sparrow) bat.scale.set(0.55, 0.45, 0.7);
  body.add(bat);

  // ---------- controller antenna ----------
  if (P.controller.fibre) {
    // Fibre: a spool of glass thread instead of an aerial.
    const sp = cyl(0.045, 0.045, 0.05, '#dfe8ef', 14, { metalness: 0.4, roughness: 0.3 }); sp.rotation.z = Math.PI / 2;
    body.add(at(sp, 0, top + 0.04, 0.2));
  }
  if (P.controller.lanternLink) body.add(at(box(0.03, 0.03, 0.03, '#ffb347', { emissive: '#ff9a1f', emissiveIntensity: 1.6 }), -0.08, top + 0.16, 0.16));
  const lr = P.controller.id === 'ctl-lr';
  const antH = lr ? 0.34 : 0.14;
  if (!P.controller.fibre) {
    body.add(at(cyl(0.006, 0.006, antH, '#111', 6), -0.08, top + antH / 2, 0.16));
    body.add(at(cyl(lr ? 0.025 : 0.015, lr ? 0.025 : 0.015, 0.04, lr ? '#ef4444' : '#111', 8), -0.08, top + antH, 0.16));
  }

  // ---------- camera ----------
  const camGroup = new THREE.Group();
  camGroup.position.set(0, t === 'wing' ? 0.1 : top * 0.5, front - 0.02);
  if (P.camera.periscope) {
    // Raised on a telescoping stalk: the body can stay behind cover (or underwater).
    const H = 0.9;
    camGroup.position.set(0, top + H, front * 0.4);
    body.add(at(cyl(0.012, 0.018, H, '#3a3f46', 8), 0, top + H / 2, front * 0.4));
  }
  if (P.camera.sonar) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#0f766e', { emissive: '#14b8a6', emissiveIntensity: 0.5 }));
    dome.rotation.x = Math.PI; body.add(at(dome, 0, bottom, front * 0.5));
  }
  const digital = !P.camera.analog;
  camGroup.add(box(digital ? 0.09 : 0.06, digital ? 0.07 : 0.055, 0.06, '#0d0f12'));
  const lens = cyl(0.018, 0.018, 0.03, '#2d3748', 12, { metalness: 0.8, roughness: 0.2 }); lens.rotation.x = Math.PI / 2; lens.position.z = -0.04;
  camGroup.add(lens);
  if (P.camera.thermal) {
    const tl = cyl(0.016, 0.016, 0.03, '#f97316', 12); tl.rotation.x = Math.PI / 2; tl.position.set(digital ? 0.03 : 0.025, 0, -0.04);
    lens.position.x = digital ? -0.02 : -0.012;
    camGroup.add(tl);
  }
  body.add(camGroup);
  out.camMount = new THREE.Object3D();
  out.camMount.position.set(0, 0, -0.06);
  camGroup.add(out.camMount);

  // ---------- tools ----------
  out.tools = [];
  P.tools.forEach((tool, i) => {
    const side = i === 0 ? 1 : -1;
    const sx = side * (t === 'wing' ? 0.3 : t === 'boat' ? 0.22 : 0.16);
    const g = new THREE.Group();
    const info = { tool, group: g };
    if (tool.kind === 'target') {
      g.add(box(0.05, 0.04, 0.07, '#1f2937'));
      g.add(at(box(0.02, 0.02, 0.01, '#ff2a2a', { emissive: '#ff0000', emissiveIntensity: 2 }), 0, 0, -0.04));
      g.position.set(sx * 0.6, top + 0.02, front + 0.05);
    } else if (tool.kind === 'bomb') {
      g.add(box(0.2, 0.03, 0.22, '#333'));
      for (let b = 0; b < (tool.ammo || 3); b++) {
        const bomb = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), mat('#3f4a2a'));
        bomb.rotation.x = Math.PI / 2;
        bomb.position.set((b - 1) * 0.06, -0.04, 0);
        g.add(bomb);
        out.bombs.push(bomb);
      }
      g.add(at(box(0.04, 0.04, 0.04, '#0d0f12'), 0, -0.03, -0.12));
      g.position.set(0, bottom - 0.02, 0.02);
      out.pipMount = new THREE.Object3D();
      out.pipMount.position.set(0, bottom - 0.08, -0.1);
      body.add(out.pipMount);
    } else if (tool.kind === 'gun') {
      // The Sparrow's crossbows: tiller, steel prod and string; the repeater has a box magazine on top,
      // the heavy a bolt drum under a wider prod.
      const rev = tool.id === 'tool-revolver';
      const span = rev ? 0.3 : 0.22, z = rev ? -0.2 : -0.15;
      g.add(at(box(0.04, 0.04, rev ? 0.32 : 0.26, '#5b3d22'), 0, 0, -0.06));
      g.add(at(box(span, 0.014, 0.02, '#3a3a3a', { metalness: 0.8, roughness: 0.3 }), 0, 0.012, z));
      const str = box(span * 0.95, 0.003, 0.003, '#0d0f12'); g.add(at(str, 0, 0.014, z + 0.05));
      if (rev) { const drum = cyl(0.04, 0.04, 0.05, '#2b2b2b', 8, { metalness: 0.7 }); drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.04, -0.04); g.add(drum); }
      else g.add(at(box(0.03, 0.06, 0.05, '#1b1c1f'), 0, 0.045, -0.02));
      info.muzzle = new THREE.Object3D();
      info.muzzle.position.set(0, 0.015, rev ? -0.31 : -0.23);
      g.add(info.muzzle);
      g.position.set(sx, bottom - 0.03, front + 0.08);
    } else if (tool.kind === 'saw') {
      g.add(box(0.09, 0.09, 0.14, '#f59e0b'));
      const bar = new THREE.Group();
      bar.add(box(0.015, 0.07, 0.5, '#9ca3af', { metalness: 0.7, roughness: 0.3 }));
      bar.add(at(box(0.02, 0.012, 0.5, '#222'), 0, 0.04, 0));
      bar.add(at(box(0.02, 0.012, 0.5, '#222'), 0, -0.04, 0));
      bar.position.z = -0.3;
      g.add(bar);
      info.bar = bar;
      g.position.set(sx * 0.5, bottom - 0.02, front + 0.02);
      info.tip = new THREE.Vector3(sx * 0.5, bottom - 0.02, front - 0.4).multiplyScalar(s);
    } else if (tool.kind === 'rocket') {
      for (let k = 0; k < 4; k++) { const tube = cyl(0.03, 0.03, 0.34, '#4a4f3a', 10); tube.rotation.x = Math.PI / 2; tube.position.set((k % 2 - 0.5) * 0.065, (Math.floor(k / 2) - 0.5) * 0.065, -0.08); g.add(tube); }
      g.add(at(box(0.15, 0.15, 0.06, '#2b2e24'), 0, 0, 0.1));
      info.muzzle = new THREE.Object3D(); info.muzzle.position.set(0, 0, -0.28); g.add(info.muzzle);
      g.position.set(sx, bottom - 0.05, front + 0.12);
    } else if (tool.kind === 'emp') {
      g.add(cyl(0.07, 0.09, 0.08, '#2a2d33', 14));
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 20), mat('#7dd3fc', { emissive: '#38bdf8', emissiveIntensity: 2 }));
      coil.rotation.x = Math.PI / 2; coil.position.y = 0.05; g.add(coil);
      g.position.set(sx * 0.4, top + 0.05, 0.12);
    } else if (tool.kind === 'lasso') {
      const spool = cyl(0.05, 0.05, 0.06, '#d8c38a', 14); spool.rotation.z = Math.PI / 2; g.add(spool);
      g.add(at(box(0.02, 0.06, 0.02, '#555'), 0, -0.05, -0.03));
      g.position.set(sx * 0.7, bottom - 0.04, 0.02);
    } else if (tool.kind === 'lantern') {
      // Folded relay lanterns: a little brass lamp on a tripod each.
      for (let k = 0; k < (tool.ammo || 2); k++) {
        const l = new THREE.Group(); l.position.x = (k - 0.5) * 0.07;
        l.add(cyl(0.022, 0.022, 0.07, '#8a6a2a', 8));
        l.add(at(box(0.03, 0.03, 0.03, '#ffb347', { emissive: '#ff9a1f', emissiveIntensity: 1.2 }), 0, 0.045, 0));
        g.add(l); (info.lamps ||= []).push(l);
      }
      g.position.set(sx * 0.4, bottom - 0.04, 0.06);
    } else if (tool.kind === 'physick') {
      for (let k = 0; k < (tool.ammo || 2); k++) {
        const kit = box(0.08, 0.05, 0.1, '#e9e3d6'); kit.position.x = (k - 0.5) * 0.09;
        kit.add(at(box(0.06, 0.012, 0.02, '#c0392b'), 0, 0.028, 0)); kit.add(at(box(0.02, 0.012, 0.06, '#c0392b'), 0, 0.028, 0));
        g.add(kit); (info.kits ||= []).push(kit);
      }
      g.position.set(sx * 0.3, bottom - 0.04, 0.04);
    } else if (tool.kind === 'grapple') {
      g.add(box(0.04, 0.06, 0.04, '#444'));
      info.claw = new THREE.Group(); info.claw.position.y = -0.06;
      for (let k = 0; k < 3; k++) { const f = box(0.012, 0.07, 0.012, '#aab1ba', { metalness: 0.8 }); f.position.y = -0.03; const p = new THREE.Group(); p.rotation.y = (k * Math.PI * 2) / 3; const q = new THREE.Group(); q.position.x = 0.02; q.rotation.z = 0.5; q.add(f); p.add(q); info.claw.add(p); }
      g.add(info.claw);
      g.position.set(0, bottom - 0.04, 0.1);
    } else if (tool.kind === 'c4') {
      g.add(box(0.2, 0.07, 0.12, '#c8b27a'));
      g.add(at(box(0.21, 0.02, 0.02, '#ef4444'), 0, 0, 0.03));
      g.add(at(box(0.21, 0.02, 0.02, '#3b82f6'), 0, 0, -0.03));
      info.led = box(0.025, 0.02, 0.025, '#ff0000', { emissive: '#ff0000', emissiveIntensity: 2 });
      info.led.position.set(0.06, 0.045, 0);
      g.add(info.led);
      g.position.set(sx * 0.3, top + 0.06, -0.08);
    }
    // Optional FPV camera attachment on the tool.
    if ((design.parts.toolCams || []).includes(tool.id)) {
      const cam = box(0.035, 0.03, 0.04, '#0d0f12');
      cam.position.set(0.04, 0.05, -0.05);
      const lens = cyl(0.01, 0.01, 0.02, '#38bdf8', 8, { emissive: '#0ea5e9', emissiveIntensity: 1 }); lens.rotation.x = Math.PI / 2; lens.position.set(0.04, 0.05, -0.08);
      g.add(cam, lens);
      info.cam = new THREE.Object3D();
      info.cam.position.set(0.04, 0.05, -0.1);
      if (tool.kind === 'bomb') info.cam.rotation.x = -Math.PI / 2;
      g.add(info.cam);
    }
    body.add(g);
    out.tools.push(info);
  });

  // Callout anchors for the builder's annotated view (local to the body; read with getWorldPosition).
  const pin = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); body.add(o); return o; };
  out.anchors = {
    controller: P.controller.fibre ? pin(0, top + 0.04, 0.2) : pin(-0.08, top + antH * 0.85, 0.16),
    frame: pin(half.x * 0.45, 0, half.z * 0.15),
    battery: bat,
    locomotion: out.props[0] || out.wheels[0] || pin(half.x * 0.85, bottom, -half.z * 0.5),
    camera: camGroup,
    tools: out.tools.map((x) => x.group),
  };

  out.half = half.multiplyScalar(s);
  out.bottom = bottom * s;
  if (out.ride) out.ride *= s;
  if (out.halfOffsetZ) out.halfOffsetZ *= s;
  if (out.wingHalf) out.wingHalf.multiplyScalar(s);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return out;
}
