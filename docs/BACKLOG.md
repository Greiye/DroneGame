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

## Investigations
- **Freeze after ~20 min play** — loop now survives exceptions (`simStep`/render try/catch) and logs to the pause-menu error box; geometry leak fixed. Need the error box contents from a freeze to find the root cause.
