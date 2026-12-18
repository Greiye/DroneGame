# Art direction references

| File | Use |
|---|---|
| `ref/drone-callouts.webp` | Bot builder "fitting drawing": light-grey drafting grid, turning 3D model, part labels on thin leader lines (`src/ui/builder.js`). |
| `ref/character-callouts.webp` | Falconer loadout sheet: 3D figure with round magnified insets on head / torso / arms / legs showing armor and smith-grafts (`src/ui/operatorView.js`). |
| `ref/overgrown-train-interior.webp` | Mood: derelict interiors, god rays through broken windows, butterflies and drifting motes. |
| `ref/overgrown-viaduct.webp` | Mood: overgrown rail on a viaduct, reflective standing water, soft overcast light. |
| `ref/overgrown-alley.webp` | Mood: narrow alleys, abandoned cars swallowed by vines, sagging power lines. |

In game:
- Butterflies by day and light motes around the focus (`src/world/ambient.js`).
- `src/world/overgrowth.js`: derelict train cars on a siding between city and park (walk-in, vines, grass, god rays by day),
  power lines along the arterials (leaning poles, downed wires, ivy, vines trailing from spans),
  rain puddles pooled in street dips with cube-camera reflections around the player.

## Golden hour (low-poly, sun-baked)
Techniques taken from the golden-hour desert-ruin look of modern extraction shooters, rebuilt low poly. No assets, names or UI art are borrowed.
- **Two temperatures**: warm key sun low on the horizon, cool blue sky fill, sand-coloured ground bounce (`TIMES.golden`, `src/world/arena.js`).
- **Aerial perspective**: distance fades to a pale warm haze, thick near the ground and thin up high (Sunbaked grade, `src/core/effects.js`).
- **Flat light**: three-band sun ramp (`src/core/flatLight.js`) on flat-shaded primitives.
- **Silhouettes**: busy tower tops, one or two huge landmarks past the walls, rebar and cloth in the foreground.
- **Palette**: sand, terracotta, rust, sun-bleached concrete, dusty olive; one saturated accent kept for the HUD and markers.
