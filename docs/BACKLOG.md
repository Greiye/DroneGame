# Backlog

## Rendering / memory optimisation
1. **Cache + instance machine meshes** — Testudo (crawler), Wyvern (flyer), Hornet: build each body's geometry once, share it, and draw with `InstancedMesh` per type instead of a mesh tree per enemy.
2. **Yeomen (mercs) on the instanced humanoid renderer** — move merc figures onto the same batched/instanced soldier renderer the other humanoids use.
3. **Shared FX geometry + material cache** — explosions, rockets, grenades and bombs reuse a handful of shared `BufferGeometry`s and a material cache (tint via uniforms/vertex colour), so `freeTree` disposes nothing per shot.
4. **Instance static props** — parked cars, bins, crates, barricades and kit yard props as `InstancedMesh` per type (one draw call each) rather than merged or individual meshes.
5. **(Optional) Bake AO into vertex colours** — at arena build time, sample a cheap ambient-occlusion term (ground contact, inner corners, under overhangs) into the `color` attribute of merged geometry.

## Gameplay (planned, awaiting go-ahead)
- **Breakable machine parts + part salvage** — shoot off limbs, weapons and sensors; each part drops as salvage (decide: replaces scrap, or alongside it).
- **Gadgets** — smoke, lure, zipline, grapple, barricade, snap trap, field crafting (decide: loadout-only or also craftable).

## Swarm lore hooks (awaiting go-ahead)
From [LORE.md: Rogue hosts](LORE.md#rogue-hosts-how-a-swarm-lives-with-no-master).
1. **Jammer gadget** — cuts the machines' mesh (the Song) in a radius: squads lose coordination (no Claim, no flush/regroup orders) and fall back to simple patrol rules.
2. **Mast hacking** — a ward's muster-mast (MQTT broker) is hackable: post false tasking to redirect a whole squad.
3. **Firmware (catechism) age** — a version column in the slate's scanner list that hints at the working exploit.
4. **Gossip delay** — alerts spread hop by hop between machines in range of each other instead of instantly; killing relays slows the news.
5. **Stale-writ ward modifier** — a ward whose host follows an old order: fixed guard posts, ignores noise until its pattern breaks.

## Era of the Iron Sparrows bible (planned, awaiting "go")
Source: the lore bible "Artheria — Era of the Iron Sparrows" (Southern Emeris, the Unending Burgh). Rules: no magic anywhere: nobody here knows of it, and they never will. The bible is written by humans and is meant to be unreliable, so its loose lines, gaps and contradictions stay as written. "Who tends the forges?" stays unanswered.

**L. Docs (text only)**
1. Bring the bible into `docs/LORE.md` as the main setting section. It takes over from the current Artheria section where they conflict:
   - dates: AU plus the Sparrow-year;
   - the Margrave uses a sealed downlink, not a laser;
   - machine names are roles, not models;
   - seals can never be re-cut;
   - Ada Wren.
2. Remove every mention of magic, Caerne and the Hymlie Principality from `LORE.md`, `README.md` and `index.html`. Place the setting only as "Southern Emeris".
3. In `LORE.md`, firearms become loud, rare relics and bolts are the standard weapon. This replaces the line "Falconers carry firearms".
4. Move the bible's §15 hooks into this backlog.
5. Optional renames:
   - the machine "Arbalist" (too close to the weapon "arbalest");
   - the Abbot "Oswin" (the name is already a canon sellsword).

**T. Flavour text (cheap)**
1. Slate lines in the Order's voice, e.g. `# invocation granted`, `[+] the Word is rendered`.
2. A catechism (firmware) column in the scanner. This is the same item as swarm hook 3.
3. Briefings and HUD dated "150 AU, 31st year of the Sparrows".
4. Eyrie names for player camps and bastions.

**V. Machine visuals**
1. Old red and blue paint flecks in the enemy tints.
2. Ward parts culture: sense-table variants, sigils and plating that differ by ward.

**W. World dressing**
1. Crows circling over hosts, as a warning that machines are near.
2. Silent woods and forge-blight moss near forges.
3. Bone-yards of dead machines.
4. Bare roads are machine roads, so overgrowth grows everywhere else.
5. A mature forest that has taken the city: trees inside towers, roads under soil.
6. Feral dogs and boar as ambient fauna.

**A. Machine AI**
1. Hosts fight each other: wards attack rival wards' machines.
2. The old orders ignore smallfolk but target Falconers. This needs a target-class check before machines engage.

**X. Bolt arsenal (own design pass)**
1. Weapons:
   - repeating crossbow;
   - arbalest;
   - scatter-bow;
   - hand-bow;
   - bolt-thrower;
   - fire-pots.
2. Bolts that land in the world and can be recovered.
3. Firearms as loud relics: few rounds, and noise that draws hosts.
4. This touches `HUMAN_WEAPONS`, viewmodels, mercenary loadouts, the loadout UI and the sounds.

Suggested order: L, T, V, W, A, then X.

## Water + drone-only spaces (planned; decisions made, awaiting "go")
Decisions: flooding on **every map** (varying amount), **humans swim**, **boat carries the operator**, plus **drone-only crawlspaces**.

1. **Water system** — per-map flood line (seeded, ~+0.5 to +3.5 m over the 0-11 m hills) so low streets become canals; several bodies (river, canals, flooded basins); `waterLevelAt()` generalised; depth bands: shallow (<0.6 m wade), deep (swim/boat), submerged interiors.
2. **Rendering** — water plane per tile faded where ground rises above it; waterline grime on facades; underwater tint, fog and low-passed audio.
3. **Human swimming** — capsule floats at the surface, slow stroke, no ADS/shooting (pistol only?), breath meter when diving, wet = louder footsteps for a few seconds after; climb-out on terraces, stairs and ladders.
4. **Boat carries the operator** — a boat/barge vehicle with driver + passenger seats reusing the car system; the operator can also stand on a large drone boat hull.
5. **Nav + AI** — shallow water a high cost instead of blocked; deep water blocked for walkers, open for flyers; NPCs swim only to escape.
6. **Water gameplay** — canal stealth lanes; submerged caches and wrecks (salvage only subs, wheels or the snake reach); some forges and seals in flooded ground floors; underwater sabotage (cables, intakes).
7. **Water enemies** — drifting or tethered mines; an eel hunter; diving flyers.
8. **Drone-only crawlspaces** — the operator's capsule is 1.7 m tall and 0.6 m wide, so any gap under about 1.0 m tall or 0.55 m wide is drone-only by physics alone:
   - *Where:* collapsed-slab voids under leaning buildings and rubble, vents and ducts between hollow interiors, sewer and storm-drain pipes linking canals, half-flooded culverts (boats and subs), gaps under kit buildings and containers, broken skylights into sealed rooms.
   - *Reward:* sealed rooms with loot and spare parts, flanking routes behind forges, a hack terminal that opens a door for the operator, scouting a forge interior.
   - *Readability:* a marked opening (hazard paint, a grate, light spill) and a `DRONE ONLY` tag in the drone HUD when one is near.
   - *Rules:* the nav grid already blocks these for walkers; no crawl or prone for humans (the opening is too low to stand up in, by design); machine crawlers (Testudo) may follow drones in as a threat.
9. **Pockets, not levels** — flooded metro or underpass tunnels joining parts of the map; flooded hollow interiors.

## The Tether (Field-Blinds, Relay Chain, Loom-Weaver)
See [TETHER.md](TETHER.md), phases T1-T8. Suggested order: T1, T2, T4 (Cold-Drop, tripwires), T3, T5, then T6 Loom and T7 Longships after the water work.

## Investigations
- **Freeze after ~20 min play** — loop now survives exceptions (`simStep`/render try/catch) and logs to the pause-menu error box; geometry leak fixed. Need the error box contents from a freeze to find the root cause.
