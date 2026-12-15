# The Tether: Field-Blinds, Relay Chains and the Loom

Design concept (author's lore). Implementation status and phases are at the end.

## Premise
Radio attenuates sharply through wet concrete, deep water and dense overgrowth, so Falconers cannot stay high
in the Eyries. The squad descends into the drowned ruins (vine-draped fire escapes, waist-deep channels, or an
armoured Longship) and sets up a hidden **Field-Blind** within a few hundred metres of the objective.
Two-layer loop: physical stealth and fortification for fragile human bodies, plus aggressive, expendable proxy
warfare through the Iron Sparrows.

## 1. Choosing a Roost
Scout on foot first (light carbines, or crossbows for vermin, perched Hornets and silent special bolts; near-useless against heavy Iron Reapers).
- **High-ground ruins** (tower lofts, roof shacks): 2-3 storeys above the floodline; out of reach of
  ground-bound Wardens that cannot climb ladders, but the antenna mast is exposed to aerial patrols.
- **Submerged vaults and culverts**: block thermal and optical scans completely, but telemetry is trapped, so a
  fibre-optic cable has to run outside to a Signal-Lantern buoy.
- **Mobile Longship blinds**: a camouflaged pontoon boat anchored under mangrove roots; relocates fast, but hull
  vibration and outboard heat must be masked.

## 2. Rigging the Blind (30-60 s co-op ritual)
- **Shrouding**: ghillie-shrouds and wet moss netting over windows and doorways. Reapers hunt by infrared and
  movement; unshrouded body heat or generator exhaust draws a patrol.
- **Barricades and chokepoints**: rebar and furniture; **Warden-Bane Stakes** (tripwire arc-mines, acoustic
  decoys) seal stairwells and halls.
- **Familiar rack**: the pack-mule (Sumpter) or Longship carries folded Familiars (Hollow Men, Brachet hounds,
  Iron Sparrows). Unfold them, snap in wind-cells, and set a Signal-Lantern tripod at a window for line of sight.

## 3. Split-Watch
Under the hood, bodies slump blind and deaf except for telemetry alarms.
| Layer | Gameplay |
|---|---|
| Watch-bird | A cheap flyer or wall camera watches the blind; the pilot flicks to it every 10-15 s. |
| Tripwires | An amber strobe and buzzer in every hood HUD gives 5-10 s of warning before a breach. |
| Cold-Drop | A quick-release key rips the hood off: instant first-person control (weapon, EMP flare, drag a teammate). |
| Mimic-Beacons | Planted ~50 m away; fake telemetry chatter baits Reapers into an empty ruin. |

## 4. Compromised Blind
HUD static and a proximity claxon (**PHYSICAL PROXIMITY BREACH**); pull off the hood in a dark, smoky room as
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
- **Counter-intrusion**: Briars patrol deep zones (the Under-Forge, and the Dead Grid in the Loom); a trace
  leads back toward the blind, so the Weaver must sever the link or defend the terminal.
- **Watch role**: from the wireframe the Weaver often sees a Warden climbing the stairs first, and can slam a
  real security door shut.

### The Loom's look (art direction)
Reference: `ref/loom-pointcloud.png`. **A point cloud, not a wireframe.** The drowned city is a haze of cold
cyan-blue dust.
- **Shapes:** points gather densest on edges and corners and thin out across flat walls, so the architecture reads
  as ghostly silhouettes.
- **Depth:** points fade into black with distance; there is no sky, just void.
- **Colour code:**
  - Host machines and their wiring: **ember red** (the same red as their Ember sight).
  - Falconers and Familiars: **amber**.
  - Live Crown-Web nodes (cameras, junctions, doors, speakers): bright **cyan sparks** you can fly to.
  - Briars: jagged **black-red shards** that eat the points around them.
- **Signal artefacts:** vertical light-streak tears, a slow upward drift of loose points, flicker and chromatic
  smear when a Briar is near or the trace is rising.
- **Sound:** muffled; the real world comes through only as low hum and the squad's voices.
- **Build note:** sample points across the city's merged geometry once at build time (weighted to edges), draw them
  as additive GL points with depth fade, and use a separate red point layer for machine bodies. It runs as a camera
  mode, so the Loom never needs its own level.

### The Loom-Weaver's craft
**Names and ranks.** **Loom-Weaver** is the formal title and **Spinner** is squad slang. Ranks follow the cloth
trade: **Carder → Spinner → Weaver → Master of the Loom**; each rank unlocks a tier of Hexes.

**The Loom shows only what has power or senses.** There is no free wallhack:
- unpowered districts are black void;
- machines show only near live cameras or wiring, or when they **Song** (a red flash);
- quenching a Demon Forge darkens the Loom around it, so the Weaver and the strikers argue about targets.

**Moving through the Loom.**
- Fast along conduits and cables, slow drift through open void; the wiring is the road map.
- Water carries current, so the Sunken Keeps are fast for a Weaver.
- The Weaver needs a **live junction** at the blind, so the Weaver chooses the Roost: high perches rarely have
  one, while vaults and culverts do.

**Costs.**
- **Thread** is a refilling pool that pays for Hexes.
- **Trace** builds with every Hex. As it rises, Briars grow along the wires toward you; past a threshold the
  Host sends a Fetch, then an Iron Reaper, to the physical blind.
- **Cutting the thread**: sever the wire behind you to stop the Briars, which also cuts your route.

**Hexes by school.**
| School | Hexes |
|---|---|
| **Eye** | camera-hop; borrow a dormant Familiar's optics; tap a machine's Song to see what it sees for a few seconds |
| **Path** | doors, fire escapes, bollards; **pumps flood or drain a channel** (opens Familiar routes, strands walkers) |
| **Harm** | Arc-Surge through water; overload Perches and transformers |
| **Guile** | Lure / False Ping (speakers, car alarms); fake Familiar signals that pull signal-hunters away |
| **Veil** | optic scramble (5 s); **Song-break** cuts machine-to-machine sharing; mute the Margrave |
| **Wire-relay** | carry a Falconer's tether through Crown-Web cable to extend range past walls; leaves signal-scent on the wire for Fetches |

**Hollowing (forbidden).** Ride a machine directly, e.g. puppet a Testudo for 10 s. Lore (why it is a sin, the
Fetches, the Unbound): see LORE.md. It is a moral line players choose to cross, not a stat bonus. Costs:
- **Trace spike**: the trace meter jumps the moment you ride a machine.
- **The ward adapts**: the Host learns your patterns (hooks into adaptive spawning).
- **Briars follow you** between wards: the door stays open.
- **Standing drops** with the squad and the Eyrie.
- **Hollow-taint** at high use: you start to hear the Song (brief flashes of machine positions). Useful, so it is
  tempting, and it is the slide toward becoming what you hunt.

**Decks.**
- **Spindle**: large thread pool, slow flight.
- **Shuttle**: fast flight, small thread pool.
- **Distaff**: absorbs trace; the stealth deck.

**Co-op.** The Weaver is overwatch: marks show in every Falconer's hood. From the Loom they are usually first to
see a Warden on the stairs, and can slam a real door shut. In the squad's split watch they guard the bodies.

**Solo.** The Loom is a mode, not a fifth body: run the Loom or fly a Familiar, not both. Switching takes about 2 s
of hood transition, so Hexes cannot be chained into Familiar kills for free.

**The Dead Grid.** An optional deep dive from a junction near a forge.
- *Reward*: knowledge (every forge in the ward, the Margrave's route, sealed-vault codes).
- *Risk*: Briars at full strength; being caught there trips the body-hunters' trace at once.

**The machine side's mirror: the Briarwright.** The Revenant's hacker lays Briars along the wiring and traps
junctions: hacker against hacker in the Loom.

**How it fits the game now.** The current hack deck becomes the **pocket loom** (short-range Hexes used in
person); the full Loom needs a junction. Cunning-men (NPC hackers) and the machine hacker robots become lesser
Weavers and Briarwrights.

---
## Canon fixes (adopted)
See LORE.md, "The Tether": the Vow (the Host is autonomous, humans tethered by oath), the last mile (relay lag),
no long cables, the Crown-Web is mostly dead and revived only in pockets, and Eyries are expensive to take (a raid about every five years).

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
- **T1 Tether physics** (done, `src/bots/tether.js`): signal attenuation by raycast through concrete, water and canopy (per-material loss);
  altitude and line-of-sight bonus.
- **T2 Signal-Lanterns** (done in part: lanterns relay the tether and machines now hunt and shoot them out, 30 hp; buoys done: a lantern set down on flood water becomes a tarred drum buoy that rides the surface, 45 hp; fibre done: vaults smother radio (+240 m loss barred, +70 open) unless a Fibre spool kit item or a lantern sits within 4 m of the duct): placeable repeaters and buoys forming a chain back to the body; machines can find and
  destroy them. Fibre cable for vaults.
- **T3 Field-Blinds** (MVP done, `src/game/blinds.js`: hold Interact 4 s to rig shroud + 4 stakes; shroud ×0.3 visibility, ×0.4 noise; roost choice done (overhead cover and walls within 4 m set the shroud: vis ×0.15–0.4, graded Good/Fair/Poor in the prompt); generator heat done (a Sparrow charging off the body under the shroud: vis ×1.8, +14 m noise); barricades done: under your own shroud hold Interact 2.5 s to raise a door-table-rebar barricade where you look, 2 scrap, 2 per blind; blocks shots and machine paths (nav costs restored when it goes); a blast of 40+ throws it down; struck with the blind): claimable roost spots; a rigging ritual (shroud, barricade, rack); heat and visibility
  model for bodies under the hood; generator heat.
- **T4 Split-Watch** (claxon done: a machine crossing the stake ring triggers PROXIMITY BREACH in the hood; goggles toggle is the Cold-Drop; Mimic-Beacon done as a kit item (K): 30 s false carrier, hunters without sight go to it, link traces resolve to it; Sentry-Sparrow done: a parked, unpiloted armed Sparrow fires on machines within 40 m of it or 45 m of the operator, wide spread, O toggles): Sentry-Sparrow / guard-body order, tripwires and HUD claxon, Cold-Drop key, Mimic-Beacons.
- **T5 Breach** (done: the claxon; the blind's smoke charge fills the room on the first breach; stake arc-charges stun the first machine through each, once; rappel escape is the Grapnel zipline out of a window; autopilot cover is the Sentry-Sparrow): claxon, smoke, doorway arc-mines, rappel escape, autopilot cover.
- **T6 Loom-Weaver** (first cut done, `src/game/loom.js`: 6–10 Crown-Web junction boxes per ward on building faces; hold Interact with the slate to plug in; point-cloud Loom (cyan dust weighted to edges, depth fade, black void; nodes cyan, machines ember only near live nodes or hunting, Falconers amber); fly 120 m from the junction, faster near nodes; Hexes at junctions and payphone speakers: Lure, Scramble (5 s optic static), Arc-Surge (14 m in water, 6 m dry); Thread pool; Loom Trace grows Briars, at 100 a Fetch is sent to the body; G cuts the thread and burns the junction; being hit unplugs you. Extras done: 4–8 CCTV domes per ward, the Eye Hex looks through one (greyscale feed, pan ±80°, Thread drains 3/s, machines in view are marked 20 s); the Sluice Hex pumps flooded halls within 45 m dry for 90 s; Weaver ranks Carder → Spinner (5 casts: Scramble, Eye) → Weaver (15: Arc-Surge, Sluice) → Master of the Loom (40: Thread ×1.5, Hexes −20%), kept per device; key 4 toggles Eye/Sluice): wireframe Loom view, camera nodes, Hexes tied to world objects (doors, junctions, alarms),
  Briars trace.
- **T7 Longships** (done with the water plan: two Longships per ward, driver + passenger): depends on the water plan (W1-W3).
- **T8 Naming pass** (done: locomotion parts carry their Familiar names from LORE.md, "Kestrel · open quad" etc.; toasts and the scoreboard say Familiar; machine names were already set): drone classes and machine names; see the open questions below.

**Naming**: settled in LORE.md (Familiars, Sumpter, Perch, ward types, death and casting rules). T8 applies it to the game's UI.
