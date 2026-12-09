# The Tether: Field-Blinds, Relay Chains and the Loom

Design concept (author's lore). Implementation status and phases are at the end.

## Premise
Radio attenuates sharply through wet concrete, deep water and dense overgrowth, so Falconers cannot stay high
in the Eyries. The squad descends into the drowned ruins (vine-draped fire escapes, waist-deep channels, or an
armoured Longship) and sets up a hidden **Field-Blind** within a few hundred metres of the objective.
Two-layer loop: physical stealth and fortification for fragile human bodies, plus aggressive, expendable proxy
warfare through the Iron Sparrows.

## 1. Choosing a Roost
Scout on foot first (light carbines or crossbows: fine against strays, near-useless against heavy Iron Reapers).
- **High-ground ruins** (tower lofts, roof shacks): 2-3 storeys above the floodline; out of reach of
  ground-bound Wardens that cannot climb ladders, but the antenna mast is exposed to aerial patrols.
- **Submerged vaults and culverts**: block thermal and optical scans completely, but telemetry is trapped, so a
  fibre-optic cable has to run outside to a Signal-Lantern buoy.
- **Mobile Longship blinds**: a camouflaged pontoon boat anchored under mangrove roots; relocates fast, but hull
  vibration and outboard heat must be masked.

## 2. Rigging the Blind (30-60 s co-op ritual)
- **Shrouding**: Mylar ghillie-tarps and wet moss netting over windows and doorways. Reapers hunt by infrared and
  movement; unshrouded body heat or generator exhaust draws a patrol.
- **Barricades and chokepoints**: rebar and furniture; **Warden-Bane Stakes** (tripwire arc-mines, acoustic
  decoys) seal stairwells and halls.
- **Sparrow rack**: the pack-mule (Tortoise) or Longship carries folded Sparrows (Hollow Men, Brachet hounds,
  True Sparrows). Unfold them, snap in batteries, and set a Signal-Lantern tripod at a window for line of sight.

## 3. Split-Watch
Under the visor, bodies slump blind and deaf except for telemetry alarms.
| Layer | Gameplay |
|---|---|
| Sentry-Sparrow | A cheap True Sparrow or wall camera watches the blind; the pilot flicks to it every 10-15 s. |
| Tripwires | An amber strobe and buzzer in every visor HUD gives 5-10 s of warning before a breach. |
| Cold-Drop | A quick-release key rips the visor off: instant first-person control (weapon, EMP flare, drag a teammate). |
| Mimic-Beacons | Planted ~50 m away; fake telemetry chatter baits Reapers into an empty ruin. |

## 4. Compromised Blind
HUD static and a proximity claxon (**PHYSICAL PROXIMITY BREACH**); pull out of the visor in a dark, smoky room as
claws tear at the barricade. Fighting a Warden toe-to-toe is usually fatal: blow the doorway arc-mines, rappel out
a back window into the water, or run for the fallback Longship while the Sparrows cover on autopilot.

## 5. Relay Chain
To push deeper (the Sunken Keeps, the Whispering Spires, the Under-Forge), haul portable **Signal-Lanterns**
(repeaters) forward, leapfrogging the Field-Blinds as the Sparrows clear the way. Losing a Sparrow costs scrap and
a hot-swap; losing the blind ends the mission in real blood.

## 6. The Loom-Weaver (hacker role)
A **Loom-Weaver** (Cipher-Monk) plugs a cyberdeck into a **Crown-Web** junction inside the blind and sees the
**Loom**: a dark-blue and amber wireframe of the same flooded stage. Teammates show as green silhouettes and
Wardens as jagged red signatures with tracking beams.
Recommended: **hybrid "Spectral Blueprint"**. Fly freely through the wireframe, find camera nodes, and drop into
any feed to cast quickhacks (Hexes).
- **Camera-hopping**: CCTV domes, traffic cams, the optics of dormant Sparrows.
- **Breaching and pathing**: magnetic blast doors, fire escapes, hydraulic bollards for cover, draining bulkheads.
- **Hexes**: *Arc-Surge* (overload a submerged junction under a wading Warden), *Lure / False Ping* (PA speakers,
  car alarms), *Warden Blind / Scramble* (5 s of optic static).
- **Counter-intrusion**: Black-ICE / Digital Wardens patrol deep zones (the Dead Grid, the Deep Foundry); a trace
  leads back toward the blind, so the Weaver must sever the link or defend the terminal.
- **Watch role**: from the wireframe the Weaver often sees a Warden climbing the stairs first, and can slam a
  real security door shut.

---
## Canon fixes (adopted)
See LORE.md, "The Tether": the Vow (the Host is autonomous, humans tethered by oath), the last mile (relay lag),
no long cables, the Crown-Web runs on stolen heart-forge power, and Eyries are raided about every five years.

## Implementation map
**Already in the game**
- Signal range measured from the operator's body.
- The body stays exposed while the hood is up, with an under-attack cue and a picture-in-picture view.
- Counter-drone signal trace.
- Carry 2 Sparrows plus spare parts; a lost Sparrow costs scrap.
- The operator going down ends the mission.
- Witch-static range penalty.
- The hacking slate (radar, machine list, packet capture), with a flying Sparrow relaying the hack link.
- Bodycam free aim; ladders, climbing and vines.

**Phases**
- **T1 Tether physics**: signal attenuation by raycast through concrete, water and canopy (per-material loss);
  altitude and line-of-sight bonus.
- **T2 Signal-Lanterns**: placeable repeaters and buoys forming a chain back to the body; machines can find and
  destroy them. Fibre cable for vaults.
- **T3 Field-Blinds**: claimable roost spots; a rigging ritual (shroud, barricade, rack); heat and visibility
  model for bodies under the visor; generator heat.
- **T4 Split-Watch**: Sentry-Sparrow / guard-body order, tripwires and HUD claxon, Cold-Drop key, Mimic-Beacons.
- **T5 Breach**: claxon, smoke, doorway arc-mines, rappel escape, autopilot cover.
- **T6 Loom-Weaver**: wireframe Loom view, camera nodes, Hexes tied to world objects (doors, junctions, alarms),
  Black-ICE trace.
- **T7 Longships**: depends on the water plan (W1-W3).
- **T8 Naming pass**: drone classes and machine names; see the open questions below.

**Open naming questions**
1. Do Hollow Man, Brachet, Tortoise and True Sparrow replace Sparrow, Swift, Cart and Weaver?
2. Tortoise (drone) vs Testudo (machine crawler): rename one.
3. Eyrie as the high keep: rename the rooftop pad (e.g. Perch)?
4. Wardens and Iron Reapers: new machines, or names for Ironclad and Reaver?
