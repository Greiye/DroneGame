/* Flat light ramp: sunlight on every lit material falls in three flat bands (shade, half, full)
   instead of a smooth falloff, so low-poly faces read as clean planes of colour. Patched into
   three.js's shared light chunks once at startup, before any shader compiles (so turning it on or
   off takes a reload). Ambient and sky light are untouched: shadows stay soft and blue. */
import * as THREE from 'three';

const RAMP = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tdotNL = mix( dotNL, smoothstep( 0.0, 0.05, dotNL ) * 0.55 + smoothstep( 0.3, 0.36, dotNL ) * 0.45, 0.85 );';
let done = false;
export function patchFlatLight() {
  if (done) return false;
  const C = THREE.ShaderChunk, from = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
  let n = 0;
  for (const k of ['lights_physical_pars_fragment', 'lights_lambert_pars_fragment']) {
    const s = C[k], i = s.indexOf(from); // the first one is the direct-light term
    if (i < 0) continue;
    C[k] = s.slice(0, i) + RAMP + s.slice(i + from.length);
    n++;
  }
  done = n > 0;
  return done;
}
