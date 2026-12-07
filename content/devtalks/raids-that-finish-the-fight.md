---
title: "Raids That Finish the Fight"
excerpt: "Defending melee without a sword or spear used to hard-crash the raid a few seconds after contact. Combat clip libraries now install safely mid-battle."
date: "2026-12-07"
author: "Provincia Dev Team"
tags:
  - combat
  - raids
  - polish
coverImage: "/devtalks/raids-that-finish-the-fight/cover.png"
---

Raid battles were dying a few seconds after the lines met. Not a soft fail — a hard engine crash. The colony defending squad in the raid save often has no sword or spear in the weapon slot, so the first swing fell through to a fallback combat clip library. Installing that library while the soldier was still blending idle tore the AnimationPlayer apart.

![Melee contact on the apron — where the crash used to land](/devtalks/raids-that-finish-the-fight/cover.png)

## Stop the player before you grow its clip table

Godot 4.6 keeps raw pointers into the animation table for the current clip and every pending blend. Adding a library can grow that table and move it, so a playing player later reads freed memory. Both combat library installs — the kaykit pack and the unarmed fallback — now stop the player first, add the library, then resume the same clip at the same time. Combat timing and damage are unchanged; only the install path is safer.

![Clash mid — lines keep fighting instead of dying with the process](/devtalks/raids-that-finish-the-fight/clash.png)

## Also landed with this ship

- A manual play-session driver under `tools/playtest/` that boots the title path through tutorial, colony, raid, and campaign scenarios and fails on engine or script errors (dev tool only — not in CI).

![Apron overview — the fight should run to the end](/devtalks/raids-that-finish-the-fight/overview.png)

## What to feel in a build

- Start a raid where the home defending squad has no sword or spear equipped — contact should reach melee without a crash.
- Let the fight run past the first few swings; both sides keep animating.
- Timing and damage should match the previous build; only the mid-battle death is gone.
