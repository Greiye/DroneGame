/* The building-file pool for Node (tests, tools). The game loads the same folder through Vite. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBuildingFile } from './prefab.js';

export const BUILDINGS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../buildings');
export function loadPool(dir = BUILDINGS_DIR) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.building.json')).sort()
    .map((f) => parseBuildingFile(fs.readFileSync(path.join(dir, f), 'utf8'), { id: f.replace(/\.building\.json$/, '') }));
}
