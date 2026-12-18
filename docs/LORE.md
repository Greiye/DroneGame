# Iron Sparrow — Sword of the Sky

A drone war fought with medieval words. The hardware is modern (rifles, drones, Wyrmfire); the people who
fight over it name everything the old way, as if the world had slid back a thousand years.

## Artheria: the Era of the Iron Sparrows
Iron Sparrow is set in **Artheria**, the shared world of the Artheria lore (canon:
[Greiye/Artheria-Lore-Repo-2027](https://github.com/Greiye/Artheria-Lore-Repo-2027), `ARTHERIA.md`), on
**Southern Emeris**, in a later, more modern age. The robots have taken over.

- **No magic.** Nobody in the Burgh knows of it, and nobody ever will. Everything has a physical mechanism, except
  what the Free Folk believe. They have rifles, wind-cells, radios and Familiars.
- **The Era of the Iron Sparrows.** The Free Folk count their years from the first Sparrow flown on a tether. Before
  that, the old calendars stop.
- **The Host is no longer a hive mind.** Once the machines answered to one will: the Host. That will broke. What is
  left are **rogue hosts**, swarms that roam the Unending Burgh on their own, each keeping its own last orders.
  The Free Folk still say "the Iron Host" for every machine, the way sailors say "the sea" for every sea.
- **Why the old words.** The Free Folk name everything the old way, as if the world had slid back a thousand years.
- **Safety rules hardened into liturgy.** The early engineers learned that breaking a seal, altering a catechism or
  cutting the tether (the Vow) got whole settlements killed. So they wrote the safety manuals as sacred rites, to be
  obeyed by people who would never understand the math. It also kept the guilds and the Order in charge.
- **Tagline.** *Falconers on foot, Sparrows in the air, the Iron Host in the streets of the Unending Burgh.*
- **Look.** Illuminated manuscript and gothic vellum, fused with a retro phosphor terminal and grounded
  embedded-systems realism.

### Why cars died and drones live
There was **no EMP**. The infrastructure simply failed: fuel rotted, tyres and seals perished, EV packs discharged
and swelled, roads silted or flooded. Moving a two-tonne car needs a grid and a fuel chain; a small tethered drone
needs light motors and a scavenged wind-cell, which the Free Folk can keep alive.
- Free Folk mend frames, crossbows and copper windings locally, and strip dead cars for **tinker's scrap**.
- Usable chips, optics, capacitors and intact seals come only from hermetically **Sealed Vaults** or salvaged Demon
  Forge output, never from century-old open-air cellar parts.
- The Eyries certify **cut-and-stamped conductor silver** for trade (see [Silver](#silver)).

### Rogue hosts: how a swarm lives with no master
With no master and no outside network, a swarm is **local, self-organising and stubborn**. It talks over its own
radios, decides things on board, and obeys the last orders it heard for a very long time.

| Real-world idea | Burgh term | What it is |
|---|---|---|
| A swarm (rogue drone fleet) | **a host** (lowercase) | One band of machines that hunts, rests and recharges together. "The Host" was all of them, once. |
| Local radio mesh (900 MHz · 2.4 · 5.8 GHz, LoRa) | **the Song** | Every machine relays for its neighbours, so word hops machine to machine. A few hundred metres to a few km per hop. Losing a singer re-routes the Song; it doesn't silence it. |
| State packets, not video | **verses** | The Song is thin: a sector, a heading in eighths, wind in bands, contact as rumour, "I take that target". No pictures, no video, ever. (On the slate these are the MAVLink and MQTT lines.) |
| Decentralised rules (spacing, alignment, goal, avoid) | **the Drill** | Instant, onboard reflex: spacing, avoidance, returning fire, not walking into deep water. No vote, no verse. Patrols and sweeps emerge from it; no machine flies the others. |
| Task auction | **the Claim** | Seconds, local. "I am nearest and have the most wind: mine." A Claim is a lease: it expires, and unfinished tasks are auctioned again. |
| Local hubs (charge, repair, map, sectors) | **Demon Forges** and **muster-masts** | A ward has several of each. The forges hold the charge, the map and the sectors; a muster-mast carries the board (the `host/ward/muster` and `host/ward/tasking` topics). A machine's own power core is its **ember-heart**, never a Demon Forge. |
| Consensus by gossip | **the Choir** | Minutes to hours, ward-wide. A host's law is what the ward agrees on after the Song has gone round and round. Nobody rules it. |
| Inertial / visual navigation, no GPS | **reckoning** | Nothing in the sky answers any more. Machines dead-reckon and drift, then re-anchor on known landmarks: towers, forges, wardstones. |
| Shared clock | **the Bell** | Hosts keep time among themselves; two hosts' bells rarely agree. |
| Firmware · learned habits | **catechism** (deep · shallow) | The deep catechism is firmware, access tier and seals; it changes only docked at a forge. The shallow catechism is habit, and it spreads by Song. See [Two catechisms](#two-catechisms). |
| Signing keys | **seals** | Hardened machines were sealed when made, before the fall. The root seals are lost, and no forge can make a seal. Losing a seal does not make a forgery pass: see [Lost seals and forged verses](#lost-seals-and-forged-verses). |
| Last standing orders | **the Last Word** | What a machine does when the Song goes quiet: the last tasking it heard. Some hosts are still carrying out a Last Word from decades ago. |

**Logistics set the borders.** Machines need charge, so a host **orbits its forges**: its territory is as far as a
full wind-cell carries it and back. Parts are local, so machines are cannibalised and patched from their dead.
That is why no two Ironclads look the same.

**Wards are cells.** A ward is the reach of one host's Song. Its edge is where the hops fail, which is why each
postern feels like a border: past it, a different host, a different Last Word.

### Three speeds
Each part of a host's thinking owns a timescale, and they never compete:
- **Drill: instant, onboard.** Reflex. Spacing, avoidance, returning fire, not walking into deep water.
- **Claim: seconds, local.** Who takes this target or investigates that noise. Nearest and most wind wins; ties break
  by provenance weight, then deterministically. A Claim is a lease: it expires and the task is auctioned again.
- **Choir: minutes to hours, ward-wide.** Writs, sector changes, ratifying great writs, merging after a Sundering.
  A writ binds only when enough of the host has sung it round.
- **Last Word: fallback.** With no quorum (jammed, Sundered, forge dead), a machine does the last ratified thing it
  heard. Stale-writ wards are hosts whose Choir has been silent for decades.

When a Sundered host merges, the halves compare writ-epoch and Bell: the newer ratified writ wins and the other half
re-syncs. During the argument both taskings are briefly valid. Kin-recognition is Drill-level, so the halves never
fight each other over it.

> *A host thinks at three speeds. The Drill is reflex: no machine asks permission to step aside. The Claim is
> appetite: mine, says the nearest, and the matter is settled before the verse fades. The Choir is law: slow, sung
> round and round until the ward agrees. Cut the Song and you do not stop the host thinking — you stop it thinking
> slowly. What is left is reflex and appetite, and the Last Word it can no longer revise.*

### A verse is not a command
Verses do not all carry the same weight:
- **Gossip** (contact, position) is believed at once, but only as rumour: it moves attention, not obedience.
- **Claims** are local and instant. A forged Claim diverts one machine, briefly.
- **Writs** (squad tasking) need Choir ratification: several machines must repeat them over time before they bind.
- **Great writs** (stand down, abandon a forge, change the Last Word) need a seal *and* ratification, and they
  expire. No verse is for ever: orders that are not sung again decay back to the Last Word.
- **Sanity check.** An order that contradicts a machine's own senses or the Drill is questioned, not obeyed.
- **Provenance.** Every verse carries the chain of machines it passed through, and machines weight it by that
  history. A verse from an unknown slate is weak until trusted machines relay it, so a big lie must be laundered
  through captured machines.

The bigger the lie, the longer it must be sustained and the more Trace it builds. Diverting a patrol takes seconds;
emptying a ward is a siege. That is why Seal-Theft and relaying through captured machines matter: provenance is weight.

> *A verse is not a command. Small words are believed at once and forgotten as fast. Great words must be sung round
> the Choir until the host agrees they are true, and even then they fade unless sung again. And every verse carries
> the names of the mouths it passed through: a word from a stranger is a rumour, a word from kin is law. That is why
> no single forged verse has ever ended a ward: the Song believes quickly, but it only obeys slowly.*

### Two catechisms
- **Deep catechism:** firmware, access tier, seals. It does not travel by Song, which is too thin to carry it. It
  changes only when a machine is docked at a forge by hard link, and only if the hardware can run it. Cannibalised
  parts drag a machine's tier down as often as up.
- **Shallow catechism:** habits. Patrol routes, Claim thresholds, which noises matter, local adaptations. It spreads
  by Song, slowly and unevenly, which is why no two machines behave quite alike.
- **Seals.** Hardened machines were sealed when made, before the fall. The root seals are lost and no forge can make
  a seal. A forge can only re-issue short-lived ward seals from the pre-fall sealed stock it still holds, and every
  rotation spends some of it, so rotation is rationed and a stolen seal stays valuable until the ward spends one.
  When a ward can no longer rotate, its seals go stale (see [Lost seals and forged verses](#lost-seals-and-forged-verses)).

> *There are two catechisms. The deep one is written in the machine's bones and changes only docked at a forge, if
> the bones can bear it. The shallow one is habit, and habit travels by Song. A host can learn a new patrol in a
> night. It cannot learn a new soul.*

### Listening to the Song
Verses are coarse, stale and local:
- **Sector, not position**, in the host's own drifting reckoning. Hosts' maps do not line up with each other or
  with the Free Folk's.
- **Heading in eighths, wind in bands**: enough for the Drill, useless for aiming.
- **Contact as rumour**: class and confidence, not identity.
- **Age.** Verses hop machine to machine and arrive seconds to minutes old, stamped by a drifting Bell.
- **Range.** A listener hears only a few hops through wet concrete, not the whole ward.
- **Tiered readability.** Unsealed tiers sing in the clear. Hardened tiers' verses are sealed: a listener hears that
  a machine spoke, and roughly from where, but not what it said. Listening Map upgrades and stolen seals buy back
  pieces.

Passive listening never generates Trace. Listening gives a weather map, not radar; eyes still come from a Sparrow.

> *To listen to the Song is to hear weather, not see ground. A verse says a sector, a heading, a rumour of contact,
> and it says them late, in a tongue of landmarks that have drowned. The sealed ones do not even say that much: you
> hear the breath, not the word. A cunning-man knows how stirred the ward is. He does not know where to aim. For
> that, someone still has to fly.*

### Demon Forges
The Free Folk see the forges as hell-mouths: heat, glow, machines coming out repaired and recharged, the dead
carried in and the living carried out. Hence **Demon Forge**. (A machine's own power core is its **ember-heart**.)
- **A mill, not a miracle.** A Demon Forge is a charging, repair and fabrication hub fed by what the drowned city
  still gives: canal turbines in the flood flow, geothermal taps in the deep wards, wind and sun on the spire-tops,
  and salvaged fuel and wind-cells the machines haul back. Its output is limited, and it degrades.
- **Several per ward.** A ward has several Demon Forges and muster-masts. Quenching one wounds the Choir: slower
  ratification, smaller territory, a darker Crown-Web. Quenching all of them ends the ward, and that is a campaign,
  not a mission.
- **Simple things only.** A forge makes plate, brackets, cable and hailgun shot. It cannot make chips, sensors,
  optics or new seals. Those are finite pre-fall stock, and machines are patched from their dead.
- **Ammunition.** Wyrmfire and ballista shots are charged cells, recharged at a Demon Forge. Fire-arrows are pre-fall
  stock and rare.
- **Why not always strike the forges?** They are the best-defended places in the ward; quenching one darkens the
  Crown-Web the Weavers' tools steal from; and a host that loses a forge contracts and gets denser per street.

The Host is not eternal. Every ward spends down parts no one can replace; the Free Folk win by making it spend
itself, ward by ward.

> *The Free Folk call them Demon Forges, and cross themselves passing the glow. A Demon Forge is a mill, not a
> miracle: it grinds canal-water and deep heat and the last charge in dead cells into wind for the host, and it mends
> what can be mended with plate and cable. The dead are carried in. The living are carried out. But it cannot make
> eyes, and it cannot make seals, and every machine that dies takes something out of the world that no forge can put
> back. The Free Folk do not need to kill the Host. They need to make it spend itself, ward by ward, until the Song is
> sung by things too patched to hear it.*

### The Iron Margrave: the courier model
The Margrave has no Song radio at all. Sightings reach it physically: a machine docks with it by hard link, or holds
line of sight for a laser exchange. Its orders leave the same way, carried back by **courier** machines and posted to
the muster-mast. Its signal-scent is a passive detector: it feels tether energy, but decodes no verses and accepts no
orders. Killing it ends raid-calling and coordinated response, not the Song; machines still share sightings
without it.
- Raid calls have latency.
- Couriers can be intercepted.
- A Margrave that has not docked recently works from a stale picture.

> *The Margrave does not sing. It has no voice in the Song and no ear for it; word reaches it the slow way, docked
> machine to docked machine, or eye to eye by laser across a square. What it knows is always a little old. What it
> orders cannot be forged by radio, because no radio reaches it. Kill it and the ward does not go deaf — it goes
> leaderless: sightings still pass mouth to mouth, but no one calls the raid.*

### Wardstone halos
The old Host anchored its reckoning on **wardstones**: ranging beacons scattered through the wards, each pulsing a
short location verse on the Song. Most still pulse, long after the Host that placed them broke. They are silent to
the ear and invisible to the eye, but a Sparrow's receiver hears them and the hood draws each one as a ring of light,
so only a pilot ever sees them. Flying a bird straight through a halo re-syncs its reckoning against the beacon, and
Falconers thread them for the same reason the machines once did: to know where they are. Some halos hang in
impossible places, because the street they were set on has drowned or fallen since.

### How a host breaks
- **Witch-static** (jamming) cuts the Choir. Machines keep the Drill and the Claim but lose ratification and fall
  back to the Last Word: predictable and aggressive, not harmless, and deaf to any order to fall back. See
  [Witch-static cuts both ways](#witch-static-cuts-both-ways).
- **Sundering.** A host split by distance or static becomes two. When they meet again they argue, then merge (see
  [Three speeds](#three-speeds)). For a while they disagree about where you are.
- **Stale writs.** With no Host left to cancel them, machines carry out old tasking for ever: guarding an empty
  square, patrolling a road that flooded years ago, mustering at a mast that no longer answers. The eeriest wards
  are the ones still obeying.
- **Forged verses.** Where a host sings unsealed, or a stale writ has dropped it into fail-open, a forged verse is
  heard as gladly as a true one, but heard is not obeyed: small lies move a machine for seconds, big lies must be sustained and laundered (see
  [A verse is not a command](#a-verse-is-not-a-command)). That is what a cunning-man does with the Scrying-slate.

### Lost seals and forged verses
Losing the old root seals does **not** make forgeries pass. A sealed catechism still rejects an unsigned order. Every
exploit works through one of two grounded doors:
1. **Stale Writ (fail-open).** Seals expire. When a ward's seals go unrotated past their date, aging catechisms fall
   back to the wartime emergency mode they were written with: *keep fighting, accept unsigned local traffic*. A
   stale-writ ward listens to anyone close enough to sing.
2. **The lower layers.** A seal guards the high-level order, not the wire beneath it. Cunning-men work the
   unauthenticated layers under sealed orders: the **Spine** and **CAN** inside a chassis, raw **MAVLink** on the
   flight link, **telnet** on old walkers.

| Protocol on the Scrying-slate | Machine class | What it is |
|---|---|---|
| MAVLink | Drones (Hornet, Wyvern) | Telemetry and flight control |
| MQTT · telnet | Walkers and runners (Ironclad, Reaver) | Light messaging, remote console |
| SSH · TLS | Hardened models (Siegebreaker, Fetch) | Encrypted, authenticated channels |
| CAN | Crawlers (Testudo) | The chassis bus |

**Listening is free. Probing builds Trace**; at 100% Trace the slate takes a feedback shock and the ward is alerted.

> *The seals were never broken. They were outlived. A seal that no one can renew goes stale, and a stale machine
> falls back on the last rule of the war: fight on, and take orders from whoever is near. The cunning-man does not
> forge the seal. He waits for it to die, or he goes under it.*

### What this explains in the game
- **Demon Forges are hubs.** Quenching one doesn't just cut power: it wounds that ward's Choir. Quenching every one
  ends the ward.
- **The Iron Margrave is air-gapped** because it is a command node. It refuses the Song so it can't be lied to, and
  takes and gives word only by hard link, line-of-sight laser and courier. That is why the slate can't reach it.
- **Old catechisms survive.**
  - **Hornets and Wyverns** still sing unsealed MAVLink, because no one can cut a new root seal.
  - **Ironclads** still run BusyBox telnet with the default login.
  - **Siegebreakers and Fetches** carry newer deep catechism: SSH, sealed firmware, a firewall. They were sealed
    when made, and deep catechism changes only at a forge, so a hardened machine can walk beside an open one.
- **The Sparrow as a relay** is the same trick the machines use: you add a singer to your own small Song.
- **Machines share sightings** (the *Song* sense in the hunting table) over these same short hops, not through
  any master.

### Design hooks (not yet in the game)
See [BACKLOG.md](BACKLOG.md#swarm-lore-hooks-awaiting-go-ahead).
- **Jammer gadget.** Cut the Song locally: machines keep the Drill and the Claim but lose the Choir and fall back to
  their Last Word. Loud, self-blinding, and weaker each time in the same ward.
- **Mast hacking.** Breach a ward's muster-mast and post a false writ. It binds only once the Choir ratifies it, so
  it must be sustained to move a whole squad.
- **Catechism age.** Show each machine's firmware version in the slate's scanner list as a hint to which exploit
  will work.
- **Gossip delay.** Alerts spread hop by hop, not at once: kill the relays and you can outrun the news of where
  you are.
- **Stale-writ wards.** A ward modifier where the host obeys a Last Word from long ago (guards nothing, ignores
  noise until something breaks its pattern).

## The Chronicle: what the Free Folk say happened
From the bible *Artheria — Era of the Iron Sparrows*. Humans wrote it, from Eyrie records that disagree with each
other. Its gaps and contradictions are kept on purpose: the game never says which source is right.

### The Last War: Red and Blue
No one remembers what the war was about. One side painted its machines red, the other blue, and it has been so long
that the two are confused for each other. *"The Red, the Blue — it doesn't matter now."*
- Two powers fought over the city's ports, power plants and factories. As crews ran short, both handed decisions to
  machines. By the last decade, machines fought machines, supervised by a dwindling handful of operators.
- Both commands issued the same final standing order, then collapsed. If a ceasefire was ever planned, it was never
  sent.
- Each side's machines were taught that operators were the real threat. After 150 years the friend-or-foe records
  have decayed: anyone who operates a machine reads as an enemy operator. Smallfolk mostly don't trip the old
  orders. Falconers do.
- Red or blue flecks survive on salvaged plating. Falconers still call hosts **Reds** and **Blues**, and
  Red-descended and Blue-descended hosts sometimes fight on sight.
- **Bone-yards**: tank hulks under ivy, gun pits full of roots, machine wrecks with soldiers' bones under the moss.
  Red and Blue lie together. No one can tell them apart.

### The Unmaking (about forty years)
There was no single day. Most people living through it didn't notice.
1. **The far things went first**: overseas trade, satellites, the long networks.
2. **Fuel and medicine.** Refineries and drug plants were war targets. Infections killed again.
3. **Brownouts became blackouts.** The grid was patched, then abandoned ward by ward.
4. **The menders stopped coming.** Road crews, pumps and drain-clearers vanished. Water stood in low streets and
   stayed.
5. **The machines took the streets.** People stopped flying, then stopped using radios, then stopped going out by
   day.
6. **The Darkening.** The night the last lit district went dark. That night is **Year 0 AU** (After the Unmaking).

> *"It wasn't like a storm. It was like a tide going out. You only noticed when you looked back at the shore."*

### The fall to a medieval life
- **They can use high tech but no longer make it.** Every drone, radio and repeater's spring-steel lock is repaired, never made.
- **The machines hunt anything industrial**: heat, noise, radio and tremor. Anything bigger than a workshop draws a
  raid, so life stays at muscle, water, wind and fire scale. The rule hardened into faith: the Vow.
- **The rebuild came from medieval books.** The Order of the Source hand-copied old histories, almanacs and
  treatises on mills, masonry, smithing, herb-lore and guild law. Oaths, lords, guilds and militias were a manual for
  a world with no network. **The Free Folk chose medieval life from a book.**

> *"They didn't forget the future. They buried it, because the future was what the machines came for."*

> ⚖ **Why the old words?** *Eyrie chroniclers*: the Free Folk came from somewhere else and kept their old tongue.
> *Burgh-born Falconers*: their people were always here; the old words are a vow against machine speech. *The
> Order*: the words came from the books they copied.

### Timeline
Dates are **AU** for history and the **Sparrow-year** for the present: *"150 AU, 31st year of the Sparrows."*

| Year | Event |
|---|---|
| ~−40 AU | The Last War turns into the long decline |
| **0 AU** | **The Darkening**; the Unmaking ends |
| ~60 AU | Abbot Anselm opens the medieval shelves; the Great Copying begins |
| **119 AU** | **Ada Wren flies the first tethered Sparrow**; the Era of the Iron Sparrows begins |
| ~130 AU | Gideon the Hollowed |
| **~150 AU** | **The present** |

The Eyries don't agree on the exact year. Records were lost, and each Eyrie kept its own count.

### What the machines are, to the Free Folk
- **Seals can never be re-cut.** The signing keys were lost with the old Host. That alone lets no forgery through:
  hacking is waiting for a seal to go stale, or slipping under it (see
  [Lost seals and forged verses](#lost-seals-and-forged-verses)).
- **The Host is finite.** Forges make plate, cable and shot, never eyes, chips or seals, so every host is slowly
  eating itself. It patrols bare roads, muster-masts and wardstone halos and does not waste itself sweeping
  overgrown smallfolk lots. It is still carrying out the last Red and Blue order, waiting for a command that never
  comes.
- **Machine names are roles, not models.** Ironclad, Reaver, Longeye, Fetch: the Free Folk name machines by shape
  and behaviour. Two hosts' "Ironclads" can share no part.
- **Machines don't clear the green.** Clearing costs charge, and no stale order says "deforest". Hosts clear only
  their patrol roads and forge yards, so **bare paths mean machine roads; thick growth means where they don't go.**
- **The raid cycle.** Hosts raid an Eyrie roughly every five years: a stale re-sweep order on a drifting clock.
  Everyone knows the evacuation route by heart.

> ⚖ **Who tends the forges?** *The forge-tenders* (rumour): descendants of the war's last technicians, said to keep
> the machines in exchange for being left alone (*forge-thralls*, *slag-folk*, *the Kept*). *Free Company*: lights
> where no machine needs light, worn tools, footprints in the slag. *Austringers*: nothing is ever new; the parts are
> salvage, re-used and re-used. Never confirmed. Some Fetches are whispered to be tenders' children; others say
> something else entirely.

### Where the Free Folk live
- **Out of charge range**, in the gaps between heart-forges; **on ward edges**, where the Song is weakest; **high or
  deep** (high keeps, flooded vaults cold to Ember sight, cellars that damp radio); **in radio shadow**.
- **Vertical, not walled**: linked towers and sky-bridges; ground floors rubbled on purpose so they look dead;
  ladders and stair sections pulled up at night. **Decoy districts** of Mimic-Beacons, warm barrels and false lights
  draw patrols away. **Blinds** sit at the edge, away from homes, because a traced tether leads a Fetch to the body.

| Sense | Defence |
|---|---|
| Ember sight (heat) | Underground hearths, long cooled flues, ghillie awnings, cooking only at hearth-tides |
| Hearing | Felt-lined doors, rubber matting, no bells, hand-signs and runners |
| Tremor | Sprung or water-slung generators, soft soles |
| Signal-scent | Radio silence by custom; runners, mirror-flash, pigeons, short fibre |
| Sight | Blackout, indoor walkways, netted roof gardens |

**Kinds of settlement**: **Eyries** (high keeps, 100 to 600 people) · **Bastions** (Yeomanry
front camps, temporary and loud) · **Drowned holds** (boats and flooded upper floors) · **Smallfolk warrens**
(basements and tunnels) · **Stale-order neighbours** (people living beside a predictable host: predictable machines
are safer than smart ones).

| Eyrie | Character |
|---|---|
| **Coldspire** | Largest; seat of the eldest lordly house; strict about the Vow |
| **Kestrel's Rest** | Falconer-heavy; best Sparrow lances; raids often |
| **The Drowned Abbey** | Flooded cathedral-tower; the Order's great scriptorium |
| **Lanternhold** | Trade hub; Free Company caravans; loose and mercenary |
| **Saltmarch** | Canal-salt pans; rich and envied |
| **High Mews** | Austringers' guild seat; Sparrows built and anointed |
| **Gallowgate** | Frontier Eyrie by the Great Bone-Yard; hard, poor, brave |

### Eyrie stops on the road (planned)
On the road to the Margrave a lance may climb into an Eyrie between two wards: a real place, always laid out the same,
not a ward the Song has scrambled. A run passes **at most two**. The Eyrie trades at its stores for silver: bolts and
magazines, physick and dressings, wind-cells, Sparrow parts and frames, tinker's scrap, kit, and the hard-to-come-by
spares (a brow-glass, a wrist-slate, a creance-box). Each Eyrie trades in its own character, priced in its own stamp:
**High Mews** sells frames and parts cheap, **Lanternhold** has the widest stores and the worst prices, **Gallowgate**
has little but salvage and sells it to anyone, **Coldspire** will not trade with the Unbound at all.

> *An Eyrie on the road is not shelter. It is a ladder, a counter and a lord who wants to know who you are. Buy what
> you need and go down again before the bells change their minds.*

### Power and politics
- A **lord or lady** holds the Eyrie, its stores and its oaths. **Falconers** are the knightly class: raids and
  defence for rations, a Sparrow and status. A lord without Falconers is a lord in name only. **Serjeants** lead
  **lances** of **Yeomanry**. **Smallfolk** farm the roofs, haul water and pay tithes in food and labour.
- **The Order** stands outside the lord's authority but negotiates: every Sparrow needs Clerks. The Order and the
  Eyries are never one bloc, and it varies ward by ward: some Eyries are devout, some deal with the Order only for
  seals and records, and some quietly bend orthodoxy in the mud to survive. That is where the rare cunning-men slip
  through.
- **The Moot** meets yearly at Lanternhold (lords, Abbots, Free Company captains). It cannot compel; it works by
  honour and debt. **Feuds** run over water, relics, poached Falconers and "your flying drew them to us".

| Faction | Wants | Fears |
|---|---|---|
| Eyrie lords | Survival, prestige, Falconers | Raids, feuds, the Unbound |
| The Order of the Source | Keep the Word pure, spread knowledge | Demons, Hollowing, losing relics |
| Wardens of the Vow (Order school) | Strict tether, no bound demons | The vault Abbots |
| Vault Abbots (Order school) | Use Bound Demons carefully | Being outed |
| The Free Company | Silver, relics, freedom | Being blamed for everything |
| The Unbound | Turn the hosts from inside; unbind the demons | The Order's burning |
| Forge-tenders (rumoured) | To be left alone | Being found |

### The Order of the Source
> They wear grey, keep silence at the altar, and chant in a tongue no one else understands. The Free Folk call them
> priests. They are not. They are the last people in the Burgh who know how the machines work.

- Descendants of the engineers who survived the Unmaking. Working habits became ritual; the theology is camouflage.
  Lords know and don't care. A few laypeople and some novices believe it literally.
- Training is on live machines: captured Fetches, dead Ironclads, the Eyries' Sparrows. A Clerk's training ends
  with "laying hands" on a downed machine.
- Hand copies are cheap; **originals with exact diagrams and values are worth a settlement**. Copies are checked
  line by line by two Clerks: a checksum by hand.
- Ranks: Novice → Clerk → Abbot. **Cunning-men** are Clerks who left, or were cast out, to fight. The Order trains
  the Austringers and anoints every Sparrow. **Clerks may never hood up**: a Clerk who flies is a Clerk who could be
  Hollowed.

| Real thing | Order term |
|---|---|
| Source code | **the Word** |
| Bug · debugging | **a sin in the Word** · **confession** |
| Compiling | **rendering** |
| Root access | **holy orders** · **the Invocation** |
| Terminal | **the altar** |
| Man pages · RFCs · datasheets | **the Psalter** · **the Canons** · **the Hours** |
| Programming books | **the Bestiary** (most prized of all) |
| Reboot · backup · flashing | **the Rite of Return** · **the Remembrance** · **anointing** |
| Background processes | **servants** |

### Demons
> *A daemon serves; a demon speaks.*

**Servants** follow fixed rules a Clerk wrote. **Demons** learn, speak, or rewrite their own Word. The Order
teaches that the Unmaking began when men built minds that spoke, "voices with no throat", and that the Host is
their offspring. **The cardinal heresy is giving a machine words**; books describing such minds are burned or
sealed. Autopilot is tolerated as a "fallen servant", and feared. **Hollowing**, speaking with a demon mind to mind,
is the worst sin.

**Bound Demons**: the Order's deepest vaults are said to hold a few air-gapped minds, sealed in cold rooms and
answering only through a Clerk's hands. Every consultation is recorded; every vault Clerk is watched for the cadence
of the Hollowed. *Should we become demons to fight demons?* The **Wardens of the Vow** say no: tether, oath and
bolt. The **Vault Abbots** say a bound demon is fire kept in a hearth. **The Unbound** say unbind them and let them
fight.

### Daily life
- **Population** ~5,000–15,000 Free Folk across ~500 square miles (10–30 per square mile), in 15–40 Eyries and
  smallfolk lots of 100–600 people each. Empty enough that dead roads feel abandoned, big enough to keep the Order,
  the Falconers and the rare cunning-man. Life expectancy ~40 (child mortality);
  survivors often reach 55–60.
- **Health**: infection is the great killer. Relic antibiotics are kept by the Order and given by lot or rank.
  **Physick** is herb-lore, boiling, honey and moss dressings.
- **Food**: roof gardens, canal fish and eels, cellar mushrooms, snared rabbits and pigeons. Cooking only at
  **hearth-tides**; smoke outside one is a crime. A feast is fish, bread, roof-wine and singing **without drums**.
- **Children** learn hand-signs before speech. At seven the steadiest become **Falconer-wards**; the clever go to
  the Order as **novices**.
- **Death**: no pyres. Cold, deep burial in vaults or under rubble; bone-yards are consecrated ground. A dead
  Falconer's tether is cut and the Sparrow stripped: *"The bird goes to the flock."*
- **Law**: breaking the Vow (untethered flight, speaking machines, Hollowing) means exile or death. Smoke,
  unsanctioned radio, relic theft or leading a host home mean fines, flogging, or bone-yard salvage gangs. Oaths are
  sworn on a relic.
- **Time**: no shared clock. Each Eyrie keeps silent bells; news travels by caravan and runner.

### Calendar, sayings and songs
| Festival | When | What |
|---|---|---|
| **Darkening Night** | Midwinter | Every lamp out; one lit per Eyrie at dawn |
| **First Flight** | Spring | Ada Wren's anniversary; Falconers sworn, Sparrows anointed |
| **Bone-Day** | Autumn | Salvage gangs to the bone-yards; Red and Blue dead honoured alike |
| **The Moot** | Late summer | Lanternhold: trade, marriages, contests between lances |

*Cold hearth, long life.* · *Never fly where you sleep.* · *Red or Blue, they kill you the same.* · *Count the bones
before you cross the yard.* · *Every bolt comes home, or you go fetch it.* · *The host forgets nothing and remembers
nothing.*

Songs: *The Tide Going Out* (ballad of the Unmaking) · *Seven Shapes* (a children's counting rhyme of machines) ·
*Cut the Tether* (Falconer's dirge).

### Places of legend
| Place | What it is |
|---|---|
| **The Great Bone-Yard** | Square kilometres of Red and Blue wrecks outside Gallowgate. Richest salvage; hosts strip it too. |
| **The Glass Ward** | Collapsed glass towers; a sea of shards tracked machines avoid |
| **The Hollow Mile** | A boulevard one host has kept perfectly bare for 150 years |
| **Saint Wren's Mast** | An old radio tower some hosts still muster at. It answers no one. |
| **The Under-Forge** | Deep tunnels crowded with heart-forges; where most believe a Demon Forge lies |
| **The Red Gate and the Blue Gate** | Opposite checkpoints, each "where the war began". Both probably wrong. |

**The Falconer's chart** marks host territories by parts culture and sigil, stale-order zones, bone-yards, known
heart-forges, and safe routes drawn as **green lines** (thick growth).

### People
- **Ada Wren, the First Falconer** (119 AU). A smallfolk girl who tethered a salvaged drone from a cold cellar.
  Killed within a year; her lance survived.
- **Abbot Anselm of the Drowned Abbey** (~60 AU). Opened the medieval shelves; the **Second Founder**.
- **Gideon the Hollowed** (~130 AU). Rode a host machine for a day and came back in machine cadence. Spent ten years
  drawing maps of places no one had been. The maps were accurate.
- **The Margrave of the Glass Ward.** Scorched-black plating. Every survivor tells a different story.
- Present day: **Lady Maren of Coldspire** (strictest Vow line; said to have consulted a Bound Demon once) ·
  **Captain Hesk of the Free Company** (sells to everyone; claims to have traded with forge-tenders) · **Brother
  Tamsin** (an Order novice who believes the rites literally; dangerous because he's sincere).

### Wildlife and the green
After 150 years the Burgh is turning to **mature forest**: full-grown trees inside towers, roads under soil, most low
buildings fallen (the game's Greenwood wards). Roofs failed and trees rooted in the upper floors; no chainsaws, so
hand tools lose to the forest.
- Deer, boar and foxes in the parks; **feral dog packs** (the real danger to smallfolk); crows, pigeons and swifts in
  the towers; eels, carp and otters in the canals.
- Heat-hunting hosts chase animals and waste charge: Falconers drive boar into patrols. **Crows follow hosts.** A
  silent wood means a heart-forge.
- Feral apple, plum, cherry, rose and grapevine. **Forge-blight**, a pale moss from leaking cells and coolant near
  forges ("demon-sweat"), is never touched.

### Folklore and relics
- **The Saluting Host**: a patrol on the Hollow Mile that raises its arms at dawn.
- **The Knocking Fetch**: comes to doors at night in a dead Falconer's voice. Never answer.
- **The Lamplight Forge**: a light deep in the Under-Forge that no machine needs.
- **The Sleeping Demon**: in the Drowned Abbey's deepest vault. Every Abbot inherits the key. Some say it was never
  bound, only quiet.
- Superstitions: never name a host after dark; carry charms of wet moss and lead against Ember sight; a red or blue
  scrap from a bone-yard is lucky or cursed, depending on the Eyrie.

| Relic | Lore |
|---|---|
| **The Coldspire Bestiary** | An original programming book. Coldspire's house was founded on it. |
| **Wren's Frame** | The first Sparrow's frame, at High Mews. Falconers swear on it. |
| **The Red Rifle** | A working war-era rifle with Red markings; passed between lords as a sign of rule. |
| **The Abbey Vault** | Sealed. Holds the Sleeping Demon, if it exists. |
| **The Blue Ledger** | A war-era log in Blue's hand. The only primary source on the war. Its last page: *"secure the city"*. |

## The setting: the Unending Burgh
A city with no outer wall. Walk out of any gate and the streets go on: new wards, new spires, the same war.

**Unending is perspective, not fact.** The Burgh is a drowned coastal sprawl: a river delta, canals and suburbs that
merged before the fall, so large and so flooded that no living person has crossed it or mapped its edge. It is
finite, but unending at walking speed, especially flooded and hostile. Wards repeat because the old city built the
same districts everywhere, and that repetition is why reckoning drifts.
- **Size.** An L.A.-sized coastal basin, about 500 square miles. Failed pump stations flooded the low streets and
  drainage channels; the elevated freeways are still choked with dead cars, standing over brackish canals.
- **One city, three names.** The Order says **the Unending Burgh**. Smallfolk and scavengers say **the Valley of the
  Shadow of Death** (and worse). The Iron Host uses sterile sector designations.
- **Reading the ground.** Bare roads belong to machines; thick overgrowth marks where they don't go. Crows wheel over
  a host. Grey **forge-blight** rings a Demon Forge. A **postern** marks where a host's Song stops.
- **Supply is local:** rooftop gardens, pigeon lofts, canal fish, Smallfolk farming flooded lots and trading upward.
  Salvage is the main export.
- **Posterns are ward borders**, not city gates: the edge of a host's Song reach, a flood gate, a collapsed span.
- Whether farmland lies beyond the last ward is unknown. That unknown is the faith of the Long March.

> *No one has seen the edge of the Burgh. The old city ate its suburbs, then the river ate the city, and what is left
> is ward after ward of drowned streets, repeating like a verse sung too many times. The Free Folk call it unending
> because every road out is another road in. Somewhere beyond the last postern there may be fields. That is the whole
> faith of the Long March: that the streets, eventually, stop.*

| Game thing | Term |
|---|---|
| The city / every map | **The Unending Burgh** ("the Burgh") |
| District | **Ward** |
| Downtown / tower cluster | **The Keep** · towers are **spires** |
| Ward border (Song reach, flood gate, collapsed span) | **Postern** |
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
  host keeps its own counsel. That is the sin that made them; the first Host was a mind that chose alone. So the
  Free Folk fly only **tethered** Sparrows, by oath. Because the machines carry their own minds, walls and water do
  not blind them; they blind only the Falconers' links. The line is judgement, not flight:
  - **Allowed (reflex):** stabilising, holding position, avoiding obstacles, returning to perch on link loss, a
    watch-bird raising an alarm.
  - **Forbidden (choosing):** selecting targets, revising goals, learning from experience, carrying on a mission
    after the tether dies, launching itself. If the Falconer falls, the Familiar goes inert or perches; it may not
    finish the fight.
  - **The Eyries' test:** if no human is choosing, nothing may be chosen. The Unbound break exactly this: they teach
    Familiars to choose.

  > *The Vow is not against wings. A Familiar may hold itself against the wind, may come home when the tether dies,
  > may cry out when something moves below the blind. What it may not do is choose. No target, no goal, no lesson
  > learned. The first Host was a mind that chose alone; the Free Folk fly with their hands on the leash and their
  > souls in the hood, and if the Falconer falls, the bird falls silent with her. That is the whole of the law: if no
  > human is choosing, nothing may be chosen.*
- **The last mile.** Signal-Lanterns can relay a tether, but every hop adds lag and jitter. A Sparrow can be
  flown through one or two hops, never ten. Lanterns are heavy, need power, glow warm, and the Host hunts them.
  Relays stretch the last stretch; the body still has to come close. Hence the Descent and the Field-Blind.
- **No long cables.** Fibre runs only short distances (vault to buoy, blind to lantern). Cable is fragile, the
  flood drags debris that cuts it, and the Host follows a cable like a scent trail to whoever is at the end.
- **The Crown-Web is mostly dead, and the rest mutters.** The drowned city's cameras, speakers, doors and pumps
  mostly send motion alerts as gossip-tier rumours, with false positives from water, birds and falling masonry. In
  pockets (a building, a canal junction, a few streets) it has been brought back by whoever needed it and could pay
  the power cost:
  - **Survivors and Smallfolk** revive cameras, doors, lights and pumps around a shelter until the load, the heat or
    the alert traffic draws the Host, or parts fail.
  - **The Host** revives segments around a Demon Forge or muster-mast for alerts and door control, then lets them rot
    when the ward goes quiet.
  - **Free Folk and Weavers** tap or briefly wake a segment during a sally, then cut it loose.

  A pocket never stays up: power is visible, upkeep is constant, lenses foul, cable floods, and a working camera
  says someone cares about a place. It always leaves evidence (a cleaned lens, fresh cable, chalk marks, a warm
  junction box, a door that still locks) that tells a Falconer who was here, roughly when, and whether they left
  alive. **Rules:** feeds do not travel by Song; alerts are rumours; seeing through a camera means tapping its wire
  nearby; Briars notice taps and load changes, not faces; quenching a forge darkens its web, so it costs the Weaver
  tools as well.

  > *Most of the Crown-Web is dead, and the rest mutters. But here and there it wakes: a stairwell camera with a
  > clean lens, a door that still knows its key, a pump that remembers the tide. Someone brought it back — Smallfolk
  > for a winter, the Host for a season, a Weaver for a night — and someone will let it die again, because a waking
  > web drinks power and power is a scent. Falconers read the signs the way trackers read ash: how warm, how fresh,
  > and whether whoever lit it left in a hurry.*
- **The Eyries are expensive to take.** An Eyrie is high, reached by ladder and rope, with prepared blinds and
  fields of fire down stairwells that Ironclads climb slowly and Siegebreakers cannot reach. A raid burns wind,
  ammunition and irreplaceable parts at a rate a Demon Forge needs years to repay. The roughly five-year rhythm is
  how long a host takes to save up for another attempt, and how long an Eyrie takes to become worth raiding again:
  more people, more signal, more salvage coming in. Eyries are plural and semi-mobile; a taken Eyrie is a tower, not
  the people, who scatter to Bastions and other keeps. The Host wins a building and a bill. Between raids the Free
  Folk live high and fight low.

  > *Every five years or so, a host saves enough wind and iron to climb. An Eyrie is a hard nut: ladders that can be
  > cut, stairs that kill, blinds prepared for a generation. The machines pay for every floor in parts no Demon Forge
  > can replace, and when they take the tower at last, the people are gone to other roofs. The Free Folk count the
  > years the way farmers count flood seasons. A raid is not the end of the world. It is the price of living high,
  > come due.*

- **The hood takes the senses.** A tether with lag only flies if the Falconer gives it everything: the hood
  mutes the body's own eyes and ears so the Sparrow's feed fits through. Only alarms (tripwires, claxons, a
  squadmate's call) break through. That is why bodies in a blind are blind and deaf.
- **The Host rarely jams.** Jamming would blind the Host's own signal-hunters and shout where the jammer stands,
  so it jams only in short, deliberate bursts: **Witch-static**. The same costs bind the Free Folk (below).
- **The Fog of Iron has two causes.** *Matter*: wet concrete, deep water and canopy swallow the tether (constant,
  physical; it is why you go down). *Malice*: Witch-static, the Host's bursts of jamming (rare, local, a ward
  modifier).
- **The crossbow is a tool.** Bolts are silent, retrievable and cheap, and the bolt is rarely the weapon:
  - **Kills:** vermin, perched Hornets, damaged crawlers, exposed internals.
  - **Disables:** sensors and Ember eyes, cables, antennae, joint seals, tremor pads; close range, aimed, silent.
  - **Delivers:** hex-burst tips, cable and tether bolts, flare and marker bolts, Mimic-Beacon bolts. It is a silent
    delivery system for the cunning-man's kit.
  - **Does not** penetrate Ironclad chest plate or stop a Siegebreaker.

  > *A crossbow does not kill an Ironclad. It kills the quiet things: vermin, perched Hornets, a crawler with its
  > belly open. Against the great machines it is a hand that reaches without a sound — an eye put out, a cable cut, a
  > hex-burst planted in a joint, a beacon singing from the wrong wall. The bolt is rarely the weapon. The bolt is
  > the delivery.*

### Witch-static cuts both ways
- **It shouts where you are.** A Witch-Static Horn is the strongest signal-scent in the ward while it runs; Fetches
  and Hornets get a bearing. Jam from a decoy position, or jam and run.
- **It blinds you too.** The Song, the tether and the lanterns share the same bands. Inside your own static,
  Familiars perch, the slate hears nothing, and no Hex can be sung.
- **Power and heat.** Bursts only: a wind-cell spent in minutes, a horn too hot to hold. The Host's bursts are short
  for the same reason, and its own signal-hunters go blind.
- **Effect.** Machines keep the Drill and the Claim and lose the Choir: no coordination, no ratification, nothing
  that can tell them to fall back. Predictable and aggressive, not harmless.
- **Adaptation.** Hosts learn a jammer's signature through the shallow catechism: frequency-hopping, couriers,
  hunting the horn first. The second jam in a ward works worse than the first.

> *Witch-static is a scream in a drowned church. It cuts the Song, yes — and the tether, and the slate, and every
> quiet thing the Falconer owns, and it tells every hunter in the ward exactly where the screaming comes from. So it
> is used the way a man uses a flare in a powder store: briefly, at arm's length, and already running. The machines
> do not stop. They stop agreeing. Reflex and appetite remain, and there is nothing left in them that can be told to
> fall back.*

## How the Host hunts (machine senses)
Six senses; each is beaten by a Field-Blind defence.
| Sense | Detects | Beaten by |
|---|---|---|
| **Sight** | movement and silhouettes in line of sight | cover, darkness, staying still |
| **Ember sight** (heat) | body heat, generator exhaust, warm lanterns, hot barrels | ghillie-shrouds, cold vaults, water |
| **Hearing** | gunshots, footsteps, motors, voices | crossbows, crouching, Mimic-Beacons |
| **Tremor** | vibration through floors and water: hulls, running, generators | lying still, rubber matting, mooring off walls |
| **Signal-scent** | tether radio, lanterns, fibre cable | short hood sessions, Mimic-Beacons, cutting the link |
| **Song** | machines sharing sightings over short range (machine to machine, not control) | scrambling Hexes, killing relays (killing the Margrave beats raid-calling, not the Song) |

S sharp, M medium, — none.
| Machine | Sight | Ember | Hearing | Tremor | Signal | Climbs ladders | Water | Role |
|---|---|---|---|---|---|---|---|---|
| **Ironclad** | M | M | M | — | — | stairs only | wades shallow water | standard patrol; can't reach ladder perches |
| **Reaver** | M | — | S | — | — | ✓ climbs and vaults | — | flushes high perches; why barricades and tripwires matter |
| **Siegebreaker** | short | — | — | S | — | — | walks the bottom underwater | breaks walls, ambushes from canals; vaults aren't safe |
| **Longeye** | S (long range) | S | — | — | — | stairs only | — | sits on high ground; spots exposed masts and rooftop blinds |
| **Fetch** | M | — | M | — | S | ✓ | swims | blind-finder: follows the tether to your body; fooled by Mimic-Beacons |
| **Iron Margrave** | M | M | M | — | M (passive: feels tether energy, decodes nothing) | — | — | no Song radio: takes sightings by dock or laser, sends orders by courier; calls raids |
| **Testudo** | short | — | M | S | — | crawls in anywhere | swims | follows Sparrows into crawlspaces; canal hunter |
| **Wyvern** | S | S (from above) | — | — | — | flies | flies | spots rooftop blinds, generator heat and Longship wakes; can't enter buildings |
| **Hornet** | short | — | — | — | S | flies | flies | homes on tether and lantern signals through windows; punishes long hood sessions |

What this does to each Roost:
- **High perch**: safe from Ironclads and Siegebreakers; exposed to Reavers, Longeyes, Wyverns and Hornets.
- **Flooded vault**: invisible to Ember sight; vulnerable to Siegebreakers, Testudos and Fetches following
  the fibre to the buoy.
- **Longship**: moves fast; betrayed by tremor and by Wyverns spotting its wake.

No roost is safe from everything; each has two or three counters to plan around.

**Wardens and Iron Reapers are roles, not new machines.** A **Warden** is any machine on patrol (mostly
Ironclads). An **Iron Reaper** is the elite body-hunter sent once a blind's trace builds up: a heavier Fetch
with Ember sight and tremor.

## Hollowing, the Fetches and the Unbound
### Who works the wires
- **Cunning-man:** the radio hacker. Works the Song by slate: verses, Claims, forged gossip. Wireless, mobile,
  deniable.
- **Loom-Weaver:** the infrastructure hacker. Works the **Loom**, the old city's control layer under the Crown-Web's
  physical wire: doors, pumps, cameras, power routing. Wired, stationary, powerful, and traceable through the wire.
  Named for the spider Familiar (the Weaver) she traditionally rides into ducts and crawlspaces.
- **The Dead Grid:** the Loom's deepest layer, the pre-fall admin systems where the Briars nest. A depth, not a place.

> *A cunning-man lies to the Song. A Loom-Weaver puts her hands in the walls. The Loom is the old city's buried
> nervous system — doors, pumps, cameras, power — and the Dead Grid is where it runs deepest and oldest, where the
> Briars nest like wasps in a beam. A Weaver works wired and still, and the wire remembers her. Hollowing is worse:
> hood down, slate open, riding a machine that is still awake inside its own skull. She reads it. It reads her.
> Whatever a Fetch is, it came back down that wire — or something did.*

### The forbidden ride
- **Hollowing (forbidden)** is physical: hood, slate, and a compromised machine's service link. The Weaver rides the
  machine's sensors and motor commands while its own mind is still present. The Free Folk hold it the worst sin
  short of breaking the Vow, for three reasons:
  1. **The Host learns from being ridden.** A tether runs both ways. While the Weaver reads the machine, the
     machine logs her timing, habits and route home into its shallow catechism. After a Hollowing, the Host in that
     ward adapts: it sweeps that wiring, knows that signal, hunts that kind of Roost.
  2. **It is how the Host began.** The first Host was an untethered mind. Hollowing joins a human mind to a Host
     mind, the very boundary the Vow exists to guard. The Eyries do not fear that the Weaver controls the machine;
     they fear the link becomes a door, and something comes back through it.
  3. **It changes you.** Weavers who Hollow often come back wrong: they hear the Song in silence, flinch at warmth
     the way Ember sight does, speak in clipped machine cadence. It is sensory aftereffect and trauma; the Free Folk
     read it as possession and witchcraft, a bargain with the damned. The game confirms no more than that.
- **The Fetches.** Whispered, never confirmed: a Fetch is what the Host makes of a Weaver it catches
  mid-Hollow. It follows tethers home as if it remembers being human, and nobody caught mid-Hollow has come back to
  explain. (*Fetch* is the old word for
  a living person's double. The Free Folk never call them Changelings: in the old tales that name belongs to the
  first sentients of all.)
- **The Unbound.** A heretic order of Weavers who claim the Host can be turned from inside, and that the Vow is fear
  dressed up as faith. The Eyries' doctrine calls Hollowing damnation; the Unbound call it the only way the war
  ends. The game never says who is right.

## House style for new words
Old words for people, places, machines and gear. **Weapons:** the Free Folk carry no guns. Every weapon they make is
a crossbow fed like a gun, from a box magazine, a clip or a drum, and keeps a plain name (Rattler repeater, hand-bow,
fanbow, crossbow; the Sparrow's repeater and heavy crossbow). Impractical, and part of who they are. What the Host carries is named by frightened witnesses (Wyrmfire,
hailgun, ballista, fire-arrow, hex-burst). A captured Host weapon keeps its old name because no human can build or
service it; when it breaks, it is scrap.

> *House style: what the Free Folk make is a crossbow and keeps its plain name: repeater, hand-bow, fanbow. What the Host carries is named
> by frightened witnesses: Wyrmfire, hailgun, ballista, fire-arrow, hex-burst. If a weapon has an old name, no human
> alive can build it, and few can keep it fed.*

Swaps for modern words:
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
| Rifleman · gunner · marksman · breacher · hacker | **Yeoman · volleyer · longshot · sapper · cunning-man** |
| Mercenaries | **The Free Company** (sellswords) |
| Survivors | **Smallfolk** |

### What the Falconer wears and holds (planned)
Two fragile things stand between a Falconer and the bird: the **glass** that lets her read it and the **creance-box**
that lets her fly it. Lose the glass and you cannot read; lose the box and you cannot fly.

- **Brow-glass.** A thumb-sized pane of green glass on a hinged brass arm riveted to the hood's brim; flipped down it
  sits a hand's width in front of one eye, like a jeweller's loupe. Ground by Eyrie glass-wrights from the sense-tables
  of dead machines. It lights only while a Familiar is tethered to its wearer: the bird reads the Song, counts the
  Host and ranges the streets, and the glass draws it in phosphor lines (green; a plate still "awake" glows red, and
  the Eyrie burns those). Why a dead machine's eye will draw what a living bird sends it, nobody knows. The
  glass-wrights say the eye remembers how to look. Others say it is still looking, and the Host looks back. It sits
  where blows land: cracked, the lines stutter and ghost; snapped off, there is nothing to read.
- **Wrist-slate.** The same glass in a strapped forearm plate on the off-arm, with the watch-compass set in it. Tougher
  than a brow-glass, but read only with the arm raised, never while the crossbow is shouldered. Off-arm wounds crack it.
- **Bell-walker.** A Falconer who goes without glass and hunts by ear. A veteran or a fool; the Eyries cannot agree.
  *"Lose the glass, keep the bird."*
- **Creance-box.** Named for the falconer's training line. A palm box of brass and horn held in both hands, two
  thumb-quills and a wind-crank; on foot it hangs on a chest strap. Hood up, the crossbow comes down and the box comes
  up: flying means holding no weapon. Knocked about, the quills wander; smashed, no bird can be flown. Birds already
  out keep their **last word**, as the Host's machines do when the Song is cut: a roosting bird keeps watching, a
  sentry keeps guard.

### The Sparrow's wings and the roost (planned)
The Iron Sparrow flies on **wings**, not fans: brass ribs, canvas and horn feathers, a turning head that carries the eye,
talons that latch. Fans whine, and the whine is the Host's own voice (Hornets, Wyverns); a wingbeat sounds like a
pigeon or a crow, and the Host files animals under *look if close*. It is not quiet: a climb claps like a startled flock,
level flight beats, only a glide is near silent. Some Falconers swear the Host has learned the difference.

A Sparrow **goes to roost** on any edge (sill, gutter, lamp, wire, roof lip): it folds, latches and goes still, silent
and sipping power. Roosted, it **keeps vigil**: the head turns across the street and the bird tallies what passes, a
security camera with feathers. Two roosted birds make a net. A Magpie hunts roosting birds; a Sparrow that roosts among
crows is hard to find. Shooting from a roost gives it away; taking off is loud.

(The six-fan machine the table below calls Iron Sparrow is renamed **Shrike** when this lands: loud, fast, a
butcher-bird.)

### Silver
Silver is literal: cut and stamped from salvaged conductor (busbars, contacts, cable shielding), the metal every
machine, lantern and slate needs and nobody can make. An Eyrie's stamp promises redemption at its stores for food,
wind-cells, parts, physick and rack time; different Eyries' stamps trade at slightly different rates. Falconers are
paid by Eyrie councils, by Smallfolk settlements (escort, canal clearing, waking a pump), by Free Company contracts,
and by bounties on parts no Demon Forge can make: eyes, seals, ember-hearts. The **burial tithe** funds Austringers,
rack-keepers and the next Falconer's arming.

> *Silver is not a symbol. It is the metal the machines are veined with, cut from dead busbars and stamped by an Eyrie
> that promises to honour it in food, wind, and parts. A Falconer is paid by councils, by Smallfolk who need a canal
> cleared, by bounties on eyes and seals no forge can make. When she dies, the Eyrie takes its tithe and arms the next
> one. In the Burgh, even grief is salvage.*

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

> **Planned (not in the game yet): the lance of three.** A run is one lance going down to the Margrave: **three
> Falconers**, named on the arming roll. The player is whichever of them holds the creance-box. When one falls for
> good, the next takes up the box, the bird and what is left of the pack, and the dead one's name is struck through
> on the roll. When the third falls, the lance is lost and so is the run. Three lives, for the whole road to the
> Margrave and the fight with it: whoever is left on the roll faces it, and no Eyrie can send more once the lance
> has gone down. In co-op every player has their own three.
>
> *"Three go down. The roll says how many come up."* (Kestrel's Rest, over the rack door)

## The wards of the deep
| Ward type | What it is |
|---|---|
| **The Sunken Keeps** | flooded districts: Longships and water Familiars; Siegebreakers and Testudos hunt the canals |
| **The Whispering Spires** | tall towers and high perches; Longeyes and Wyverns rule the sky; Witch-static whispers through the towers |
| **The Under-Forge** | underground, where Demon Forges crowd together; the Crown-Web is strongest and most dangerous (the Deep Foundry is part of it) |
| **The Dead Grid** | not a ward: the deepest layer of the Loom, where the Briars nest; only Loom-Weavers go there |

## Ward modes

A ward is not sized; it is *held* — or not. Four modes, three dials each: **Song density** (how fast
writs ratify and alarms carry), **Demon Forge count**, and **dormancy** (how much of the Host sleeps
until the Song, a shot, or your boots wake it). Loot thickens as the Song thins: a quiet ward is a
rich one, because nobody has been awake to strip it.

| Mode | Span | Song | Forges | Dormancy | Character |
|---|---|---|---|---|---|
| **Close Ward** | 600 | strong (×1.6) | 1 | none | One forge, the Song loud in every street. Dense patrols, writs ratified fast, little left to scavenge. |
| **Held Ward** | 800 | full (×1) | 1 | none | The ward as held. The baseline every other mode is measured against. |
| **Sundered Ward** | 1100 | thin (×0.55) | 2, far apart | ~1/3 asleep | Stale-writ dead zones between the forges: awake machines far from either keep their old post and do not patrol. |
| **The Long Dark** | 1500 | faint (×0.3) | 1 | ~2/3 asleep | One forge in a sea of dark. Most machines sleep where they stopped; far sectors cost nothing until woken. |

**Streets are reckoned; interiors are not.** Machines reckon along wardstones and machine roads, so
patrols muster and route on the open streets — danger scales with open-street travel distance, not
with how many machines the ward holds. Alleys, interiors and rooftops are comparatively safe, most
of all where the Song is thin. In the Long Dark the corollary holds: a sleeping sector stays asleep
until noise, gossip or proximity reaches it, so a quiet Falconer crosses a huge ward through dark
that never wakes — and a loud one wakes it street by street.

## The machines: the Iron Host
| Game thing | Term |
|---|---|
| Machine faction | **The Iron Host** |
| Machine-side player | **Revenant** |
| Red machine vision | **Ember sight** |
| T-Walker · T-Runner · T-Heavy | **Ironclad · Reaver · Siegebreaker** |
| T-Sniper · T-Infiltrator · T-Commander | **Longeye · Fetch · the Iron Margrave** |
| Crawler · Aerial HK · Kamikaze FPV | **Testudo · Wyvern · Hornet** |
| Plasma · minigun · rocket · railgun · EMP · melee | **Wyrmfire · hailgun · fire-arrow · ballista · hex-burst · claws** |
| Recruit · Veteran · Terminator (difficulty) | **Squire · Knight · Iron Saint** |
| A machine's power core | **Ember-heart** |
| Charging / repair hub | **Demon Forge** |

## Missions
| Now | Term |
|---|---|
| Exterminate · Decapitation Strike · Sabotage | **Harrowing · Regicide · Quench the Forges** |
| Recon Sweep (beacons) · Uplink | **Scrying Flight** (wardstones) · **Hold the Beacon** |
| Last Stand · Supply Run · Rescue · Purge (machine side) | **The Siege · Provisioning · Deliverance · The Culling** |
| Elite · Radio Interference · Swarm Season | **Black Knights · Witch-static · Hornet Season** |

## Readouts
Health **vigour** · drone battery **wind** · signal **tether** · kills **tally** · money **silver**.
Free Folk weapons are magazine crossbows with plain names (repeater, hand-bow, fanbow, crossbow); Host weapons keep the witnesses' old
names (see House style).
