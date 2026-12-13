# Iron Sparrow — Compact Cunning-Man Loadout

Four integrated units, ~11 kg total. Tools rarely slay directly: they blind, divert, stall, fever, or expose a machine so weapons, terrain, or its own Drill finish it. "Slain" below means the tool can cause the kill/disable under its stated conditions, alone or as the decisive setup.

## 1. The four units

| Unit | In simple terms | Mass | What it can do | Application | Enemies it can slay / defeat |
| --- | --- | --- | --- | --- | --- |
| **Slate Rig** | A rugged tablet that listens to robot radio chatter, maps them, and invents believable lies for them | 1.5 kg | Listening Map; Eavesdrop Verse; Borrowed Ears; Lie-Loom false-world generation; Last-Word Reader objective inference; Adaptation Mirror probing; Bell-Hammer clock-drift logic; Choir Fork verse generation; Seal-Vault key storage | Recon, planning, deception, Shepherd belief-poisoning, objective exploits. The brain: decides *what lie, where, when* | None directly. Decisive setup vs **Shepherd** (poisoned beliefs, obey-to-death), **Iron Margrave** (predicting its Last Word), and any machine diverted into a kill zone |
| **Song-Harp Backpack** | A powerful radio backpack that shouts those lies far enough for robots to hear and obey | 6 kg | Transmit verses at range/power: Forged Verse, False Claim, Witch-Static jamming, Wakefulness, Bell-Skew broadcast, Honey-Mast association lure (short-range), Choir Fork broadcast | The voice: delivers every RF Hex the slate composes. Jamming blinds the Song; forged verses redirect patrols and rig Claim auctions | **Hornet, Wyvern** (unsealed MAVLink: redirect, land, crash, or lure into capture). **Ironclad** class (legacy access: false orders, stall, fever setup). Diverts **Reaver, Arbalist, Testudo**. Blinds/diverts **Fetch, Siegebreaker** (sealed: no orders accepted, but Song denial cuts the Choir and forces Last Word fallback). No effect on **Iron Margrave** (air-gapped). Vs **Shepherd**: delivers the Lie-Loom's false world |
| **Hand Case** | A toolbox for plugging directly into a robot you have caught or knocked down | 2 kg | Skeleton Key (RFID/NFC/IR/sub-GHz multi-tool, debug interfaces); Joint-Tapper (CAN-bus tap: read/inject joint and motor traffic); Memory Coffin reader (write-blocked flash dump); Service Bridge (maintenance-port interface + token); cables, clips, backprobes | The hands: physical access to downed, captured, or sleeping machines. Seal-Theft, catechism autopsy, actuator stall, calibration sabotage, forge service door | **Any captured/downed machine** it can touch: Hornet, Wyvern, Ironclad, Reaver, Arbalist, Testudo. **Fetch/Siegebreaker** only if captured intact (sealed firmware resists, flash dump may still yield seals). **Iron Margrave** only via hard link at R0 — suicidal without a lance. **Shepherd** via forge Service Bridge / Memory Coffin dump of seals, map, adaptation |
| **Deployables Pouch** | A pouch of little gadgets you leave behind to trick robots when you are not there | 1.5 kg | Relay Snare node (delay/drop/edit verses in the mesh); Scent Puppet emitter (fake cunning-man signature); False Wardstones (fake landmarks/beacons); spare transmitter pucks for Lie-Loom corroboration | The ghosts: unattended deception. Draws Fetch response to empty ground, delays Trace gossip, corrupts navigation, corroborates the Lie-Loom's virtual machines | Indirect kills: **Fetch** lured into ambush, **Ironclad/Reaver** patrols misrouted into kill zones or flooded wards, **Hornet/Wyvern** navigation-spoofed into walls/water. Vs **Shepherd**: corroboration pucks make false beliefs pass its checks; Relay Snare delays its Trace and writs |

## 2. Sub-tools inside the units

| Sub-tool | In simple terms | Unit | Capability | Best application | Slays / defeats |
| --- | --- | --- | --- | --- | --- |
| Lie-Loom | Fake robot reports that all agree with each other, so the enemy AI believes them | Slate Rig | Consistent false world: virtual machines corroborating each other | Shepherd belief-poisoning over hours | Shepherd (decisive setup); diverts all Song-bound machines |
| Last-Word Reader | Works out what orders the robots are stuck following forever | Slate Rig | Infers ward objective from verses/patrol geometry | Obey-it-to-death exploits | Shepherd, Iron Margrave (setup only) |
| Adaptation Mirror | Pokes the enemy AI gently to learn what tricks it already knows | Slate Rig | Probe Hexes mapping what a Shepherd has learned | Pre-operation recon | None; prevents the Shepherd slaying *you* |
| Bell-Hammer (software) | Slowly lies about what time it is until robot records stop agreeing | Slate Rig + Song-Harp | Gradual false-time drift | Seal expiry confusion, gossip disorder | Choir/Shepherd coordination (setup) |
| Choir Fork (software) | Tells two halves of the robot force opposite orders at the same time | Slate Rig + Song-Harp | Contradictory ratified writs to two ward halves | Forced fork/merge window | Shepherd (temporary), ward coordination |
| Seal-Vault | A locked box for stolen robot passwords and ID keys | Slate Rig | Stores stolen seals, scoped and expiring | Forged verses that pass signature checks | Enables Song-Harp kills vs sealed-adjacent systems until rotation |
| SDR dongle | A radio ear that hears robot chatter without saying anything back | Slate Rig | Passive Song reception, direction-finding with antennas | Zero-Trace recon, Listening Map | None; finds everything |
| Skeleton Key | One handheld gadget that talks to locks, cards, and robot ports | Hand Case | Multi-protocol handheld: RFID, NFC, IR, sub-GHz, debug | Doors, locks, captured-machine interfaces | Captured Hornet/Wyvern/Ironclad (disable/reprogram) |
| Joint-Tapper | Clips onto a robot's nerve wires and makes its limbs freeze or stumble | Hand Case | CAN-bus read/inject on joint/motor controllers | Actuator stall, gait sabotage, Fever-by-stall | Downed/restrained Ironclad, Reaver, Testudo, Arbalist |
| Memory Coffin reader | Copies a robot's memory without letting it change or erase anything | Hand Case | Write-blocked flash dump | Seal-Theft, map/adaptation capture | Shepherd memory; any captured machine's secrets |
| Service Bridge | The mechanic's plug and key for the robot factory computer | Hand Case | Maintenance-port interface + salvaged token | Forge diagnostic door | Shepherd/forge (if catechism honours it; logged by Briars) |
| Relay Snare node | A hidden gadget that delays or edits robot messages passing through it | Deployables | Selective verse delay/drop/edit | Trace-gossip delay, stale writs | Shepherd coordination; Fetch response timing |
| Scent Puppet emitter | A decoy that pretends a hacker is hiding somewhere empty | Deployables | Fake hack signature from empty ground | Drawing Fetch/Shepherd adaptation onto a ghost | Fetch (ambush setup) |
| False Wardstone | A fake landmark that makes robots think they are somewhere else | Deployables | Fake landmark/beacon | Navigation and SLAM poisoning | Hornet, Wyvern (crash), ground patrols (misroute) |

## 3. Enemy matrix

● can cause kill/disable under stated conditions · ◐ divert/blind/setup only · ○ recon only · — no effect

| Enemy | Slate Rig | Song-Harp | Hand Case | Deployables | Notes |
| --- | --- | --- | --- | --- | --- |
| Hornet | ○ | ● | ● | ● | Unsealed MAVLink; easiest kill in the game |
| Wyvern | ○ | ● | ● | ● | Unsealed; navigation spoofing crashes it |
| Ironclad | ○ | ● | ● | ◐ | Legacy telnet/default login; false orders, stall, Fever |
| Reaver | ○ | ◐ | ● | ◐ | Assumes Ironclad-class legacy access; confirm in lore |
| Arbalist | ○ | ◐ | ● | ◐ | Assumes legacy access; divert its firing solution, tap it downed |
| Testudo | ○ | ◐ | ● | ◐ | Armour resists weapons, not CAN-bus gait sabotage |
| Fetch | ○ | ◐ | ◐ | ● | Sealed; Song denial + Scent Puppet ambush is the kill |
| Siegebreaker | ○ | ◐ | ◐ | ◐ | Sealed SSH/firewall; blind and divert, kill with lance weapons |
| Iron Margrave | ◐ | — | ◐ | — | Air-gapped; only Last-Word prediction or R0 hard link |
| Shepherd | ● | ● | ● | ● | No body to slay: poison beliefs, blind the Song, dump/wipe memory, or quench the forge (lance kit) |

## 4. Hard limits

- No unit explodes a battery or melts a CPU. Fever throttles (~85–95 °C) then trips (~105–115 °C); the kill is the shutdown window, not fire.
- Sealed machines (Fetch, Siegebreaker) accept no forged orders without a stolen seal; compact kit blinds and diverts them, weapons slay them.
- The Iron Margrave cannot be reached by radio at all. Compact kit predicts it; it does not hack it.
- Every active transmission spends Trace and teaches a Shepherd. The compact kit wins by consistency and timing, not volume.
