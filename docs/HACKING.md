# Iron Sparrow — Hacking System Design

**Document type:** Game design specification
**System:** Cunning-man hacking (Hexes), Falconer counter-hacking, hacker tools
**Status:** Draft v0.1 — all numeric values are initial tuning targets, not final balance
**Depends on:** [`LORE.md`](LORE.md) (Song, verses, Claim, Choir, catechism, seals, Last Word, the Vow)

---

## 1. Purpose

Define a hacking system grounded in real cybersecurity and embedded-systems behaviour, playable as a tactical layer over the drone/stealth game. The player listens to machine networks, lies to them in their own protocol grammar, and pays for every lie in **range, dwell time, and trace**.

### 1.1 Design pillars

1. **Real constraints, readable rules.** Bandwidth, heat, authentication, and independent safety hardware behave as they do in reality, simplified into meters the player can read.
2. **No magic button.** Every Hex has a prerequisite, a range band, a dwell time, and a detection cost. Sealed machines cannot be hacked from nothing.
3. **Information before control.** Passive listening is free and safe; control is expensive and loud. The intended play pattern is recon → plan → one decisive lie → leave.
4. **The ward reacts.** Detection is not a binary alarm. Trace gossips machine-to-machine, so the player can outrun, delay, or misdirect the ward's knowledge.
5. **The Vow constrains the player too.** Falconer upgrades strengthen the tether; they never replace it with autonomy. Autonomy is the forbidden branch (Hollowing / the Unbound).

### 1.2 Player fantasy

- **Cunning-man:** the person who hears the Song, knows which catechism each machine runs, and turns a patrol aside with one forged verse.
- **Falconer:** the pilot whose tether is quieter, longer, and harder to follow than the Host expects.

- Typing/minigame simulation of real terminal hacking, maybe.

### 1.3 Non-goals


- No universal "hack" verb that works on every machine.
- No software-only battery explosion, CPU melting, or instant full control of sealed machines (see §12, Invariants).
- No video feed over the low-bandwidth mesh. Ever. (See §3.3.)

---

## 2. Terminology

| Lore term | System meaning |
| --- | --- |
| Song | Machine mesh network (LoRa-class, low bandwidth) |
| Verse | One state packet: sector, heading in eighths, contact as rumour, Claim (coarse, aged; see LORE.md "Listening to the Song") |
| Claim | Task-auction bid; settles which machine takes a target |
| Drill | Decentralised fallback behaviour (spacing, alignment, avoid) |
| Choir | Host consensus state, reached by gossip |
| Catechism | Firmware version; determines vulnerabilities |
| Seal | Signing key / credential; may be stolen, expires on rotation |
| Last Word | Standing orders executed when the Song goes quiet |
| Briars | Defensive logging/IDS; produces Trace |
| Hex | Offensive hack ability |
| Counter-Hex | Falconer/Familiar upgrade |
| Slate | Hacking interface device (compute + display; not a radio) |
| Signal-scent | Detectability of a transmission or device |

---

## 3. Core model

### 3.1 The three costs

Every Hex pays at least one. This is the primary balancing lever.

| Cost | Definition | Player-facing form |
| --- | --- | --- |
| **Range** | Maximum distance / link type required | Range band (R0–R3, §3.2) |
| **Dwell** | Seconds the link/action must be maintained | Channel bar; interrupted by movement, damage, or link loss |
| **Trace** | Detection evidence generated | Trace meter 0–100 per ward (§6) |

### 3.2 Range bands

| Band | Meaning | Typical distance | Link |
| --- | --- | --- | --- |
| R0 | Touch / physical | 0–2 m | Cable, clip, bench |
| R1 | Wi-Fi / local radio | 30–100 m, or via Sparrow relay | High bandwidth |
| R2 | Verse range | 0.3–3 km per hop | Song (LoRa) |
| R3 | Line of sight | Visual range | Light, sound, laser, thrown/placed device |
| P | Passive receive | R2+ with directional antenna | No transmission, no Trace |

### 3.3 Bandwidth rule (hard constraint)

| Flow | Rate | Over the Song? |
| --- | --- | --- |
| Verse (position/contact/Claim) | ~50–200 bytes | Yes |
| Audio event ("gunshot, 214°, 80%") | ~100 bytes | Yes |
| Raw audio (Opus) | 16–32 kbps | Marginal; R1 preferred |
| Camera thumbnail, 1 fps | 50–200 kbps | No — R1 only |
| Live video, H.264 1080p | 2–8 Mbps | Never |

**Rule:** Borrowed Eyes requires R1 or a relay. Borrowed Ears works at R2. Eavesdrop Verse is passive at any receive range.

### 3.4 Machine architecture (hack targets)

Each machine is a stack of layers. Every Hex targets exactly one layer.

| Layer | Components | Properties |
| --- | --- | --- |
| Senses | Cameras, Ember sight, mic array, IMU, tremor, LiDAR/ToF, encoders | Spoofable individually; fusion cross-checks |
| Brain | Perception SoC, Linux, ROS 2, classifier, reckoning/SLAM | 15–60 W; heat model (§7); root possible on old catechism |
| Spine | Motor/flight MCU, MAVLink in, PID, CAN out | Dumb, fast, often unauthenticated |
| Body | Joint controllers (CAN), motors, gears, hard stops | Current limits; stall = real damage over time |
| Watchdog | Independent safety MCU, heartbeat monitor | Cuts motor power; answers to no Hex directly |
| Power | Wind-cell + BMS protection IC + fuse | Independent hardware; cannot be exploded by software |
| Thermal | Fan, heatsink, thermal daemon; hardware trip | Throttle 85–95 °C; trip 105–115 °C |
| Flash | Catechism, seals, map, logs, Last Word | Lootable on capture (Seal-Theft) |
| Radio | Mesh radio (Song) + local Wi-Fi | Verse interface; main hack surface |

Ward-level entities: **muster-masts / Demon Forges** (several per ward: MQTT broker, map, tasking, charging, simple fabrication), **neighbour machines** (mesh relays), **Iron Margrave** (air-gapped command node: no Song radio; hard link, laser and courier only).

### 3.5 Access tiers (by catechism)

| Tier | Machines | Security posture | Way in |
| --- | --- | --- | --- |
| T0 Open | Hornet, Wyvern | Unsealed MAVLink; analogue FPV | Speak and be obeyed; watch feed with any receiver |
| T1 Legacy | Ironclad | BusyBox telnet, default login | Log in → root on Brain |
| T2 Sealed | Siegebreaker, Fetch | SSH, sealed firmware, firewall | Stolen seal, exact-version flaw, or R0 physical |
| T3 Air-gapped | Iron Margrave | No Song interface | R0 hard link or R3 laser only |

Catechism version is shown in the scanner (§10). It determines which Hexes are legal against that machine. Mixed tiers in one ward are intentional.

---

## 4. Core loop

```
LISTEN (passive, free)
  → FINGERPRINT (one active probe, small Trace)
    → CHOOSE VECTOR (unsealed / default login / stolen seal / replay / physical)
      → DWELL (channel time vs. Trace accumulation)
        → EFFECT (verse, writ, sensor lie, thermal, damage)
          → EXIT or PERSIST (persistence = ongoing Trace risk)
            → WARD REACTS (gossip, seal rotation, patrol change)
```

### 4.1 Hacking procedure (state machine)

| Stage | Player action | System response | Failure state |
| --- | --- | --- | --- |
| 1. Recon | Ear-Trumpet / Listening Map | Verses plotted by sector (coarse, minutes old, few hops); sealed hosts give metadata + triangulation only | None (passive) |
| 2. Fingerprint | Active probe (nmap-equivalent) | Catechism, tier, open services revealed | +Trace; target may go alert |
| 3. Access | Select vector the tier allows | Session established or verse accepted | Rejected verse; seal flagged |
| 4. Dwell | Hold range/line/link for dwell seconds | Trace accumulates; Briars log | Interrupt → partial effect or none, Trace kept |
| 5. Effect | Hex resolves | See catalogue (§8) | Counter triggers (fusion, watchdog, metering) |
| 6. Exit/Persist | Break link, or install persistence | Persistence survives until reboot/update; adds Trace-over-time | Discovery → seal rotation, ward alert |

**Design rule:** Trace is never refunded. A failed hack still teaches the ward.

---

## 5. Resources and budgets

| Resource | Scope | Range | Notes |
| --- | --- | --- | --- |
| Trace | Per ward | 0–100 | §6. Decays slowly; gossip spreads it |
| Heat | Per machine/Familiar | °C, modelled | §7. Shared model, Host and player |
| Wind (charge) | Per machine/Familiar | % | Territory and endurance; Wakefulness attacks it |
| Seals | Inventory | Count + expiry | Loot; invalidated by rotation events |
| Weight | Loadout | kg | Tool budget (§9) |
| Power draw | Loadout | W | Tool budget; drains wind-cells |
| Scent | Loadout | 0–3 per item | Passive detectability while carried/active |
| Eyrie standing | Campaign | −100…+100 | Spent by autonomy-adjacent Counter-Hexes (§8.2) |


---

## 6. Detection: Trace and gossip

- Transmitting, probing, and dwelling generate Trace at the Hex's listed rate.
- Trace is held **per machine** first (the victim knows), then **gossips hop-by-hop** through the Song: one hop per `GOSSIP_HOP_SEC` (initial: 4 s). Killing or jamming relays delays ward-level knowledge; it does not erase the victim's log.
- Ward alert thresholds (initial tuning):
  - **25 — Suspicion:** patrols investigate signal-scent; Hornets sweep.
  - **50 — Alert:** Claims prioritise the intruder's last known area; Fetches hunt the tether.
  - **75 — Rotation:** Choir rotates seals; stolen seals expire; forged verses rejected.
  - **100 — Response:** Margrave notified (if present); raid/reinforcement event.
- Trace decays at 1 per 10 s of radio silence, floor = highest threshold crossed this ward visit.
- Passive listening generates **zero** Trace. This must always remain true.

## 7. Thermal model (Fever / Cold Bird)

One model for Host machines and Familiars.

```
dT/dt = (P_load − P_cool) / C_thermal
P_cool = base_cooling × fan_factor × ambient_factor
```

| State | Temperature | Effect |
| --- | --- | --- |
| Normal | < 85 °C | Full perception rate |
| Throttle | 85–95 °C | Perception fps −50%, tracking lag, missed detections |
| Trip | 105–115 °C | Hardware shutdown; reboot after 20–40 s in degraded/Last Word state |
| Damage | — | Not reachable by software. Solder melts at 183 °C; trip intervenes first |

Fever raises `P_load` (max inference) and sets `fan_factor → 0` (requires Brain root). Stacking modifiers: motor Stall heat, sealed armour, forge-hot ambient, Wakefulness (no cool-down sleep). Fever buys a **window**, not a kill; the machine recovers on reboot.

## 8. Ability catalogue

Values are v0.1 tuning targets. `Trace` = total generated over the dwell unless noted. `CD` = cooldown.

### 8.1 Hexes (offensive, cunning-man)

| ID | Hex | Layer | Prerequisite | Range | Dwell | Trace | Effect | Counter |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HEX-01 | Eavesdrop Verse | Radio | Ear-Trumpet | P | — | 0 | Read unsealed verses; sealed = metadata + triangulation | Seals (metadata only) |
| HEX-02 | Borrowed Ears | Brain/Radio | Unsealed or root | R2 | 3 s | 2 | Hear audio events/bearings; raw audio at R1 | Sealed audio |
| HEX-03 | Borrowed Eyes | Brain | Unsealed or root; relay counts | R1 | 5 s | 8 | Machine-vision feed: boxes, Ember overlay, 200–800 ms lag; 1 fps thumbnail at R2 edge | Sealed stream; loud dwell |
| HEX-04 | Forged Verse | Radio | T0, or stolen seal | R2 | 2 s | 4 | One false verse believed: forged gossip moves attention, not obedience; a forged Claim diverts one machine briefly. Contradicting the machine's own senses → questioned | Seals; rotation |
| HEX-05 | False Claim | Choir | T0, or seal | R2 | 2 s | 4 | Win task auction, never arrive; the other bidders stand down until the Claim lease expires (initial 30 s) | Claim timeout, re-auction |
| HEX-06 | Stale Verse | Radio | Recorded verse; no nonce | R2 | 2 s | 3 | Replay old "all clear"; stronger vs. drifted Bell | Nonces, timestamps |
| HEX-07 | Bell-Skew | Choir | Time source/gossip access | R2 | 15 s | 10 | Target clock offset minutes: seals look expired, gossip disordered | Signed time, drift limits |
| HEX-08 | False Writ | Mast | Mast access (anon/default/seal) | R1–R2 | 10 s | 15 | Propose a squad writ; it binds only once the Choir ratifies it (sustain, or launder through captured machines for provenance); retained writ poisons late joiners. Great writs also need a seal and expire | Mast auth; audits |
| HEX-09 | Honey-Mast | Mast | Honey-Mast item; forge quenched/absent | R1 | 60 s setup | 20 | Machines associate to player mast; player map/writs | Seal-checked masts |
| HEX-10 | Sundering | Choir | Witch-Static over relay path | R2 | 20 s | 25 | Split host; halves hold divergent maps until merge | Relay redundancy |
| HEX-11 | Witch-Static | Radio | Jammer item | R1–R2 cone | Channel | 5/s | Choir cut: no ratification, Last Word fallback, deaf to recall; Drill and Claim remain. Also blinds your own tether, slate and Hexes inside the static | Frequency hopping; jammer is loudest scent; second jam in a ward weaker (shallow-catechism adaptation) |
| HEX-12 | Dazzle | Senses | Dazzler or Graffiti Cloak | R3 | Instant | 2 | Blind Sight/Ember in cone 5 s, or classifier misreads wearer | Sensor fusion |
| HEX-13 | False Landmark | Brain | Placed beacon/moved wardstone | R0 place, then passive | 20 s place | 0–5 | Reckoning drift; patrol routes bend; map warp | Shared-map cross-check |
| HEX-14 | Tremor-Lie | Senses | Tremor Thumper | R3 (coupled surface) | Channel | 3 | False footsteps/generator/wake for tremor senses | Corroborating senses |
| HEX-15 | Ultrasonic Whisper | Senses | Whisper Horn; T0–T1 only | R3 close | 3 s | 2 | Inaudible command to speech recogniser | Command auth; filtering |
| HEX-16 | Gyro-Song | Senses | Whisper Horn; per-model tone known | R3 close | 5 s | 4 | IMU resonance: flyers wobble/fall, walkers stagger | Damped IMU; fusion |
| HEX-17 | Unbalancing | Spine | Root (T1) or seal+flaw (T2) | R1 | 10 s | 12 | PID/calibration tamper: degraded flight/aim, eventual fall | Sealed params; watchdog limits |
| HEX-18 | Stall | Body | Spine access | R1 | Channel ≥5 s | 6/s | Joints vs. hard stops: current spike → gear/driver damage over time | Current limits; watchdog cut |
| HEX-19 | Fever | Brain/Thermal | Brain root | R1 | 10 s to start | 12 | Heat model driven to throttle, then trip/reboot window (§7) | Hardware trip; recovers |
| HEX-20 | Wakefulness | Power | Verse access | R2 | Repeated pings | 2/ping | Denial of sleep/charge/cool; wind drains, heat builds | Wake auth; duty limits |
| HEX-21 | Forge-Queue Lie | Mast/Power | Unsealed or seal | R2 | 5 s | 6 | Fake low-battery claims occupy chargers; real machines queue dark | Forge-side metering |
| HEX-22 | Watchdog Starve | Watchdog | Brain root or bus access | R0–R1 | 8 s | 10 | Heartbeat loss → motor cut + reboot loop; machine kneels/rises | Watchdog variant behaviour |
| HEX-23 | Bus-Off | Body | Joint-Tapper; downed/grappled target | R0 | 5 s | 5 | CAN error flood; limbs go limp in sequence | Bus guardians; sealed harness |
| HEX-24 | Catechism Rollback | Flash | Unsigned OTA or root; T0–T1 | R1 | 60 s | 20 | Downgrade catechism to a vulnerable version | Sealed firmware; anti-rollback |
| HEX-25 | Seal-Theft | Flash | Captured machine + Signal Coffin + bench | R0, out of mission | Hours (meta) | 0 if coffined | Gain ward seal(s) until rotation; campaign progression | Per-machine seals; secure element |
| HEX-26 | Friend-Sign | Radio/Choir | Captured friendly seal/code | R2 | 2 s | 4 | "I am of the host": hesitation/hold-fire/escort, seconds only | Challenge-response; behaviour check |


**Category coverage check:** senses (02, 03, 12–16), orders/consensus (04–10, 26), denial (11, 20, 21), body damage (17, 18, 22, 23), thermal (19), persistence/progression (24, 25).

### 8.2 Counter-Hexes (Falconer/Familiar upgrades)

Slot types: **Tether** (link), **Bird** (Familiar hardware), **Squad** (shared), **Doctrine** (standing/Eyrie). Doctrine items marked † cost Eyrie standing; the Unbound branch removes the cost and adds Hollowing.

| ID | Counter-Hex | Slot | Effect (initial tuning) | Catch |
| --- | --- | --- | --- | --- |
| UPG-01 | Quiet Tether | Tether | −50% tether scent; jam resistance +1 tier | Burst lag +100 ms or range −25% (player toggle) |
| UPG-02 | Offset Voice | Tether | Direction-finding targets lantern, not blind | Lantern heavy, warm, hunted |
| UPG-03 | Mimic-Beacon | Squad | Decoy tether signature; Fetches path to it | Same ward twice = pattern, effect halved |
| UPG-04 | Foveated Feed | Tether | Usable feed at 25% bandwidth; survives partial jamming | Peripheral vision removed |
| UPG-05 | Prophet's Lag | Tether | Control stable to 800 ms lag (2 relay hops) | Prediction error on surprises |
| UPG-06 | Listening Map | Squad | Passive verses plotted by sector (weather map, not radar); sealed = triangulation only | T0/T1 hosts only for full verses |
| UPG-07 | Sealed Tether | Tether | Host cannot forge/replay Familiar commands | Captured bird with live keys = door; keys die with bird |
| UPG-08 | Hardened Familiar | Bird | Familiar immune to T0/T1 turning attempts | Field repair harder; brick risk |
| UPG-09 | Diversity Ears | Tether | Dropouts −60% in multipath (spires, canals) | Weight, power, scent at blind |
| UPG-10 | Laser Tether | Tether | High bandwidth, no radio scent, intercept-proof off-axis | Line of sight; Murk/smoke breaks it |
| UPG-11 | Fibre Leash | Tether | Unhackable, unjammable, full bandwidth | Short, fragile; Host follows cable to blind |
| UPG-12 | Own Wardstones | Squad | No reckoning drift inside anchor net | Anchors placed/powered/defended; spoofable |
| UPG-13 | Shared Sight | Squad | Multi-bird triangulation + shared map | More tethers = more scent; rack is single point of failure |
| UPG-14 | Tracker, Not Pilot † | Bird | Target-lock + obstacle avoidance assist | Eyrie standing cost; shades into autopilot |
| UPG-15 | Link-Loss Perch | Bird | On link loss: perch + go dark, never fly home | Perched bird findable. Reflex, allowed by the Vow (LORE.md), so no standing cost |
| UPG-16 | Wind-Craft | Bird | +25% endurance; thermal/updraft routing | Capacitor mass vs. payload |
| UPG-17 | Quiet Wings | Bird | Hearing-signature −40%; motor health telemetry | Slower response; duct windage |
| UPG-18 | Cold Bird | Bird | Graceful feed throttle before thermal trip | Degraded feed at worst moment; still Ember-visible |
| UPG-19 | Salvage Rite | Doctrine | Reflash Host parts into Familiars | Unquarantined parts may report blind (Briars) |
| UPG-20 | Black Box | Squad | After-action replay: Hex/sense/mistake identified | Captured slate = intelligence for Host |


---

## 9. Tools (equipment)

The slate alone is insufficient: it has compute and display, but no reach, transmit power, or physical interfaces. Each tool adds one capability and spends **weight, power, and/or scent**.

### 9.1 Item catalogue

| ID | Tool | Real basis | Enables | Wt kg | Power W | Scent |
| --- | --- | --- | --- | --- | --- | --- |
| ITM-01 | Slate | Rugged tablet | All Hex UI, verse grammar, Listening Map | 0.8 | 8 | 0 |
| ITM-02 | Ear-Trumpet | SDR + Yagi/dish | HEX-01, 02; direction-finding | 1.5 | 5 | 0 |
| ITM-03 | Song-Harp | SDR transceiver + amplifier | HEX-04–08, 20, 21, 26 at R2 | 4.0 | 45 | 3 when TX |
| ITM-04 | Three Ears | Synchronised receiver array (TDOA) | Ward-wide triangulation, passive | 3×1.0 | 5 ea | 0 |
| ITM-05 | Bell-Keeper | Precision oscillator | HEX-06 proof, HEX-07 timing, ITM-04 sync | 0.6 | 3 | 0 |
| ITM-06 | Offset Lantern | Relay node | UPG-02; R1 extension | 3.5 | 25 | 2 |
| ITM-07 | Mimic-Beacon | Decoy emitter | UPG-03 | 0.7 | 10 | 3 (by design) |
| ITM-08 | Honey-Mast | Portable broker/AP | HEX-09 | 6.0 | 60 | 3 |
| ITM-09 | Witch-Static Horn | Directional jammer | HEX-11, HEX-10 | 5.0 | 80 | 3 |
| ITM-10 | Skeleton Key | Flipper-class multi-tool | Tags/badges, debug pins, simple replay | 0.2 | 2 | 0 |
| ITM-11 | Joint-Tapper | CAN interface + clips | HEX-23, HEX-22 (bus) | 0.5 | 5 | 0 |
| ITM-12 | Vampire Tap | Ethernet/fibre tap | Crown-Web/forge listening | 0.4 | 3 | 0 |
| ITM-13 | Laser Ear | Optical receiver | Margrave laser intercept/inject (R3) | 1.2 | 8 | 0 |
| ITM-14 | Signal Coffin | RF-shielded capture case | Safe capture → HEX-25 | 4.5 | 0 | 0 |
| ITM-15 | Autopsy Bench | UART/JTAG/eMMC/logic analyser | HEX-25, UPG-19 quarantine (Eyrie only) | — | — | — |
| ITM-16 | Seal-Press | Fault-injection rig | T2 flash dump (Eyrie only, endgame) | — | — | — |
| ITM-17 | Seal-Vault | Secure-element dongle, dead-man wipe | Carry seals; captured slate yields nothing | 0.1 | 1 | 0 |
| ITM-18 | Dazzler | IR strobe / laser dazzler | HEX-12 | 0.6 | 15 | 1 |
| ITM-19 | Graffiti Cloak | Adversarial patch garment | HEX-12 (passive) | 0.9 | 0 | 0 |
| ITM-20 | Tremor Thumper | Seismic actuator | HEX-14 | 2.5 | 30 | 1 |
| ITM-21 | Whisper Horn | Directional ultrasonic speaker | HEX-15, HEX-16 | 1.0 | 20 | 1 |
| ITM-22 | Ember Dummy | Heated decoy mannequin | Ember-sight decoy | 3.0 | 40 | 1 (thermal) |
| ITM-23 | False Wardstone | Fake ranging beacon | HEX-13 | 0.8 | 5 | 1 |
| ITM-24 | Forge-Tap | Inductive clamp / handshake spoof | Steal Crown-Web/forge charge | 0.7 | 0 | 1 |
| ITM-25 | Hex-Burst | Capacitor EMP | One-shot area disable, friendly included | 3.0 | charge | 3 |
| ITM-26 | Ember Glass | Thermal camera | Read Heat state, warm lanterns/barrels | 0.4 | 6 | 0 |

### 9.2 Loadout tiers

| Tier | Carrier | Kit | Intended play |
| --- | --- | --- | --- |
| Pocket | Solo cunning-man | Slate, Skeleton Key, small Ear-Trumpet, Graffiti Cloak | Listen; whisper-tier lies only |
| Lance | Squad | Song-Harp, Three Ears, Offset Lantern, Mimic-Beacon, Signal Coffin, Joint-Tapper, Dazzler, Thumper | Lie to a ward; carry a machine home |
| Eyrie bench | Base only | Autopsy Bench, Seal-Press, Bell-Keeper, seal/catechism library | Convert captures into keys and Familiars |

**Budget rule:** weight slows movement and climbing; power drains a shared wind-cell pool; scent raises passive detection radius. No loadout may max all three.

## 10. Enemy/host simulation integration

- **Claim auction:** on contact, eligible machines bid (distance, wind, capability). Lowest cost wins; others stand down. HEX-05 injects a winning fake bid; re-bid after timeout or claimant silence.
- **Last Word fallback:** when the Choir loses quorum (jamming, partition, range), machines keep the Drill and the Claim but cannot ratify writs, so they do the last ratified thing they heard. Predictable, no squad tactics, deaf to recall. This is a *state*, not a debuff timer.
- **Choir gossip:** map updates, Trace, and seal rotation propagate hop-by-hop with per-hop delay. Partitioned halves (HEX-10) hold divergent state until merge; merge resolves by majority/recency and creates a confusion window.
- **Seal rotation:** triggered by Trace ≥75, discovered forgery, or scheduled interval. Invalidates stolen/forged seals ward-wide. Player must be warned via Listening Map verse spike.
- **Sensor fusion:** single-sense lies (HEX-12/14/15/16) succeed fully only if no second sense corroborates. UI must show which senses the target has (scanner) so this is plannable, not random.
- **Watchdog:** independent of Brain compromise. Brain root ≠ body control. Stall/Unbalancing damage is capped by current limits and watchdog cut; killing requires body damage, power loss, or environment.
- **Margrave:** no Song interface. Takes sightings by dock or laser; its orders travel by courier machines posted to the mast (latency; couriers interceptable). Hexes against it: HEX-08 (via mast), ITM-13 laser, R0 physical, or none.

## 11. UI/UX requirements

| Surface | Must show |
| --- | --- |
| Scanner list | Machine, tier (T0–T3), catechism version, senses present, Heat state, seal status |
| Slate Hex panel | Legal Hexes only (greyed with reason: tier/range/prerequisite), dwell time, Trace cost preview |
| Trace meter | Ward Trace 0–100, thresholds marked, gossip spread indicator (how far the news has travelled) |
| Listening Map | Verse sectors/Claims with age; sealed hosts as triangulation cones, not dots |
| Borrowed Eyes feed | Machine vision: bounding boxes, classifier labels, Ember overlay, lag indicator — never clean human vision |
| Heat readout | Per-target thermal state (Normal/Throttle/Trip) via Ember Glass or root telemetry |
| Loadout screen | Weight / power / scent budgets with over-budget penalties stated |

Feedback rules: every Hex shows its cost before commit; every failure states its cause (sealed, fused senses, watchdog, metering); Trace gain is always visible at the moment it is incurred.

## 12. Invariants (never violate)

1. The Song never carries live video.
2. Passive listening never generates Trace.
3. Software never explodes a wind-cell (BMS/fuse are independent).
4. Heat trips before melting; Fever is a window, not a kill.
5. T2 sealed machines require seal, exact-version flaw, or physical access. No universal key.
5a. A lost or missing seal never makes a forgery pass by itself. Unsigned traffic is accepted only through Stale Writ (unrotated seals drop an aging catechism into wartime fail-open) or through an unauthenticated lower layer (Spine, MAVLink, CAN, telnet) beneath the sealed order. See `LORE.md` › Lost seals and forged verses.
6. T3 Margrave is unreachable by slate/radio.
7. Brain compromise does not override watchdog or BMS.
8. Falconer upgrades strengthen the tether; autonomy only via the forbidden branch.

## 13. Progression

- **Catechism library:** fingerprinting/capturing a version unlocks its known-flaw Hexes permanently.
- **Seal economy:** seals are loot with expiry (rotation). Spending a seal loudly shortens its life.
- **Tool unlocks:** Pocket → Lance → Eyrie bench, gated by campaign/standing.
- **Eyrie standing vs. Unbound:** autonomy-adjacent Counter-Hexes (†) cost standing; Unbound branch removes the cost, unlocks Hollowing, and changes Host adaptation (ward learns the player's signal after each Hollow).
- **Host adaptation:** repeated Hex use in a ward raises its counter (re-bid timers shorten, fusion weighting changes, wake auth enabled). Prevents one-Hex farming.

## 14. Scope plan

### MVP (first playable slice)

- Machine stack simplified to: Senses, Brain, Spine/Body, Watchdog, Radio. Tiers T0/T1 only.
- Hexes: HEX-01 Eavesdrop, 02 Borrowed Ears, 03 Borrowed Eyes, 04 Forged Verse, 05 False Claim, 11 Witch-Static, 19 Fever.
- Trace + gossip (single-hop delay), Claim auction, Drill fallback.
- Tools: Slate, Ear-Trumpet, Song-Harp. Counter-Hexes: UPG-01, 04, 06.
- Success criterion: player can recon a ward passively, forge one verse to redirect a patrol, and escape before gossip reaches the mast.

### Phase 2

- T2 sealed machines, Seal-Theft/Signal Coffin loop, seal rotation. **Done:** heavy and infiltrator are T2 (sealed), the Margrave T3; T2 needs a stolen seal (sign, loud: +Trace), an exact-version flaw from the catechism library (persisted; filed on every breach or coffin), or a Joint-Tapper within 4 m; Signal Coffin kit item (3 scrap) steals 1 seal (2 from T2) from a stunned/halted T1–T2 machine or its wreck; rotation at Trace 75 or every 6 min voids seals.
- HEX-06–10, 12–18, 20–23, 26. Full tool catalogue. Heat model shared with Familiars.
- Counter-Hex full set; Eyrie standing. **Done** (`src/game/counterhex.js`, loadout section): slots Tether ×2, Bird ×2, Squad ×1, Doctrine ×1. In: UPG-01 Quiet Tether, 04 Foveated Feed, 07 Sealed Tether, 08 Hardened Familiar, 09 Diversity Ears, 13 Shared Sight, 14 Tracker, Not Pilot †, 15 Link-Loss Perch, 16 Wind-Craft, 17 Quiet Wings, 19 Salvage Rite, 20 Black Box, each with its catch. Already their own systems: 03 Mimic-Beacon (kit item), 06 Listening Map (slate radar), 11 Fibre Leash (controller part), 12 Own Wardstones. Also in: 02 Offset Voice, 05 Prophet's Lag, 10 Laser Tether, 18 Cold Bird. Eyrie standing (−100…+100, per device, starts 10): +4 a ward crossed, −5 per † fitted on entering a ward, −8 a Hollowing; † cannot be fitted at 0 or below. In co-op each client sends its fitted Counter-Hexes to the host with its stats, so its bird is hacked and traced as fitted.

### Phase 3 / stretch

- T3 Margrave encounters (laser/hard-link), Honey-Mast, Sundering merge simulation, Hollowing/Unbound branch, co-op lance roles (cunning-man + Falconer + sapper simultaneously).

## 15. Technical implementation notes

- **Simulation tick:** verse/gossip/auction events are discrete and low-frequency (1–4 Hz); thermal and dwell are continuous. Do not simulate packets.
- **Host state:** per-machine {tier, catechism, senses[], heat, wind, state: Drill/Claimed/Alert/Reboot, seal_id}; per-ward {trace, seal_epoch, gossip_queue, mast_state}.
- **Gossip:** graph propagation with per-hop delay over current mesh topology; jamming/partition edits the graph, not individual AI flags.
- **Determinism:** Hex resolution is deterministic given prerequisites; randomness only in classifier/sensor fusion margins, shown to the player as confidence.
- **Save data:** catechism library, seals with epoch, loadout, Eyrie standing, per-ward adaptation counters.
- **Performance:** Borrowed Eyes is a render-target effect on the target's viewpoint, not a second full simulation.

## 16. Acceptance tests

| # | Test | Pass condition |
| --- | --- | --- |
| 1 | Passive recon | 5 min Eavesdrop in T0 ward: verses plotted, Trace = 0 |
| 2 | Bandwidth rule | Borrowed Eyes at R2 without relay: refused with reason; thumbnail only |
| 3 | Forged Verse vs. tier | T0 obeys; T2 without seal rejects; T2 with valid seal obeys; after rotation rejects |
| 4 | False Claim | Other bidders stand down; re-bid occurs when the lease expires; no machine paths to fake claim |
| 5 | Gossip delay | Trace event at ward edge reaches mast after hops × delay; killing relay delays it |
| 6 | Witch-Static | Jammed machines keep Drill + Claim, lose the Choir and fall to Last Word; the jammer's own tether/slate is blind; recovery on jam end; second jam weaker |
| 7 | Fever | Root + Fever: throttle at 85–95 °C, trip/reboot at 105–115 °C, machine recovers; no melt state exists |
| 8 | Watchdog | Brain root + insane motor command: watchdog cuts power; machine stops, does not die |
| 9 | BMS invariant | No Hex sequence causes wind-cell explosion |
| 10 | Margrave | All radio Hexes refused; laser/hard-link path works |
| 11 | Loadout budgets | Over-weight/power/scent penalties apply as stated in UI |
| 12 | Sensor fusion | Dazzle vs. Sight-only machine blinds it; vs. Sight+Ember+Hearing, partial effect with cause shown |

## 17. Open questions

1. Co-op: is cunning-man a dedicated role, or can a Falconer carry pocket kit while flying?
2. Dwell interruption: full cancel, or partial effect proportional to dwell completed?
3. Seal scope: per-machine, per-ward, or per-host — and how visible is remaining seal life?
4. Trace floor: does crossing a threshold permanently raise the ward floor for the mission, or only the visit?
5. Hollowing: player ability, scripted event, or Unbound-only branch?
6. How much catechism detail does the scanner show before fingerprinting vs. after?

---

## Appendix A — Machine map

```mermaid
flowchart TB
    subgraph WARD["The ward"]
        MAST["Muster-mast / Demon Forge<br/>broker · map · tasking · charging"]
        PEERS["Neighbour machines<br/>Song mesh · verses only"]
        SLATE["Cunning-man's slate + tools"]
        MARGRAVE["Iron Margrave<br/>air-gapped: hard link / laser / courier"]
    end
    subgraph MACHINE["One machine"]
        SENSORS["SENSES<br/>cameras · Ember · mics · IMU · tremor"]
        SOC["BRAIN — Perception SoC<br/>Linux · ROS 2 · classifier · reckoning"]
        MCU["SPINE — Motor controller<br/>MAVLink · PID · CAN"]
        JOINTS["JOINTS → BODY<br/>CAN · motors · hard stops"]
        SAFETY["WATCHDOG<br/>independent · motor power cut"]
        POWER["WIND-CELL + BMS<br/>independent protection"]
        THERMAL["THERMAL<br/>fan · heatsink · hardware trip"]
        FLASH["FLASH<br/>catechism · seals · Last Word"]
        RADIO["MESH RADIO — the Song<br/>verses only, no pictures"]
    end
    SENSORS --> SOC
    SOC --> MCU --> JOINTS
    SOC -. heartbeat .-> SAFETY
    SAFETY -->|power cut| JOINTS
    POWER --> SOC
    POWER --> JOINTS
    THERMAL -. cools/throttles .-> SOC
    FLASH -. boots/seals .-> SOC
    SOC <--> RADIO
    RADIO <-->|verses| PEERS
    RADIO <-->|writs/gossip| MAST
    MARGRAVE -. courier · laser · hard link .-> MAST
    SLATE -. Eavesdrop/Forged Verse .-> RADIO
    SLATE -. Borrowed Eyes/Ears .-> SOC
    SLATE -. False Writ .-> MAST
    SLATE -. Bus-Off R0 .-> JOINTS
    SLATE -. Seal-Theft R0 .-> FLASH
```

## Appendix B — Real-world basis (reference only)

| Game element | Real basis |
| --- | --- |
| Song / verses | LoRa mesh, MAVLink, MQTT state topics |
| Eavesdrop / Forged Verse | SDR capture (RTL-SDR/HackRF), unauthenticated MAVLink/MQTT injection |
| Fingerprint | nmap service scan; ports 23/22/554/1883/14550 |
| Borrowed Eyes/Ears | RTSP, ROS 2/DDS topics, Opus audio; analogue FPV unencrypted |
| False Claim / Choir | Task auction, gossip consensus |
| Bell-Skew / Stale Verse | NTP/time spoofing, replay without nonce |
| Honey-Mast | Rogue AP / evil-twin broker |
| Dazzle / Graffiti Cloak | Camera saturation, IR strobe, adversarial patches |
| False Landmark | SLAM/visual-odometry poisoning, fake ranging beacons |
| Gyro-Song | Acoustic resonance vs. MEMS gyroscopes |
| Unbalancing / Stall | PID/calibration tamper, actuator abuse |
| Fever | Thermal throttling/trip; fan/daemon sabotage |
| Bus-Off | CAN error-frame flooding |
| Seal-Theft / Seal-Press | UART/JTAG/eMMC dump, Binwalk/Ghidra; fault injection (ChipWhisperer) |
| Skeleton Key / Joint-Tapper | Flipper Zero; CANable + SocketCAN |
| Quiet/Sealed Tether | Frequency hopping, spread spectrum, authenticated encryption, anti-replay |
| Foveated Feed / Prophet's Lag | ROI video coding; predictive display |
