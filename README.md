# Daggerfall Forever

> This project woudn't have existed without the original Daggerfall team, Interkarma, DFU modding community, and DFO team. Thank you all for gifting me a foundation for making my dream come true!

A fork of DFO focused on modular single-player experience. The aim is to bring DFO to proper single-player, add new gameplay features, and make everything customizable. 

---

Discord link: [https://discord.gg/HVGrJFmYa](https://discord.gg/RfuV5ADGh4)

---

## Vision
To make a single-player, client-based, modular and highly customizable version of DFO with:
* Selected online features playable offline and toggleable in settings (firmament, gathering and crafting, player housing, 24/7 city infrastructure).
* Selected online features disabled (world events, boss raids, shop, armory).
* Add new gameplay features, tweaks, and polish while maintaining granular customization.

To allow players create their own custom-tailored experience in an easy and simple way. By default, this version will come pre-customized with the focus on immersion - but again, everything is customizable.  

---

## Why this vision
DFO to me is actually still great, but I also don't like the MMOization and monetization focus of it.

Their initial direction (mod integration) was my dream game, but they diverted from it to something I don't enjoy. I still respect the developers and am grateful to them for providing an amazing foundation.

What I highly value is the ease of setting it up for actual play. In DFU I probably spent more time setting up and maintaining my modlist than playing it. Still an amazing experience, thank you Interkarma and modders! You did something legendary!

DFO team solved it by providing an easy to install package that you tweak to your heart's content for half an hour and then just play.

DFO team also, in my point of view, delivered some truly great convenience and gameplay features:
* An auto-updating client with a launcher
* Easy localization
* Tons of settings
* Integration of beloved mods
* Modernized gameplay and controls
* Whole Tamriel
* Nice overworld travel (I'm already tired of it atm, but hey, it's toggleable!)
* Cross-platform architecture
* Optional usage of Morrowind assets

I love Daggerfall. I love DFU more. I love modded DFU the most. But I am tired of maintaining modlists. And I don't need Daggerfall to be an online game. It's fun, but to me not worth the cost.

And hey, I won't need monetization to sustain servers!

I want to make something that will be — to me — an ultimate version of Daggerfall, at least for now. And will share my results with you.

**Daggerfall is Forever. Your game, your rules. Open source, customizable, without any monetization and with additional features.**

---

## Open source
Yes. Always.

---

## AI disclosure
Yes. I understand that a lot of people won't like it.

I'm a game developer, both professional and hobbyist. In my indie projects I use AI, but the old way: as a chat bot. Not agentic. I consult how to make this and that, show it code, and ask to give me updates to my methods. That's my pipeline.

But this is not my codebase and I don't know JavaScript. I mainly work with Unreal Engine, since 2012, so C++. I have a degree in Software Engineering, but to make it happen not in 20 years, yes, I am doing this with agentic development: Google Antigravity in this case.

If that doesn't work for me, I'll switch back to my usual pipeline. But AI to me is an enabling tool — I won't be able to deliver my vision without using it in some form.

---

## Monetization
Nope. Never. Not even donations.

---

## Who am I
Name is Alex Uslavtsev, nickname is simply "13". I live in Ukraine, so yes, the war. With its consequences and lack of predictability.

I make my own games during the evenings and weekends, and have a small team as well. We did [Titans of the Past](https://store.steampowered.com/app/3098170/Titans_of_the_Past/) recently.

I also was one of the leaders of a CIS-based project called FOnline — a Fallout 2-based MMO from early 2000s.

Gamedev is my profession, hobby, and passion.

My main background is Game Design and Producing. I took a leadership track and now am working for one of Ukrainian gamedev companies.

My favorite games are DFU, Neverwinter Nights by BioWare (R.I.P. my dear), and Tales of Maj'Eyal.

I have a cat named Raccoon:

![Raccoon the cat](docs/images/raccoon.jpg)

I love doing stuff much more than talking about it.

---

## Collaboration
My idea is to make a foundation, then switch to collaboration with mod authors in the DFU community (in which I belong for years, but only as a silent reader): ask permission to integrate and consult if needed.

Pull requests are welcome, but tbh I somehow don't have much experience with Git. Was mostly using Perforce and some SVN back in the day. But if you want to help, I'll appreciate it.

---

## What is already done
* Launcher targets this repository.
* Saves are in its own app data folder.
* Removed monetization
* Partially removed online-related parts of the game
* The game is now purely offline (I'll look into coop later)
* Unified Bank of the Empire
* 'Reflex' (game speed) setting can be changed after character creation
* 24/7 City Infrastructure
* Much more Morrowing-related toggles
* Unlimited Screenshots
* Offline firmament
* Firmament offline
* Player housing like in online (toggleable
* Make fast travel first-person by default (toggleable)
* Add emergent city quests and more wilderness encounters (if mod authors allow) — Partially done (my own implementation)
* Make gathering and crafting playable offline (toggleable)e
* Family without Project Legacy
* Challengers (own system)  
  Encounters with NPC heroes that have heard about your deeds and want to challenge you. Like Revenants, they have perks and traits. Depending on your skills and stats, outcomes of meetings might differ (peaceful, combat, fleeing, etc.)
* Living Tamriel - my own analog of Power Struggle and DoomFeud mods (now in Beta, including Bandit Holdups & Underworld kin recognition)
* Procedural Mini-Locations (Mini-Dungeons) - 21 ephemeral overworld, underground, and sea-island sites across all 71 regions
* Smooth 2D Weapon Animation & Weapon Widget polish
* Necromancy and Lichdom
* Additional spell icons
* Very basic mod support - not DFU mods, but a custom solution
* Tamriel parity (the same functionality as in the Bay)
* Complete **Apotheosis: Path of CHIM** and 4X-lite gameplay (Living Religion: preaching, public miracle influence & Apostasy, and unique Champion auras; Hostile Champion Hunts & 3-choice Judgment; Travel Map Divine Influence overlay (`G`); 3-tier Endgame 4X Coalition/Total War; 3-Trial Avatar Gauntlet; **Pax Amaranth** Supreme Godhead & Sovereign Godly Weapon; full 26-language localization)
* Visual overhaul (Stages 1–4 lighting, dynamic player light shadows, surface micro-detail, AgX filmic grading, Dual-Kawase bloom, and optional FXAA/CAS/sun contact shadows — all toggleable in Graphics settings)
* Faster offline startup/save loading and broad FPS/stutter optimizations
* Quite a lot of QoL and polish

## FAQ

### Are my DFO saves safe?
Yes! This version has its own save folder. Your DFO offline saves and, obviously, online progress are safe. You can play both versions at the same time.

### Is it still an MMO?
No.

### Is it still multiplayer at all?
At this moment, no. Only offline, single-player experience.

I do not plan to support a persistent world, but will look into co-op / local servers after the single-player experience is stable. Probably by the end of 2027.

### Monetization?
No.

### Discord?
I plan to set up something very simple in Nov 2026.


## Credits
Based on DFO which is based on DFU which is based on Daggerfall. It's a fan non-commercial project.
Additional spell icons:
J. W. Bjerk (eleazzaar) -- www.jwbjerk.com/art 

Inspired by:
* Smooth Weapon Animation by Seluje (https://www.nexusmods.com/daggerfallunity/mods/1422) — independent clean-room reimplementation of the 2D weapon smoothing concept for Daggerfall Forever (no original code or assets included).
* Language Skills Overhaul by Macadaynu (https://www.nexusmods.com/daggerfallunity/mods/257) — independent clean-room reimplementation of pacified enemy interactions and language-skill roleplay for Daggerfall Forever (no original code or assets included).
