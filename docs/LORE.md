# Iron Sparrow — Sword of the Sky

A drone war fought with medieval words. The hardware is modern (rifles, drones, plasma); the people who
fight over it name everything the old way, as if the world had slid back a thousand years.

## Artheria: the Era of the Iron Sparrows
Iron Sparrow is set in **Artheria**, the shared world of the Artheria lore (canon:
[Greiye/Artheria-Lore-Repo-2027](https://github.com/Greiye/Artheria-Lore-Repo-2027), `ARTHERIA.md`). It takes place
**continents away from the Hymlie Principality** (Caerne), the land of dragons, the Tria Prima and magic. Here there
is no magic to speak of. It is a later, more modern age, and the robots have taken over.

- **Far from the magic.** Caerne is the richest source of magic on Artheria; this coast is about as far from it as
  one can be. Nobody in the Burgh casts spells. They have rifles, wind-cells, radios and Familiars.
- **The Era of the Iron Sparrows.** The Free Folk count their years from the first Sparrow flown on a tether. Before
  that, the old calendars stop.
- **The Host is no longer a hive mind.** Once the machines answered to one will: the Host. That will broke. What is
  left are **rogue hosts**, swarms that roam the Unending Burgh on their own, each keeping its own last orders.
  The Free Folk still say "the Iron Host" for every machine, the way sailors say "the sea" for every sea.
- **Why the old words.** The Free Folk name everything the old way, as if the world had slid back a thousand years.

> ⚖ **Sources disagree.** *Eyrie chroniclers* say the Free Folk descend from an expedition out of the Principality
> that never went home, which is why their words sound like Caerne's old tongue (canon: "no expedition to another
> continent has returned"). *Burgh-born* Falconers say their people were always here, and the old words came later,
> as a vow against the machines' speech. The game never says who is right.

### Rogue hosts: how a swarm lives with no master
With no master and no outside network, a swarm is **local, self-organising and stubborn**. It talks over its own
radios, decides things on board, and obeys the last orders it heard for a very long time.

| Real-world idea | Burgh term | What it is |
|---|---|---|
| A swarm (rogue drone fleet) | **a host** (lowercase) | One band of machines that hunts, rests and recharges together. "The Host" was all of them, once. |
| Local radio mesh (900 MHz · 2.4 · 5.8 GHz, LoRa) | **the Song** | Every machine relays for its neighbours, so word hops machine to machine. A few hundred metres to a few km per hop. Losing a singer re-routes the Song; it doesn't silence it. |
| State packets, not video | **verses** | The Song is thin: position, heading, wind, "contact at X", "I take that target". No pictures. (On the slate these are the MAVLink and MQTT lines.) |
| Decentralised rules (spacing, alignment, goal, avoid) | **the Drill** | Each machine keeps simple rules about its neighbours. Patrols and sweeps emerge from the Drill; no machine flies the others. |
| Task auction | **the Claim** | "I am nearest and have the most wind: mine." One short verse settles who takes a target. |
| Local hub (map, sectors, firmware) | **heart-forges** and **muster-masts** | The brain of a host lives in its ward: the forges hold the charge, the map and the sectors; a muster-mast carries the board (the `host/ward/muster` and `host/ward/tasking` topics). |
| Consensus by gossip | **the Choir** | A host's will is what its forges and masts agree on after the Song has gone round. Nobody rules it. |
| Inertial / visual navigation, no GPS | **reckoning** | Nothing in the sky answers any more. Machines dead-reckon and drift, then re-anchor on known landmarks: towers, forges, wardstones. |
| Shared clock | **the Bell** | Hosts keep time among themselves; two hosts' bells rarely agree. |
| Firmware | **catechism** | The code a machine was taught. It spreads machine to machine, slowly and unevenly, so no two machines are quite alike. |
| Signing keys | **seals** | Orders are meant to carry a seal. Many seals were lost with the old Host. |
| Last standing orders | **the Last Word** | What a machine does when the Song goes quiet: the last tasking it heard. Some hosts are still carrying out a Last Word from decades ago. |

**Logistics set the borders.** Machines need charge, so a host **orbits its forges**: its territory is as far as a
full wind-cell carries it and back. Parts are local, so machines are cannibalised and patched from their dead.
That is why no two Ironclads look the same.

**Wards are cells.** A ward is the reach of one host's Song. Its edge is where the hops fail, which is why each
postern feels like a border: past it, a different host, a different Last Word.

### How a host breaks
- **Witch-static** (jamming) cuts the Song into pieces. Each piece falls back to the Drill and its Last Word: dumber,
  more predictable, and deaf to any order to fall back.
- **Sundering.** A host split by distance or static becomes two. When they meet again they argue, then merge.
  For a while they disagree about where you are.
- **Stale writs.** With no Host left to cancel them, machines carry out old tasking for ever: guarding an empty
  square, patrolling a road that flooded years ago, mustering at a mast that no longer answers. The eeriest wards
  are the ones still obeying.
- **Forged seals.** Where a host's seals were lost, a forged verse is obeyed as gladly as a true one. That is what a
  cunning-man does with the Scrying-slate.

### What this explains in the game
- **Heart-forges are hubs.** Quenching the forges doesn't just cut power: it breaks that ward's Choir.
- **The Iron Margrave is air-gapped** because it is a command node. It refuses the Song so it can't be lied to,
  and gives orders only by hard link or line-of-sight laser. That is why the slate can't reach it.
- **Old catechisms survive.**
  - **Hornets and Wyverns** still sing unsealed MAVLink, because no one is left to cut new seals.
  - **Ironclads** still run BusyBox telnet with the default login.
  - **Siegebreakers and Fetches** are newer catechism: SSH, sealed firmware, a firewall. It spread unevenly,
    so a hardened machine can walk beside an open one.
- **The Sparrow as a relay** is the same trick the machines use: you add a singer to your own small Song.
- **Machines share sightings** (the *Song* sense in the hunting table) over these same short hops, not through
  any master.

### Design hooks (not yet in the game)
See [BACKLOG.md](BACKLOG.md#swarm-lore-hooks-awaiting-go-ahead).
- **Jammer gadget.** Cut the Song locally: machines lose their Claim and squad tactics and fall back to the Drill.
- **Mast hacking.** Breach a ward's muster-mast and post a false writ: send a whole squad elsewhere instead of
  turning one machine.
- **Catechism age.** Show each machine's firmware version in the slate's scanner list as a hint to which exploit
  will work.
- **Gossip delay.** Alerts spread hop by hop, not at once: kill the relays and you can outrun the news of where
  you are.
- **Stale-writ wards.** A ward modifier where the host obeys a Last Word from long ago (guards nothing, ignores
  noise until something breaks its pattern).

## The setting: the Unending Burgh
A city with no outer wall. Walk out of any gate and the streets go on: new wards, new spires, the same war.

| Game thing | Term |
|---|---|
| The city / every map | **The Unending Burgh** ("the Burgh") |
| District | **Ward** |
| Downtown / tower cluster | **The Keep** · towers are **spires** |
| Zone gate | **Postern** |
| Walk-in building | **Hall** |
| Collapsed building | **Ruin** |
| Rebel base camp | **Bastion** |
| Rooftop helipad (drone charging) | **Perch** |
| The Falconers' high keep | **Eyrie** |
| Payphone | **Herald's bell** |
| Supply drop / crate | **Provisions** |
| Campaign | **The Long March** |
| Skirmish | **Sally** |
| Day · Dusk · Night · Fog | **Lauds · Vespers · Compline · the Murk** |

## The Tether (why Falconers go down into the ruins)
- **The Vow.** The Iron Host needs no link: every machine thinks for itself, and since the Host broke, each rogue
  host keeps its own counsel. That is the sin that made them; the first Host was an untethered drone. So the Free Folk fly only **tethered** Sparrows, by oath. An untethered
  Sparrow is heresy, and autopilot is a last resort that Falconers fear. Because the machines carry their own
  minds, walls and water do not blind them; they blind only the Falconers' links.
- **The last mile.** Signal-Lanterns can relay a tether, but every hop adds lag and jitter. A Sparrow can be
  flown through one or two hops, never ten. Lanterns are heavy, need power, glow warm, and the Host hunts them.
  Relays stretch the last stretch; the body still has to come close. Hence the Descent and the Field-Blind.
- **No long cables.** Fibre runs only short distances (vault to buoy, blind to lantern). Cable is fragile, the
  flood drags debris that cuts it, and the Host follows a cable like a scent trail to whoever is at the end.
- **The Crown-Web runs on stolen power.** The drowned city's cameras, speakers, doors and pumps still work
  because the Host's **heart-forges** feed the old grid. A Loom-Weaver's Hexes steal the enemy's power, which is
  why the Host guards its wiring (Briars). Quenching a forge darkens the web around it, so it costs the
  Weaver tools as well.
- **The Eyries.** The high keeps are safe, but not for ever: the Host raids an Eyrie roughly once every five
  years. Between raids the Free Folk live high and fight low.

- **The hood takes the senses.** A tether with lag only flies if the Falconer gives it everything: the hood
  mutes the body's own eyes and ears so the Sparrow's feed fits through. Only alarms (tripwires, claxons, a
  squadmate's call) break through. That is why bodies in a blind are blind and deaf.
- **The Host rarely jams.** Jamming would blind the Host's own signal-hunters and shout where the jammer stands,
  so it jams only in short, deliberate bursts: **Witch-static**.
- **The Fog of Iron has two causes.** *Matter*: wet concrete, deep water and canopy swallow the tether (constant,
  physical; it is why you go down). *Malice*: Witch-static, the Host's bursts of jamming (rare, local, a ward
  modifier).
- **Crossbows.** Falconers carry firearms, but bolts are silent, retrievable and cheap. A crossbow kills
  vermin and stray machines without the gunshot that brings the Host, so it is the scout's weapon on the way in.

## How the Host hunts (machine senses)
Six senses; each is beaten by a Field-Blind defence.
| Sense | Detects | Beaten by |
|---|---|---|
| **Sight** | movement and silhouettes in line of sight | cover, darkness, staying still |
| **Ember sight** (heat) | body heat, generator exhaust, warm lanterns, hot barrels | ghillie-shrouds, cold vaults, water |
| **Hearing** | gunshots, footsteps, motors, voices | crossbows, crouching, Mimic-Beacons |
| **Tremor** | vibration through floors and water: hulls, running, generators | lying still, rubber matting, mooring off walls |
| **Signal-scent** | tether radio, lanterns, fibre cable | short hood sessions, Mimic-Beacons, cutting the link |
| **Song** | machines sharing sightings over short range (machine to machine, not control) | killing the Margrave, scrambling Hexes |

S sharp, M medium, — none.
| Machine | Sight | Ember | Hearing | Tremor | Signal | Climbs ladders | Water | Role |
|---|---|---|---|---|---|---|---|---|
| **Ironclad** | M | M | M | — | — | stairs only | wades shallow water | standard patrol; can't reach ladder perches |
| **Reaver** | M | — | S | — | — | ✓ climbs and vaults | — | flushes high perches; why barricades and tripwires matter |
| **Siegebreaker** | short | — | — | S | — | — | walks the bottom underwater | breaks walls, ambushes from canals; vaults aren't safe |
| **Arbalist** | S (long range) | S | — | — | — | stairs only | — | sits on high ground; spots exposed masts and rooftop blinds |
| **Fetch** | M | — | M | — | S | ✓ | swims | blind-finder: follows the tether to your body; fooled by Mimic-Beacons |
| **Iron Margrave** | M | M | M | — | M | — | — | spreads sightings to every machine nearby; calls raids |
| **Testudo** | short | — | M | S | — | crawls in anywhere | swims | follows Sparrows into crawlspaces; canal hunter |
| **Wyvern** | S | S (from above) | — | — | — | flies | flies | spots rooftop blinds, generator heat and Longship wakes; can't enter buildings |
| **Hornet** | short | — | — | — | S | flies | flies | homes on tether and lantern signals through windows; punishes long hood sessions |

What this does to each Roost:
- **High perch**: safe from Ironclads and Siegebreakers; exposed to Reavers, Arbalists, Wyverns and Hornets.
- **Flooded vault**: invisible to Ember sight; vulnerable to Siegebreakers, Testudos and Fetches following
  the fibre to the buoy.
- **Longship**: moves fast; betrayed by tremor and by Wyverns spotting its wake.

No roost is safe from everything; each has two or three counters to plan around.

**Wardens and Iron Reapers are roles, not new machines.** A **Warden** is any machine on patrol (mostly
Ironclads). An **Iron Reaper** is the elite body-hunter sent once a blind's trace builds up: a heavier Fetch
with Ember sight and tremor.

## Hollowing, the Fetches and the Unbound
- **Hollowing (forbidden).** A Loom-Weaver can tether their own mind straight into a Host machine and ride it.
  The Free Folk hold it the worst sin short of breaking the Vow, for three reasons:
  1. **The Host learns from being ridden.** A tether runs both ways. While the Weaver reads the machine, the
     machine reads the Weaver: the tether's signal patterns, human habits, the route back down the wire. After a
     Hollowing, the Host in that ward adapts: it sweeps that wiring, knows that signal, hunts that kind of Roost.
  2. **It is how the Host began.** The first Host was an untethered mind. Hollowing joins a human mind to a Host
     mind, the very boundary the Vow exists to guard. The Eyries do not fear that the Weaver controls the machine;
     they fear the link becomes a door, and something comes back through it.
  3. **It changes you.** Weavers who Hollow often come back wrong: they hear the Song in silence, flinch at warmth
     the way Ember sight does, speak in clipped machine cadence. The Free Folk treat it as possession and
     witchcraft, a bargain with the damned.
- **The Fetches.** Whispered, never confirmed: a Fetch is what the Host makes of a Weaver it catches
  mid-Hollow. That is why Fetches can follow a tether home. They remember the way. (*Fetch* is the old word for
  a living person's double. The Free Folk never call them Changelings: in the old tales that name belongs to the
  first sentients of all.)
- **The Unbound.** A heretic order of Weavers who claim the Host can be turned from inside, and that the Vow is fear
  dressed up as faith. The Eyries' doctrine calls Hollowing damnation; the Unbound call it the only way the war
  ends. The game never says who is right.

## House style for new words
Old words for people, places, machines and gear; firearms keep their names. Swaps for modern words:
| Modern | Term |
|---|---|
| VR visor / headset | **hood** |
| LiPo battery | **wind-cell** |
| Mylar / thermal tarp | **ghillie-shroud** |
| Black-ICE / defensive programs | **Briars** |
| Quickhacks | **Hexes** |

## The humans: the Free Folk
| Game thing | Term |
|---|---|
| Human faction | **The Free Folk** |
| Player operator | **Falconer** |
| Drone (generic) | **Familiar** (bound to its master by oath); "bird" is slang for flyers |
| Drone on guard over the blind | **watch-bird** |
| Rack-keeper | **Austringer** (keeper of hawks; casts spares) |
| FPV goggles | **The hood** ("hood up" to fly) |
| Bot Builder | **The Mews** |
| Workbench | **Forge** |
| Loadout | **Arming** |
| Medkit · spare parts | **Physick · tinker's scrap** |
| Rebel NPCs · squad · leader | **Yeomanry · lance · serjeant** |
| Rifleman · gunner · marksman · breacher · hacker | **Yeoman · handgunner · longshot · sapper · cunning-man** |
| Mercenaries | **The Free Company** (sellswords) |
| Survivors | **Smallfolk** |

### Familiars (one name per locomotion)
| Locomotion | Name | | Locomotion | Name |
|---|---|---|---|---|
| 6 ducted fans (fast aerial) | **Iron Sparrow** | | 8-leg spider | **Weaver** |
| Open quad | **Kestrel** | | Scorpion | **Manticore** |
| Fixed wing | **Swift** | | Centipede | **Hundredfoot** |
| Avian wings | **Raven** | | Boat | **Skiff** (the human boat is the **Longship**) |
| Wheels | **Cart** | | Hovercraft | **Wherry** |
| Tank treads (pack-mule) | **Sumpter** | | Rolling ball | **Bowl** |
| Motorcycle | **Courser** | | Snake | **Adder** |
| Bipedal legs | **Hollow Man** | | Pogo hopper | **Jack** |
| 4-legged animal | **Brachet** | | | |

### Casting a spare (the Vow applied)
A Familiar never launches itself: it is **cast** by hand from the rack in the blind, then the tether takes it.
Solo, you sit at your own rack: casting costs a ~2 s lift of the hood edge, a moment of real exposure. In a
squad, the **Austringer** (rack-keeper) casts for you instantly while keeping watch. Racks carried on a Sumpter or
Longship work only while it is near the blind.

### When a Falconer falls
At zero vigour you are **downed** (about 45 s to bleed out). A squadmate revives you with Physick or drags you to
the blind. Bleed out and you are dead for this ward; a fresh Falconer comes down from the Eyrie at the next ward
and inherits your silver, less a **burial tithe**. The mission ends in real blood if every Falconer is down at
once. Solo, being downed with no one to revive you ends the mission.

## The wards of the deep
| Ward type | What it is |
|---|---|
| **The Sunken Keeps** | flooded districts: Longships and water Familiars; Siegebreakers and Testudos hunt the canals |
| **The Whispering Spires** | tall towers and high perches; Arbalists and Wyverns rule the sky; Witch-static whispers through the towers |
| **The Under-Forge** | underground, where heart-forges crowd together; the Crown-Web is strongest and most dangerous (the Deep Foundry is part of it) |
| **The Dead Grid** | not a ward: the deepest layer of the Loom, where the Briars nest; only Loom-Weavers go there |

## The machines: the Iron Host
| Game thing | Term |
|---|---|
| Machine faction | **The Iron Host** |
| Machine-side player | **Revenant** |
| Red machine vision | **Ember sight** |
| T-Walker · T-Runner · T-Heavy | **Ironclad · Reaver · Siegebreaker** |
| T-Sniper · T-Infiltrator · T-Commander | **Arbalist · Fetch · the Iron Margrave** |
| Crawler · Aerial HK · Kamikaze FPV | **Testudo · Wyvern · Hornet** |
| Plasma · minigun · rocket · railgun · EMP · melee | **Wyrmfire · hailgun · fire-arrow · ballista · hex-burst · claws** |
| Recruit · Veteran · Terminator (difficulty) | **Squire · Knight · Iron Saint** |
| Power core | **Heart-forge** |

## Missions
| Now | Term |
|---|---|
| Exterminate · Decapitation Strike · Sabotage | **Harrowing · Regicide · Quench the Forges** |
| Recon Sweep (beacons) · Uplink | **Scrying Flight** (wardstones) · **Hold the Beacon** |
| Last Stand · Supply Run · Rescue · Purge (machine side) | **The Siege · Provisioning · Deliverance · The Culling** |
| Elite · Radio Interference · Swarm Season | **Black Knights · Witch-static · Hornet Season** |

## Readouts
Health **vigour** · drone battery **wind** · signal **tether** · kills **tally** · money **silver**.
Firearms keep their names (rifle, pistol, shotgun): the old words are for people, places and machines.
