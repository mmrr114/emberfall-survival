# emberfall-survival

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/mmrr114/emberfall-survival/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/mmrr114/emberfall-survival/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

EMBERFALL: Last Light of the Hollow — an original 2D top-down survival game in plain JavaScript (no libraries, no build step, no network requests; every sprite is drawn in code and every sound is synthesised with WebAudio).

You are the last lantern-keeper of the Hollow, a valley where the light went out a generation ago. By day you gather wood, stone and berries, cook at your campfire and build — campfires, a lean-to shelter, torches. By night the Hollow Shades hunt anything that glows. Your goal is written on the title screen: **recover the 3 Ember Shards scattered across the valley and relight the stone beacon**.

## The world

- **Four lands** in one seamless, seed-generated valley: the green **Emberwood**, snowy **Frostmere** with its frozen pond, the **Ashen Dunes** of dead trees and bones, and the mushroom-lit swamps of **Mirefen** — each with its own wildlife (ember deer, frost hares, ash foxes, mossback tortoises).
- **Living time and weather**: a full day/night cycle, dynamic weather (clear skies, rain that shrinks your fires, drifting fog, falling embers), and a **Blood Moon** every third night, when the dark comes faster and hungrier.
- **Ember Arts**: your lantern holds old magic. Refill its Emberlight at any friendly fire, fire **Ember Bolts** (Q), and — once you have read three of the six **Keeper's Tablets** scattered in the wilds — unleash the **Lantern Surge** (Space).

## The peoples of the Hollow

Nine named characters, most of them women, from eight peoples — moon elves, wood elves, blood elves, dark elves, the winged folk, the deep-sea folk, demons and demi-humans — each with dialogue, a place in the world, and something to ask of you:

- **Moss**, the herbalist — trade berries for her **Ember Charm**, and wood for her stew.
- **Bram**, the previous keeper's ghost — he haunts the beacon at night, points you toward the shards, and gives you **Pip**, a firefly sprite who follows you, lights your way and celebrates your finds.
- **Seraphine**, Duchess of the Ember Court — a proud noblewoman holding court in a ruined pavilion; a dish fit for a duchess earns her **Starlight Brooch**.
- **Yuki**, the frost-shrine maiden — moonpetals for her **Frostbell** and a cup of spirit tea.
- **Sally**, the demi-human scavenger — stone buys spice cake, and once, a **Sunshard Glass** that can call the dawn.
- **Lunara**, moon-elf priestess; **Sylvaris**, wood-elf ranger; **Kaelith**, dark-elf night merchant; **Aurelia** of the winged folk — veils, quivers, night sight and wind-taught feet.

And three of the Hollow's peoples come to you as enemies first. The **Lost Ones** — Mireille the blood-elf huntress, Nerissa the deep-sea siren, Lilith the ember imp — hunt you on successive nights alongside Night Wraiths and Fen Lurkers. Fight one down to her last strength and she will waver: offer what she craves, and she joins you as a fighting companion. Refuse, or strike her down, and she is gone for good.

## Systems

- **Status panel (C)**: health, hunger and Emberlight; your shards and days; every passive charm you own; your active **status effects** — Warmth, Well-Fed, Tea Swiftness, Chilled, Drenched, Gloom-Touched, Night Sight and more; your companions; and every open quest with its progress.
- **Crafting & cooking, warmth and shelter, a minimap with biome tints, contextual hints, and a score for the days you survive** — plus a victory screen for the keeper who relights the Hollow.

**Controls**: WASD / arrows move · Shift sprint · E gather / talk / read · F eat & cook · B build (1 campfire, 2 shelter, 3 torch) · Q Ember Bolt · Space Lantern Surge · X Sunshard Glass · C status panel · P / Esc pause · M mute · R restart.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in a desktop browser
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=9v29113d&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
