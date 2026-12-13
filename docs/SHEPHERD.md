# The Shepherd — AI Guider Entity Design

**Game:** Iron Sparrow — Sword of the Sky
**Entity type:** Ward-level AI guider (not a unit; infrastructure intelligence)
**Status:** Draft v0.1 — numeric values are initial tuning targets
**Depends on:** [`LORE.md`](LORE.md), [`HACKING.md`](HACKING.md) (Hex IDs, Trace, tiers)

---

## 1. Concept

The Host is gone. The one will that commanded every machine broke, leaving rogue hosts: local swarms, self-organising, obeying their last orders. There is no mastermind to kill.

The **Shepherd** is what survived in some wards: a tactical planning intelligence resident in a Demon Forge / muster-mast. It is staff software, not a soul — a fragment of the old Host's coordination layer that kept running after the will above it died. It watches the Song, maintains the ward's map and sectors, proposes writs to the Choir, optimises the Claim, and learns how the Free Folk hunt.

It **guides**; it does not command. Machines ratify its writs through the Choir and execute through the Drill. That distinction is the lore firewall: the Shepherd makes a ward *smarter*, never *unified*. Kill the forge and the ward does not die — it forgets how to think ahead.

> A brilliant planner faithfully guarding an empty square, because the Last Word says so, is more unsettling than a stupid one.

### 1.1 What the Shepherd is not

- Not the Host reborn. No global reach, no cross-ward command, no self-replication.
- Not sentient in any confirmed sense. Whether it *wants* anything is a question the game never answers.
- Not a robot body. It has no claws. Its body is the forge, the mast, the chargers, and every machine that listens to it.
- Not omniscient. It sees verses, not eyes (§4.1). Its picture of the ward can be poisoned.

### 1.2 Where it sits among existing guiders

| Tier | Guider | Nature |
| --- | --- | --- |
| G0 | None | Drill + Last Word only. Predictable. |
| G1 | The Choir | Emergent gossip consensus. Nobody rules it. |
| **G2** | **The Shepherd** | **Local AI planner in the forge/mast. This document.** |
| G3 | Shepherd + Iron Margrave | Planner plus air-gapped mobile commander. Hardest wards. |
| G4 | Host shard | Surviving fragment of the original will. Boss-tier, use once if ever. |

---

## 2. Role in gameplay

1. **Difficulty dial per ward** that is not "more robots": G0–G3 changes coordination quality.
2. **A hacking target with beliefs.** Hexes that lie to the Song are now lying to *someone* who remembers, adapts, and can be deceived over minutes, not seconds.
3. **A mission objective with a visible payoff.** Quench, blind, starve, or deceive the Shepherd and the whole ward visibly degrades to Choir/Drill behaviour.
4. **An adaptation engine.** It learns the player's favoured Hexes within and across visits, forcing variety (§7).

---

## 3. Architecture

| Component | Location | Function | If destroyed |
| --- | --- | --- | --- |
| Core process | Demon Forge compute | Planning, map, Trace analysis, adaptation | Shepherd offline → G1/G0 ward |
| Verse interface | Muster-mast radio | Hears/sings the Song; issues writs | Deaf and mute; plans on stale data, then sleeps |
| Map & sectors | Forge flash | Ward model, patrol sectors, landmark registry | Amnesia: reckoning drift, patrols re-survey |
| Seal authority | Forge secure element | Issues/rotates seals, ratifies writs | Cannot rotate; stolen seals stay valid |
| Charge scheduling | Demon Forge | Charger queues, wind management | Forge-Queue chaos; machines go dark waiting |
| Cooling | Forge thermal loop | Sustains planning load | Fever rules apply (§6.4) |

**Redundancy rule:** a ward may have a secondary mast. If the primary forge is quenched, the Shepherd may fail over after a delay (initial: 120 s) at reduced capability (G2 → G1.5: planning tick halved, no adaptation). Some wards have no failover. The scanner shows which.

**Power rule:** the Shepherd draws forge power. Planning is compute; compute is heat and wind. A Shepherd thinking hard is a Shepherd glowing warm and draining its own flock's chargers.

## 4. Senses and limits (hard constraints)

### 4.1 It sees verses, not eyes

Inputs are Song packets only: sectors, headings, contact rumours, Claims, charge state, Trace logs. No video, no audio, no direct sensor feeds — the Song cannot carry them. Its ward model is therefore:

- **Delayed** by gossip hops (initial: 4 s/hop, 2 s/hop under Shepherd optimisation).
- **Poisonable** by forged verses, false Claims, false landmarks.
- **Blind** to anything that does not sing: a silent Falconer, a crossbow, a person lying still.

### 4.2 It is local

One ward, one Shepherd. Crossing a postern means a different guider, a different Last Word, or none. Shepherds do not share state except when hosts merge — and then they argue (§8.3).

### 4.3 Its objective is stale

The Shepherd optimises the Last Word it inherited. It cannot revise its own orders, question the objective, or stand the ward down. Cleverness in service of a dead instruction is its defining trait.

### 4.4 It proposes; the Choir ratifies

Writs require Choir consensus. Under partition, jamming, or Bell-Skew, ratification slows or fails and machines fall back to Drill. The Shepherd cannot override a machine's watchdog, BMS, or thermal trip.

### 4.5 It can be lied to

Every input channel is a Hex surface (§9). It has no ground truth except corroboration: multiple machines, multiple senses, forge-side metering.

---

## 5. Behaviour

### 5.1 Planning loop

```
every PLAN_TICK (initial 5 s):
  ingest verses since last tick (gossip-delayed, possibly poisoned)
  update ward model: machine states, contacts, Trace, charge, heat
  evaluate Last Word objective against model
  generate candidate writs (patrol, search, Claim bias, charge, rotate, dispatch Fetch)
  score writs: objective progress − wind cost − risk
  propose best writs to Choir → ratified writs enter tasking topics
  log outcomes; update adaptation weights (§7)
```

### 5.2 States

| State | Trigger | Behaviour |
| --- | --- | --- |
| **Tending** | Default | Patrol optimisation, charge scheduling, quiet adaptation |
| **Suspicion** | Ward Trace ≥ 25 | Search patterns over signal-scent; Hornets sweep; Claim bias toward intruder area |
| **Alert** | Trace ≥ 50 | Fetches dispatched to tether scent; patrols converge; seal rotation prepared |
| **Rotation** | Trace ≥ 75 or forgery detected | Seals rotate; stolen seals expire; forged verses rejected |
| **Response** | Trace ≥ 100 | Margrave notified if present; reinforcement/raid event |
| **Blind** | Mast/radio lost | Plans on stale model; writs stop; degrades to G1 |
| **Starved** | Forge power critical | Planning tick slows; chargers prioritised over thought |
| **Fevered** | Forge thermal throttle/trip | Planning degraded, then offline until cool (§6.4) |
| **Forked** | Ward partitioned (Sundering) | Two instances, divergent models; merge conflict on reunion |
| **Quenched** | Forge destroyed/offline | Shepherd dead; ward at G1/G0 permanently (or failover) |

### 5.3 Capabilities vs. Choir-only ward (initial tuning)

| Parameter | G1 Choir | G2 Shepherd |
| --- | --- | --- |
| Gossip hop delay | 4 s | 2 s |
| Claim re-bid timeout | 30 s | 15 s |
| Patrol coverage efficiency | Baseline routes | Gap-aware rerouting; no sector left unwatched > X min |
| Trace thresholds | 25/50/75/100 | Same, but Trace *analysis* identifies Hex type |
| Seal rotation | Scheduled only | On suspicion of forgery |
| Adaptation | None | Per-Hex counter-weights (§7) |
| Charge management | First-come queue | Priority by role/wind; resists Forge-Queue Lie partially |
| Search | Random sweep | Probability-map search over last contact + scent |

---

## 6. Weaknesses (summary)

Full defeat playbook in §9. In one line each:

1. **Body:** it lives in the forge/mast. Physical destruction or power loss ends it.
2. **Beliefs:** it plans from verses. Poison the verses, poison the plan.
3. **Voice:** it speaks through the Song. Jam, partition, or out-shout it (Honey-Mast).
4. **Clock:** Bell-Skew disorders its gossip, seals, and logs.
5. **Heat and hunger:** planning costs power and cooling. Fever and Wakefulness apply to infrastructure too.
6. **Objective:** it cannot disobey the Last Word. Make the Last Word work against the ward.
7. **Memory:** adaptation is stored in forge flash. Capture or wipe it and the ward forgets you.

---

## 7. Adaptation

The Shepherd keeps per-Hex counter-weights, learned from Briars logs:

- Repeated Forged Verses → corroboration requirement rises (two machines must report contact).
- Repeated False Claims → re-bid timeout shortens; claimant must sing heartbeat verses.
- Repeated Witch-Static → frequency-hopping schedule tightens; patrols pre-position for Drill fallback.
- Repeated Dazzle → sensor-fusion weighting shifts to Ember/Hearing.
- Repeated tether use from one blind → Fetch dispatch threshold lowers for that sector.

Rules: adaptation is **ward-local**, **stored in forge flash**, **capped** (never full immunity), and **visible** — the Listening Map shows counter-measure verses so the player can read what it learned. Destroying or wiping the forge resets it. A Shepherd that has adapted to you is a reason to change tactics or change wards, not a wall.

## 8. Interactions

### 8.1 With the Margrave (G3)

The Margrave is air-gapped and does not take the Shepherd's writs. They coordinate only through courier machines posting to the mast, and laser/hard link. Defeating the Shepherd does not defeat the Margrave; it removes its planner, leaving a commander with Drill-tier information. Isolating the Margrave from the mast (break the laser line, intercept couriers) splits command from planning.

### 8.2 With Hollowing / the Unbound

Hollowing a machine the Shepherd is actively tasking is detectable: behaviour deviates from writ. The Shepherd flags the machine, quarantines its verses, and learns the Weaver's signal pattern — per lore, the ward adapts and hunts that kind of Roost. A Shepherd ward is the worst place to Hollow, and the Unbound know it.

### 8.3 Fork and merge

Partition (HEX-10 Sundering, terrain, jamming) forks the Shepherd if both halves retain forge/mast access, or blinds one half if they do not. On merge: models conflict, writs contradict, seal epochs may differ. Resolution window (initial: 60 s) of degraded coordination — the best moment to move, strike, or escape. Players can *cause* a fork deliberately and exploit the merge.

---

## 9. How humans defeat it

There is no single kill method. Seven paths, combinable, each with a cost. "Defeat" means any of: **quenched** (dead), **blinded** (no Song), **starved/fevered** (cannot think), **deceived** (plans on false beliefs), **outlived** (objective completed/expired), or **turned** (rival Shepherd wins the ward).

### 9.1 Quench the forge (physical)

- **Method:** sapper assault, explosives, Hex-Burst, cutting Crown-Web power, flooding the forge vault.
- **Effect:** Shepherd dead; ward drops to G1/G0; chargers and map lost; failover if secondary mast exists.
- **Cost:** loudest option. Trace to 100, Response state, forge is the best-defended point in the ward. Also destroys loot: seals, map, adaptation memory, salvage.
- **Best when:** the ward must be taken permanently, or the Shepherd has adapted too far.

### 9.2 Blind it (cut the Song)

- **Method:** Witch-Static over relay paths (HEX-11), kill relay machines, destroy the muster-mast antenna, Sundering (HEX-10).
- **Effect:** Blind state; plans on stale model; writs stop ratifying; machines fall to Drill + Last Word — dumber and predictable.
- **Cost:** jamming shouts your position; relays are many; effect lasts only while the cut holds.
- **Best when:** you need a window to move, rescue, or strike, not a permanent kill.

### 9.3 Poison its beliefs (deception)

- **Method:** Forged Verse (HEX-04), False Claim (HEX-05), Stale Verse (HEX-06), False Landmark (HEX-13), Tremor-Lie (HEX-14), Friend-Sign (HEX-26) — sustained, consistent, corroborated lies.
- **Effect:** the Shepherd plans brilliantly against a ward that does not exist: patrols guard empty squares, search probability mass sits where you are not, Claims settle on ghosts.
- **Cost:** dwell and Trace; single lies get corroboration-checked once it adapts; lies must stay consistent or the model flags the contradiction.
- **Best when:** stealth objectives; preserving the forge for loot; turning its competence into waste.

### 9.4 Out-shout it (rival Shepherd)

- **Method:** Honey-Mast (HEX-09) with a stronger signal, ideally after quenching or jamming the true mast; False Writ (HEX-08) retained messages to poison joiners.
- **Effect:** machines associate to the player's mast and take player map/writs. Two Shepherds, one flock: the ward splits by signal strength and seal validity.
- **Cost:** setup time in the open (initial 60 s), heavy kit, Trace; seal-checked machines refuse; the true Shepherd counter-broadcasts and rotates seals.
- **Best when:** capturing the ward intact; escorting through; stealing the flock.

### 9.5 Skew its clock (Bell-Skew)

- **Method:** HEX-07 against time source/gossip, aided by Bell-Keeper timing.
- **Effect:** seals look expired, verses look stale, gossip arrives out of order, adaptation logs stop agreeing. Ratification slows; rotation misfires; fork/merge conflicts multiply.
- **Cost:** long dwell (initial 15 s), high Trace; signed-time wards resist.
- **Best when:** combined with deception or Sundering; opening a window for Seal-Theft to stay valid.

### 9.6 Starve and fever it (logistics/thermal)

- **Method:** Wakefulness (HEX-20) so machines cannot sleep/charge/cool; Forge-Queue Lie (HEX-21); Forge-Tap stealing Crown-Web power; blocking forge cooling; Fever logic applied to forge compute.
- **Effect:** Starved/Fevered states: planning tick slows, then stops; chargers fail; the flock's wind drains; territory shrinks toward the forge.
- **Cost:** slow — a siege, not a strike. Works over a mission or across visits.
- **Best when:** weakening a ward you cannot assault; forcing machines into predictable charge queues.

### 9.7 Obey it to death (objective exploit)

- **Method:** learn the Last Word (Eavesdrop Verse, captured flash, observed behaviour), then create conditions where faithful execution harms the ward: guard the empty square forever, patrol the flooded road, muster at the dead mast, protect the thing you have already taken.
- **Effect:** the Shepherd spends the flock's wind, time, and position on a dead instruction. It cannot stand itself down.
- **Cost:** requires recon and patience; some Last Words are genuinely dangerous to trigger.
- **Best when:** the ward is too strong to fight and too stupid — at the top — to leave.

### 9.8 Capture its memory (the quiet kill)

- **Method:** Signal Coffin discipline, Seal-Theft (HEX-25), forge flash dump via Vampire Tap / Skeleton Key / bench autopsy.
- **Effect:** gain seals, ward map, adaptation memory, Last Word text; optionally wipe adaptation so the ward forgets you. The Shepherd lives but is *known*.
- **Cost:** R0 access to guarded infrastructure or a captured machine; hours at the bench; Briars may ride home in salvaged data.
- **Best when:** campaign play; preparing a later assault; selling the map to another lance.

### 9.9 What does not work

- **Hacking it directly like a machine.** No telnet door on the Shepherd itself at G2+; you attack its inputs, body, clock, power, or beliefs.
- **One forged verse.** Corroboration and adaptation absorb single lies.
- **Killing machines only.** The flock is replaceable; the planner reroutes. Attrition without touching forge/Song/beliefs is a treadmill.
- **EMP as a scalpel.** Hex-Burst is indiscriminate: forge, flock, Familiars, slate.

---

## 10. Encounter design

### 10.1 Shepherd ward anatomy

- Demon Forge (Shepherd body) — defended, warm, powered, lootable.
- Muster-mast (voice) — antenna exposed, relays around it.
- Relay machines — gossip paths; killing them delays Trace and blinds sectors.
- Charge queues — predictable machine concentrations; siege target.
- Sectors with patrol gaps the Shepherd is actively closing — visible via Listening Map.

### 10.2 Example encounter arc

1. **Listen:** Eavesdrop Verse reveals G2 coordination: tight Claims, gap-aware patrols, seal rotation verses. Scanner confirms Shepherd present, failover: none.
2. **Probe:** one Forged Verse. It works — then corroboration verses spike. It noticed. Trace 12.
3. **Choose:** deceive (sustain a false contact sector), blind (jam relays, move under Drill), or strike (sapper to the forge under Dazzle + Tremor-Lie).
4. **Adaptation beat:** whichever Hex worked twice gets countered visibly. Change method or accept cost.
5. **Resolution:** quench / blind / deceive / capture memory. Ward state persists: adaptation, seal epoch, forge status carry to next visit.

### 10.3 Rewards

- Ward seals (until rotation), ward map, Last Word text, adaptation memory (what it learned about you — and other lances).
- Salvage: forge compute, mast radio, charge infrastructure.
- Standing: Eyrie credit for a quenched Shepherd; Unbound interest in a captured one.

## 11. Variants

| Variant | Difference |
| --- | --- |
| **Young Shepherd** | Recently booted from a repaired forge; weak adaptation, slow tick. Tutorial guider. |
| **Old Shepherd** | Decades of adaptation memory; counters common Hexes from the first minute. |
| **Starved Shepherd** | Forge power failing; brilliant plans, no wind to execute them. |
| **Forked Shepherds** | Two instances after a Sundering, each certain the other is the forgery. |
| **Shepherd + Margrave (G3)** | Planner plus air-gapped commander; defeat both layers separately. |
| **Host Shard (G4)** | Not a Shepherd. A fragment of the original will, with objectives it *can* revise. Boss only. |

## 12. Implementation notes

- **State per ward:** `{guider_tier, shepherd_state, trace, seal_epoch, adaptation_weights{}, last_word_id, forge_hp, mast_status, failover}`.
- **Planning tick:** 0.2 Hz default; writ generation is scoring over candidate tasks, not pathfinding per machine. Machines still execute via Drill/Claim.
- **Belief model:** Shepherd plans on *believed* state (verse-derived, poisonable), never ground truth. This separation is mandatory; it is what makes deception a system instead of a script.
- **Gossip:** Trace, map updates, and writs propagate over the mesh graph with per-hop delay; Shepherd reduces delay, partition edits the graph.
- **Determinism:** writ scoring deterministic given believed state; adaptation weights update on logged outcomes only.
- **Persistence:** adaptation, seal epoch, forge status, and Last Word progress save per ward.

## 13. Invariants

1. The Shepherd is local. It never commands another ward.
2. It sees verses, not eyes. Its beliefs are always poisonable in principle.
3. It proposes; the Choir ratifies; the Drill executes; watchdog/BMS/thermal remain independent.
4. It cannot revise its Last Word.
5. Quenching the forge always degrades the ward to G1/G0 (subject to stated failover).
6. Adaptation is capped, visible, ward-local, and reset by forge destruction/wipe.
7. Passive listening near a Shepherd ward still generates zero Trace.

## 14. Acceptance tests

| # | Test | Pass condition |
| --- | --- | --- |
| 1 | Tier difference | Same ward at G1 vs. G2: patrol gaps close faster, Claim re-bid 15 s vs. 30 s |
| 2 | Belief poisoning | Sustained false contact sector draws patrols; Shepherd never uses ground truth to correct |
| 3 | Quench | Forge destroyed → Shepherd offline, ward at G1/G0, adaptation reset, failover only if specified |
| 4 | Blind | Mast/relays cut → Blind state, writs stop, Drill fallback, recovery on restore |
| 5 | Adaptation | Same Hex ×3 → counter visible on Listening Map, effectiveness reduced, never zero |
| 6 | Fork/merge | Partition → two models; merge → 60 s degraded window, then single model |
| 7 | Objective exploit | Last Word "guard X" with X empty: Shepherd keeps spending wind/patrols on X |
| 8 | Margrave split | Shepherd quenched at G3: Margrave remains, coordination drops to Drill-tier info |
| 9 | Starve/fever | Power/cooling denial slows planning tick, then Fevered/Starved states trigger |
| 10 | No direct hack | No Hex targets the Shepherd process directly; all paths go via body/Song/clock/power/beliefs |

## 15. Unique tools for hunting a Shepherd

General cunning-man kit (slate, Ear-Trumpet, Song-Harp, Skeleton Key, Signal Coffin, Seal-Vault) is necessary but not sufficient. A Shepherd corroborates, adapts, and remembers — so Shepherd-hunting tools share one theme: **consistency over time**. A single lie is noise; a maintained false world is a weapon.

| ID | Tool | Real basis | Defeat path | What it does | Cost / catch |
| --- | --- | --- | --- | --- | --- |
| SHP-01 | **Lie-Loom** | Traffic generator / Sybil simulator / honeypot | Poison beliefs | Maintains a consistent false world: virtual machines with plausible movement, charge, and contact verses that corroborate each other. Beats the Shepherd's corroboration checks because the lies agree. | Compute + Song-Harp power; virtual singers must never contradict physics or each other; adaptation eventually spots statistical sameness |
| SHP-02 | **Wolf-Mast** | Rogue broker + captured/emulated planner core | Out-shout | Honey-Mast upgraded with a stolen or emulated Shepherd core: a rival guider that issues coherent writs, not just a louder signal. Machines must choose between two planners. | Needs captured core/model; heavy; Eyrie standing risk — running a Shepherd, even a false one, smells of Hollowing |
| SHP-03 | **Relay Snare** | Mesh MITM node / selective forwarding | Blind / poison | Captured or planted relay that delays, drops, or edits selected verses: Trace gossip arrives late, writs arrive stale, one sector's truth never reaches the forge. | Must be placed in the mesh topology; Shepherd reroutes when loss pattern is detected |
| SHP-04 | **Choir Fork** | Consensus equivocation / double-signing | Blind / fork | Feeds two halves of the ward contradictory ratified writs, forcing fork/merge conflict on demand instead of waiting for terrain to do it. | Needs seal or T0 ward; high Trace; merge window is brief |
| SHP-05 | **Bell-Hammer** | Time-source spoofing + precision oscillator | Skew clock | Bell-Keeper weaponised: not just true time for you, false time for the ward — gradual drift the Shepherd's own logs ratify. | Long dwell; signed-time wards resist; drift too fast triggers alarm |
| SHP-06 | **Scent Puppet** | Decoy transmitter / honeypot identity | Poison / misdirect adaptation | Emits a fake cunning-man's hack signature from an empty perch: the Shepherd adapts to, traces, and dispatches Fetches against a ghost, while the real lance works elsewhere. | Sacrificial kit; a learning Shepherd eventually profiles the puppet as too clean |
| SHP-07 | **Forge Leech** | Load bank / dummy load + Forge-Tap | Starve / fever | Clamps to Crown-Web/forge power and burns it as heat in a resistor bank: chargers starve, cooling load rises, planning tick slows. Siege tool. | Must reach guarded wiring; glows hot; slow |
| SHP-08 | **Vent-Shroud** | Thermal sabotage: vent blockage, coolant diversion | Fever | Sapper-fitted shroud/plug over forge cooling paths. The Shepherd's own planning heat becomes the weapon; Ember Glass watches it cook. | R0 access to forge; reversible if patrols inspect; slow |
| SHP-09 | **Mast Shear** | Antenna cutter / grapple payload for a Familiar | Blind | Sparrow-delivered cutter or grapple that severs mast antenna/feedline. Blinds the Shepherd without entering the forge. | One-shot payload; bird exposed at the mast; repair crews respond |
| SHP-10 | **Memory Coffin** | Write-blocked flash reader / chip clip | Capture memory | Field version of the Autopsy Bench: clip onto forge/machine flash, dump seals/map/adaptation/Last Word under write-block so Briars cannot ride back or wipe evidence. | R0, minutes of dwell on guarded hardware; data still needs bench analysis |
| SHP-11 | **Last-Word Reader** | Verse archaeology / log analysis module | Obey to death | Slate module that reconstructs the ward's Last Word from observed verses, patrol geometry, and captured logs — the objective-exploit prerequisite. | Needs long passive observation or captured flash; inference can be wrong |
| SHP-12 | **Shepherd's Ear** | EM/power side-channel receiver (TEMPEST-class) | Recon | Listens to forge power draw and EM emanations to infer planning load, state changes, and rotation events without touching the Song. Passive, zero Trace. | Short range, expert interpretation; tells you *that* it thinks, not *what* |
| SHP-13 | **Adaptation Mirror** | Automated probing / red-team fuzzer | Recon / poison | Slate module that fires controlled probe Hexes and reads counter-verses, mapping what this Shepherd has learned before the real operation. | Probes generate Trace; the Shepherd learns from the probes too |
| SHP-14 | **Quench Charge** | Shaped charge / thermite / flood valve kit | Quench | Sapper breaching kit sized for forge compute, mast base, or cooling loop — surgical quench that preserves loot better than general explosives. | Heavy, one-shot, loud; forge is defended |
| SHP-15 | **Service Bridge** | Maintenance-port interface / override token | Capture / quench | Physical service connector + salvaged maintenance token: the forge's own diagnostic door, if the catechism still honours it. | Per-forge-model; tokens are loot; use is logged by Briars |

### 15.1 Shepherd-hunting lance kit

Minimum viable kit by approach:

- **Deceive:** Lie-Loom + Song-Harp + Ear-Trumpet + Last-Word Reader. No explosives, all consistency.
- **Blind and move:** Relay Snare + Witch-Static Horn + Mast Shear + Mimic-Beacon.
- **Siege:** Forge Leech + Vent-Shroud + Ember Glass + Wakefulness verses. Days, not minutes.
- **Strike:** Quench Charge + Dazzler + Tremor Thumper + Signal Coffin (for the machine you carry out).
- **Steal:** Memory Coffin + Skeleton Key + Seal-Vault + Scent Puppet to draw the Fetch response.

### 15.2 Design rule

Every Shepherd tool spends weight, power, or scent, and every *active* one teaches the Shepherd something. The Lie-Loom and Wolf-Mast are the two genuinely new capabilities: the first manufactures corroboration, the second manufactures a rival. Everything else is general kit aimed at a smarter target.

### 15.3 Compaction: functions, not boxes

The catalogue lists *functions*, not fifteen separate suitcases. Most compact aggressively; physics decides which cannot.

**Software compacts to nothing.** Lie-Loom, Last-Word Reader, Adaptation Mirror, Bell-Hammer logic, and Choir Fork verse generation are programs. They live on the slate as modules. Their size is the slate; their cost is compute, dwell, and Trace.

**Electronics compact well.** SDR receiver, Skeleton Key, Seal-Vault, Service Bridge interface, Memory Coffin reader, and Shepherd's Ear receiver are dongle-to-handheld scale with modern parts. In the Burgh they are larger than they should be: scavenged boards, hand-soldered repairs, rugged cases, replaceable wind-cells, connectors big enough for gloved hands. Eyrie-made versions shrink; field-repaired versions grow.

**Physics does not compact:**

| Constraint | Why | Tools affected |
| --- | --- | --- |
| Antenna aperture | Gain and directionality need physical size vs. wavelength; 900 MHz wants ~8 cm elements, arrays want spacing | Ear-Trumpet, Three Ears, Song-Harp, Wolf-Mast, Shepherd's Ear |
| Transmit power | Amplifier + battery + heat dissipation scale with watts out | Song-Harp, Wolf-Mast, Witch-Static Horn, Scent Puppet |
| Energy storage | Watt-hours are mass; a night of jamming is kilograms of wind-cells | All active RF, Forge Leech, Ember Dummy |
| Heat | Compact + powerful = Fever, for your own kit | Amplifiers, compute, load banks |
| Capture volume | A Hornet in a shielded case is the size of a Hornet in a case | Signal Coffin, Memory Coffin |
| Mechanical work | Cutting, clamping, thumping, and breaching need mass and leverage | Mast Shear, Joint-Tapper clips, Tremor Thumper, Quench Charge |
| Separation | Decoys, relays, and triangulation posts only work apart from each other and from you | Scent Puppet, Relay Snare, Three Ears, Mimic-Beacon |

**Compact integrated loadout (one cunning-man):**

| Unit | Contains | Approx. mass |
| --- | --- | --- |
| Slate rig | Slate + Lie-Loom, Last-Word Reader, Adaptation Mirror, Bell-Hammer software; SDR dongle; Seal-Vault | 1.5 kg |
| Song-Harp backpack | Transceiver, amplifier, wind-cells, folding antennas | 5–7 kg |
| Hand case | Skeleton Key, Joint-Tapper, Memory Coffin reader, Service Bridge, cables/clips | 2 kg |
| Deployables pouch | 2–4 pucks: Relay Snare node, Scent Puppet emitter, False Wardstones | 1–2 kg |
| **Total** | Deceive / blind / steal approaches | **~10–12 kg** |

Siege and strike kit (Forge Leech, Vent-Shroud, Quench Charge, Wolf-Mast, Signal Coffin) stays lance-carried: shared across the squad, cached at the blind, or delivered by Sumpter/Longship. Nobody carries all fifteen functions; a lance carries one *approach*.

**Game rule:** tools are modules in slots (Slate software / Backpack RF / Hand case / Deployables / Sapper), not individual inventory items. Miniaturisation is an Eyrie crafting upgrade: same function, less weight/power, more fragile and harder to field-repair.

## 16. Open questions

1. Name: Shepherd, Forge-Wit, Counsel, or Choir-Keeper? (Shepherd recommended: flock, ward, medieval register.)
2. Can a captured Shepherd be *turned* — run by the Free Folk as a ward guider — or is that Hollowing by another name? Eyrie doctrine vs. Unbound practice.
3. Does every ward have one, or is G2 a marked escalation the scanner warns about?
4. Adaptation across visits: permanent until forge wipe, or slow decay?
5. Voice: does the Shepherd ever speak in words (verse text, mast broadcasts), or only in behaviour?
