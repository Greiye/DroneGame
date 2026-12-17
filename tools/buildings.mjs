/* Building files: check them, wrap a BuildingModule save as one, or make the starter set.

   node tools/buildings.mjs                         list src/world/buildings/*.building.json with footprint, floors, boxes
   node tools/buildings.mjs --wrap save.json --name "Gatehouse" --districts market,ruined --front -z
                                                    wrap a BuildWorld save (localStorage 'build-world' JSON) as a building file
   node tools/buildings.mjs --starter <path-to-BuildingModule>
                                                    regenerate the starter set from the BuildingModule's own generator */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseBuildingFile, wrapBuildWorld } from '../src/world/grid/prefab.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/world/buildings');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

if (arg('--wrap')) {
  const save = JSON.parse(fs.readFileSync(arg('--wrap'), 'utf8'));
  const name = arg('--name') || path.basename(arg('--wrap'), '.json');
  const file = wrapBuildWorld(save, { name, districts: arg('--districts')?.split(','), front: arg('--front') || '-z' });
  const p = parseBuildingFile(file); // throws if it does not load
  const out = path.join(DIR, `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.building.json`);
  fs.writeFileSync(out, JSON.stringify(file));
  console.log(`${out}: ${p.tw}x${p.td} tiles, ${p.floors} floors, ${p.boxes.length} boxes`);
} else if (arg('--starter')) {
  const bm = path.resolve(arg('--starter'));
  const { BuildWorld } = await import(pathToFileURL(path.join(bm, 'core/BuildWorld.js')));
  const { planInterior, buildInterior } = await import(pathToFileURL(path.join(bm, 'core/InteriorGen.js')));
  const FRONT = { n: '-z', w: '-x', e: '+x' };
  const starters = [
    { name: 'Burgh tenement', theme: 'tenement', size: [12, 12], floors: 2, seed: 11, districts: ['residential', 'market', 'ruined'] },
    { name: 'Burgh row house', theme: 'tenement', size: [12, 9], floors: 2, seed: 23, districts: ['residential', 'market'] },
    { name: 'Falconer outpost', theme: 'outpost', size: [18, 12], floors: 2, seed: 5, districts: ['downtown', 'industrial', 'residential'] },
    { name: 'Iron Host nest', theme: 'nest', size: [12, 12], floors: 1, seed: 9, districts: ['industrial', 'ruined'] },
  ];
  for (const s of starters) {
    const world = new BuildWorld();
    const plan = planInterior({ seed: s.seed, theme: s.theme, size: s.size, floors: s.floors, site: { x: 0, z: 0 }, ground: 0 });
    buildInterior(world, plan);
    const file = wrapBuildWorld(world.serialize({ terrain: false }), { name: s.name, districts: s.districts, front: FRONT[plan.game.entrance.side] || '-z' });
    const p = parseBuildingFile(file);
    fs.writeFileSync(path.join(DIR, `${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.building.json`), JSON.stringify(file));
    console.log(`${s.name}: ${p.tw}x${p.td} tiles, ${p.floors} floors, ${p.boxes.length} boxes, front ${file.front}`);
  }
  // A four-storey watch house, stacked by hand: stone ground floor, timber above, a parapet roof.
  {
    const world = new BuildWorld(), W = 13, D = 13, H = 5, storeys = 4;
    const y = (f) => f * (H + 1);
    for (let f = 0; f <= storeys; f++) {
      const slab = []; for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) slab.push([x, y(f), z]);
      // a stairwell hole in every floor above the ground, in the north-east corner
      const hole = (x, z) => f > 0 && f < storeys && x >= W - 4 && z >= 1 && z <= 8;
      world.place(slab.filter(([x, , z]) => !hole(x, z)), f === 0 ? 'stone' : f === storeys ? 'core' : 'wood');
      if (f === storeys) break;
      const outer = [];
      for (let k = f === 0 ? 1 : 0; k <= H; k++) {
        for (let x = 0; x < W; x++) outer.push([x, y(f) + k, 0, 0], [x, y(f) + k, D, 0]);
        for (let z = 0; z < D; z++) outer.push([0, y(f) + k, z, 1], [W, y(f) + k, z, 1]);
      }
      world.place(outer, f === 0 ? 'stone' : 'plaster');
      // windows on every storey, a door on the ground floor (south, -z)
      for (const x of [3, 9]) world.carve(world.edgeRun([x, y(f) + 2, D, 0], 2, 2));
      for (const z of [3, 9]) world.carve(world.edgeRun([0, y(f) + 2, z, 1], 2, 2));
      if (f === 0) world.carve(world.edgeRun([6, 1, 0, 0], 2, 4));
      else world.carve(world.edgeRun([6, y(f) + 2, 0, 0], 2, 2));
    }
    const par = []; for (let x = 0; x < W; x++) par.push([x, y(storeys) + 1, 0, 0], [x, y(storeys) + 1, D, 0]);
    for (let z = 0; z < D; z++) par.push([0, y(storeys) + 1, z, 1], [W, y(storeys) + 1, z, 1]);
    world.place(par, 'stone');
    // stairs: one 2 m flight per storey in the stairwell, alternating direction
    for (let f = 0; f < storeys; f++) {
      const x = (W - 2) * 0.5, z0 = 1.5 * 0.5 + 1, up = f % 2 === 0;
      for (let k = 0; k < 2; k++) {
        const pv = world.piecePreview('stairs', 'wood', { x, y: y(f) * 0.5 + 0.5 + k * 1.0 + 0.5, z: up ? z0 + k * 2 + 1 : z0 + (1 - k) * 2 + 1 }, up ? 0 : Math.PI, { snap: false });
        if (pv?.valid) world.placePiece(pv);
      }
    }
    const file = wrapBuildWorld(world.serialize({ terrain: false }), { name: 'Watch house', districts: ['downtown', 'residential', 'ruined', 'market'], front: '-z' });
    const p = parseBuildingFile(file);
    fs.writeFileSync(path.join(DIR, 'watch-house.building.json'), JSON.stringify(file));
    console.log(`Watch house: ${p.tw}x${p.td} tiles, ${p.floors} floors, ${p.boxes.length} boxes, pieces ${p.counts.pieces}`);
  }
} else {
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.building.json')).sort()) {
    const p = parseBuildingFile(fs.readFileSync(path.join(DIR, f), 'utf8'), { id: f });
    console.log(`${f}: "${p.name}" ${p.tw}x${p.td} tiles (${p.w.toFixed(1)} x ${p.d.toFixed(1)} m), ${p.h.toFixed(1)} m, ${p.floors} floors, ${p.boxes.length} boxes, districts ${p.districts?.join('/') || 'any'}`);
  }
}
