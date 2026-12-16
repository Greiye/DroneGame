/* The building pool the grid ward generator picks from: every *.building.json in this folder
   (designed in the BuildingModule, see src/world/grid/prefab.js for the format). Vite bundles them;
   node tools and tests read the same folder with src/world/grid/pool.node.js. Sorted by id, so the
   game and the CI snapshots pick the same building for the same seed. */
import { parseBuildingFile } from '../grid/prefab.js';

const files = import.meta.glob('./*.building.json', { eager: true, import: 'default' });
export const BUILDING_POOL = Object.entries(files)
  .map(([path, json]) => parseBuildingFile(json, { id: path.split('/').pop().replace(/\.building\.json$/, '') }))
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
