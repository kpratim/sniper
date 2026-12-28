# DEAD ROAD: The Hostages

Three missions, about one to four minutes each. The first part of this page is the Desert mission; Warehouse and Ship follow at the end. Everything here is invented: the Sahrat Basin is not a real place, and the Red Column is not a real group.

## People

- **Wren**, call sign *Kite*. A lone sniper. Never speaks.
- **Oda**, on the radio from the town of Tel Amar. Heard only as subtitles.
- **The Red Column.** A militia: 14 terrorists in five trucks.
- **The hostages.** Six aid workers from Tel Amar. No weapons, no vests. Outlined in green in the scope.

## Premise

The Red Column has taken six aid workers. Five trucks are carrying them, and stolen ammunition, down the only road across the basin. Locals call it the Dead Road. Wren is the only one close enough to stop them.

## Acts

| Act | Starts when | What happens | Ends when |
|---|---|---|---|
| 1. The Ridge | Mission start | Run to the crest, go prone, scope in | The convoy comes into view |
| 2. One Shot | Convoy in view | The trucks drive slowly. One bullet, hit or miss, stops all five | Every truck stands still |
| 3. The Rescue | Trucks stopped | Everyone gets down. Terrorists take cover, three of them behind a hostage. After 9 s they work out where Wren is and shoot back | No terrorist is left |
| End | | The hostages stand up. "HOSTAGES SAFE" and results | |

The kill that ends the mission is shown as a short slow-motion close-up.

**Losing:**

- Wren's bullet hits a hostage, even a wound.
- A blast Wren causes kills a hostage.
- Wren is killed.
- A truck passes the ruin because Wren never fired.

"Try again" starts on the crest with the convoy just coming into view.

## Rules that keep it fair

- The green line shows through trucks, canvas and smoke.
- A bullet that has already gone through a terrorist cannot hurt a hostage.
- Fuel and ammunition take four hits to blow up. Oda warns once when a hostage is beside them.
- Terrorists never kill a hostage.

## Radio script

The game reads these lines from `src/game/script.ts`; keep the two in step.

**Act 1**
- Oda: Kite, this is Oda. They have six of ours. Aid workers.
- Oda: Five trucks on the Dead Road. You are the only one close enough.
- Oda: Get to the crest and get low.

**Act 2**
- Oda: Dust on the road, right side. That's them.
- *No shot yet:* Oda: One shot, into the sand. They'll stop to look for you.
- *Truck near the ruin:* Oda: They're almost at the ruin. Kite, fire now.

**Act 3**
- Oda: They've stopped. Everyone's getting out.
- Oda: Green line means ours. Do not hit them.
- Oda: Some of them are hiding behind our people. Take your time.
- *Hostage beside fuel or ammunition:* Oda: Mind the fuel and the ammunition. Our people are right next to it.
- *Wren located:* Oda: They've worked out where you are. Stay low.
- *Three terrorists left:* Oda: Three left.

**End**
- Oda: All six. Come home, Kite.

**Losses**
- Truck passes: They're past the ruin. We've lost them.
- Hostage shot: Kite... that was one of ours.
- Hostage killed by a blast: The blast caught one of ours.
- Wren dies: Kite? ...Kite, answer me.

## Warehouse and Ship

The same people and rules, without vehicles, fuel or explosions. Every mission has 14 terrorists and six hostages.

| | Warehouse | Ship |
|---|---|---|
| Hostages | The night shift of a grain mill, six people | Six of the crew of the freighter *Marisol* |
| Place | An old storage hall. The front has been torn off | At anchor, side-on, crew held on the cargo hatches |
| Wren | On the roof of the old mill, 600 m away | On an abandoned gas platform, 600 m away |
| Light | Soon after sunrise, low sun shining into the hall, wet ground | Clear morning, blue sea |
| Sound | Little wind. Hits and shots in the hall echo | Swell round the platform legs, gusty wind, almost no echo |

| Act | Starts when | What happens | Ends when |
|---|---|---|---|
| 1. The Edge | Mission start | Run to the edge, go prone, scope in | Wren is at the edge |
| 2. First Shot | At the edge | Terrorists stand guard or patrol and suspect nothing. There is no time limit | Wren fires |
| 3. The Rescue | 0.9 s after the shot | They run for cover, three of them to a hostage. After 9 s they work out where Wren is and shoot back | No terrorist is left |

**Losing:** Wren's bullet hits a hostage, or Wren is killed. "Try again" starts at the edge.

Lines that differ from the Desert script:

| Line | Warehouse | Ship |
|---|---|---|
| `open1` | Kite, this is Oda. They took six people from the mill. The night shift. | Kite, this is Oda. They took the Marisol last night. Six crew are still aboard. |
| `open2` | They're holding them in the old warehouse. The whole front is open. | She's at anchor right in front of your platform. Nobody else can get near her. |
| `open3` | Get to the edge of the roof and get low. | Get to the edge of the deck and get low. |
| `sight1` | That's the place. Fourteen of them, and they don't know you're there. | There she is. Fourteen of them, and they don't know you're there. |
| `sight2` | Take your time with the first shot. After that they'll all run for cover. | Take your time with the first shot. After that they'll all run for cover. |
| `stopped` | They heard that. They're running for cover. | They heard that. They're running for cover. |
| `end` | All six. Come down off that roof, Kite. | All six. A boat's on its way to them. Come home, Kite. |
