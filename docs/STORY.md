# DEAD ROAD: The Ledger

Three story missions, about one to four minutes each, and one separate mission in the jungle. Together the three tell one story, and each can also be played alone. This page starts with the story, then the Desert mission; Warehouse and Ship follow at the end. Everything here is invented: the Sahrat Basin is not a real place, and the Red Column is not a real group.

## People

- **Wren**, call sign *Kite*. A lone sniper. Never speaks.
- **Oda**, on the radio from the town of Tel Amar. Heard only as subtitles. Warm and brief. Was taken once, years ago, and bought back.
- **The Broker.** The negotiator who "helped" Tel Amar when Oda was taken. He sells people and keeps a ledger of names and prices. Polite, never shouts. Heard from the Warehouse on, seen on the Ship.
- **The Red Column.** A militia: 14 terrorists in five trucks.
- **The hostages.** Six aid workers from Tel Amar. No weapons, no vests. Outlined in green in the scope.

## The story

| Part | Page before it | What Wren does | What it reveals |
|---|---|---|---|
| 1. Desert | The Dead Road | Stops the convoy, frees six | One man burns a book: a price list of 18 people |
| 2. Warehouse | The Night Shift | Frees six more | A voice on the radio, and Oda knows it |
| 3. Ship | The Broker | Finds the Broker among the crew | Only the green line tells the truth |
| End | The ledger | Crosses out the first name | It is Oda's |

"Start story" plays the three in order. The page before each mission is its loading screen. A story can be left and continued from the title screen.

**The ledger** is shown after every mission that was won: 18 handwritten names, six for each mission, the saved ones crossed out. The names and prices are in `src/game/story.ts`.

- If the clerk burned the book in the Desert, the names further down are burned until those people are home.
- The first line, above the 18, is covered by a stain and marked *paid*. Once all 18 are home it reads "Oda, Tel Amar", and the player crosses it out.
- Oda, then: All eighteen. His own copy of the book was in his coat, and the first line can be read now. That name is mine. I was the first one he sold. Cross it out for me.
- And after it: Thank you, Kite.

## Premise

The Red Column has taken six aid workers. Five trucks are carrying them, and stolen ammunition, down the only road across the basin. Locals call it the Dead Road. Wren is the only one close enough to stop them.

## Acts

| Act | Starts when | What happens | Ends when |
|---|---|---|---|
| 1. The Ridge | Mission start | Run to the crest, go prone, scope in | The convoy comes into view |
| 2. One Shot | Convoy in view | The trucks drive slowly. One bullet, hit or miss, stops all five | Every truck stands still |
| 3. The Rescue | Trucks stopped | Everyone gets down. Terrorists take cover, three of them behind a hostage. After 9 s, or 25 s without their spotter, they work out where Wren is and shoot back | No terrorist is left |
| End | | The hostages stand up. "HOSTAGES SAFE" and results | |

The kill that ends the mission is shown as a short slow-motion close-up.

**Losing:**

- Wren's bullet hits a hostage, even a wound.
- A blast Wren causes kills a hostage.
- Wren is killed.
- A truck passes the ruin because Wren never fired.

"Try again" starts on the crest with the convoy just coming into view.

## Four men who matter

Still 14 terrorists. These four are told apart by what they carry and do.

| Man | How to spot him | While he lives | When he falls |
|---|---|---|---|
| Spotter | Binoculars | They find Wren 9 s after the trucks stop or the alarm | They need 25 s, if they have not found Wren yet |
| Officer | Pistol, points with his left arm | About every 14 s he sends the others to different cover | They stand about for 5 s. If he fell before the alarm, they react 1 to 3 s later |
| Marksman | Long rifle. His scope glints for 3 s | Then one shot, worth 35 of 100 health. It hits 7 times in 10 if Wren stays put, 1 in 10 after moving 2 m. He stays up about 3 s more to look | No more such shots |
| Clerk (Desert, Warehouse) | Leather satchel. Burns the ledger beside his truck, or smashes the radio on a crate | The evidence is gone after 40 s of work | It is saved |

The evidence never decides whether the mission is won. It is kept only if the mission is won, and it helps in the next one:

- **Ledger, from the Desert:** at the Warehouse, Oda says where the spotter stands and calls every train after the first five seconds ahead.
- **Radio, from the Warehouse:** on the Ship, Oda warns early that the Broker is dressed as crew.

## Rules that keep it fair

- The green line shows through trucks, canvas and smoke. On Hard it shows through smoke only.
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

**The four men** (every map, when it happens)
- *Before the first shot:* Oda: One of them has binoculars. While he lives, they will find you fast.
- *Spotter falls before Wren is found:* Oda: That was their spotter. Now they'll need longer to find you.
- *First order:* Oda: The one who points is their officer. He moves them about.
- *Officer falls:* Oda: Their officer's down. They don't know what to do.
- *First glint:* Oda: A glint. He has you in his scope. Shoot him, or move.
- *Later glints:* Oda: There, the glint again.
- *Marksman falls after a glint:* Oda: That's their marksman gone.
- *Clerk starts, Desert:* Oda: He's burning something. Kite, that book. Don't let him finish.
- *Clerk falls in time, Desert:* Oda: The book's still there. We'll want to read that.
- *Ledger burned:* Oda: It's ash. Whatever was in it, he didn't want us to know.
- *Clerk starts, Warehouse:* Oda: He's smashing the radio. Kite, stop him before he's done.
- *Clerk falls in time, Warehouse:* Oda: Their radio still works. I'll listen in.
- *Radio smashed:* Oda: That radio's finished. We'll hear nothing from it now.

**With evidence from the mission before**, in place of the line about the binoculars
- *Warehouse, ledger saved:* Oda: Their posts are in the ledger. The spotter is on the office roof, on the left. I'll call the trains.
- *Before each later train:* Oda: Train coming. Get ready.
- *Ship, radio saved:* Oda: I kept their radio on. The Broker is aboard, and he is dressed as crew. Trust the green line.

**End**
- Oda: All six. Come home, Kite.

**Losses**
- Truck passes: They're past the ruin. We've lost them.
- Hostage shot: Kite... that was one of ours.
- Hostage killed by a blast: The blast caught one of ours.
- Wren dies: Kite? ...Kite, answer me.

## Warehouse and Ship

The same people and rules, without vehicles. Both missions have 14 terrorists and six hostages.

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
| 2. The Quiet | At the edge | Terrorists stand guard or patrol and suspect nothing. Wren can kill unnoticed while it is loud. There is no time limit | Someone hears a shot, or sees a man fall and shouts |
| 3. The Rescue | 0.9 s after the alarm | They run for cover, three of them to a hostage. After 9 s, or 25 s without their spotter, they work out where Wren is and shoot back | No terrorist is left |

**The quiet.** Every 37 s there are 12 s of noise: a goods train behind the hall, or the pump in the hold of the ship.

- A shot in the quiet is heard by everyone. A shot under the noise is not.
- Fuel drums burst at one hit. No noise covers that: everyone is alerted. It kills those right beside the drums and destroys the cover. No hostage starts within reach of any drums.
- A terrorist who faces a falling man within 22 m, with nothing solid between them, has seen it. He shouts after 3 s, unless Wren stops him first.
- The same happens when he comes within 8 m of a body and faces it, when a bullet lands within 5 m of him, or when he is hit and lives.
- Hostages give nothing away. All 14 can be killed without an alarm.

**Losing:** Wren's bullet hits a hostage, or Wren is killed. "Try again" starts at the edge.

## Jungle (outside the story)

A single mission at night, not part of the ledger. The rules are those of Warehouse and Ship, but with 20 terrorists: six hostages, the same three acts.

| | Jungle |
|---|---|
| Hostages | Six researchers, held in a camp |
| Place | The far bank of a river, 600 m away. Huts, a watchtower, stacks of logs, a camp fire |
| Wren | On a rock above the river, with night vision and a laser on the rifle |
| Light | Moon and stars, the fire, seven lanterns, two lit windows |
| Animals | Monkeys in the trees; capybaras, a tapir and a jaguar on the bank; caimans and herons in the river |
| Sound | Night insects. Howler monkeys cover a shot, 12 s in every 37 s |

- The bullet lands on the red dot of the laser, up to 670 m away.
- Eight monkeys sit in the trees. Shooting one while they howl adds 6 s of howling. In the quiet the shot is heard like any other.
- Lanterns and windows go out when hit. In the dark, a falling man is noticed only from close by.
- The other animals flee from bullets and can be shot. They change nothing in the mission.

New lines, all from Oda:

- "You won't see much out there. Press N for your night vision."
- "The laser is on. The bullet goes where the red dot is."
- "Hear the howler monkeys? While they howl, nobody will hear your rifle."
- "There's the camp. Twenty of them, and they don't know you're there."
- "That was a monkey, Kite. The rest will be loud for a while."
- "That was an animal, Kite. The men are in the camp."
- "Light out. In the dark they have to be close to see a man fall."

## The last man (Ship)

The Broker is one of the 14. He wears the clothes of the crew, has a pistol in the back of his belt, and has no green line.

- **Before the alarm** he stands beside the four hostages on the forward hatch, hands behind his back.
- **At the alarm** he kneels down at the end of their row, hands on his head. If all the others fall without an alarm, he kneels then.
- **He never shoots and never hurts anyone.** When a bullet lands close by, he ducks like the hostages. When the crosshair rests on him during the search, he takes out his pistol, and puts it away again if Wren looks elsewhere.
- **When the other 13 are dead**, the pump and the low tone stop, and the search begins. There is no time limit. Hitting a hostage still loses the mission.
- **If he falls earlier**, there is no search.

| When | Who | Line |
|---|---|---|
| Before the first shot, radio not saved | Oda | The Broker is on that ship. I would know his face. You won't see it from there. |
| Some time after they find Wren | The Broker | You again. I should have put you in the book. |
| Shot before the search | Oda | Crew clothes, and no green line. Kite, that was the Broker. |
| 13 dead, after 1 s | Oda | Thirteen. Where's the last one? |
| 5 s | Oda | Nobody has left that ship. Count our people again. |
| 12 s | The Broker | Take your time. One wrong shot, and you are in my line of work. |
| 26 s | Oda | Seven on their knees. We came for six. |
| 42 s | Oda | One of the seven has no green line. That one is him. |
| Found | Oda | That was him. And all six are alive. A boat's on its way. Come home, Kite. |

**Warehouse**, some time after they find Wren, or when four men are left:

- Unknown voice: You on the roof. Do you know what they pay for a sniper?
- Oda: I know that voice. He sat at my table. He got me home.

These two and the Broker's first line on the Ship wait until nobody is speaking and no scope is glinting. The Broker's lines are red, in italics and without a portrait.

Lines that differ from the Desert script:

| Line | Warehouse | Ship |
|---|---|---|
| `open1` | Kite, this is Oda. They took six people from the mill. The night shift. | Kite, this is Oda. They took the Marisol last night. Six crew are still aboard. |
| `open2` | They're holding them in the old warehouse. The whole front is open. | She's at anchor right in front of your platform. Nobody else can get near her. |
| `open3` | Get to the edge of the roof and get low. | Get to the edge of the deck and get low. |
| `sight1` | That's the place. Fourteen of them, and they don't know you're there. | There she is. Fourteen of them, and they don't know you're there. |
| `sight2` | A train runs behind the hall. While it passes, they won't hear your rifle. | They're pumping out the hold. While the pump runs, they won't hear your rifle. |
| `watch` | Pick a man nobody else is looking at. | Pick a man nobody else is looking at. |
| `unheard` | Nobody noticed that. | Nobody noticed that. |
| `seen` | He saw that. Stop him before he shouts. | He saw that. Stop him before he shouts. |
| `spotted` | They've found out. They're running for cover. | They've found out. They're running for cover. |
| `stopped` | They heard that. They're running for cover. | They heard that. They're running for cover. |
| `end` | All six. Come down off that roof, Kite. | All six. A boat's on its way to them. Come home, Kite. |
