---
title: "Any Order Unlocks the Raid"
excerpt: "The first tutorial raid used to wait for a formation drag before Fight unlocked. Any garrison order now counts, the sim pauses when the window loses focus, and mirrored MultiMesh buildings no longer flash their dark roof undersides."
date: "2026-12-17"
author: "Provincia Dev Team"
tags:
  - tutorial
  - raids
  - polish
coverImage: "/devtalks/any-order-unlocks-the-raid/cover.png"
---

The first tutorial raid freezes the fight until you command the garrison. That gate used to listen only for a formation line drag — a short right-click move left you staring at a locked Fight button. Every player deploy order now unlocks it: move, attack squad, attack point, or formation drag.

![Raid apron — the first garrison command should open Fight](/devtalks/any-order-unlocks-the-raid/cover.png)

## Deploy however you like

Battle director move, attack, and formation-drag paths all notify the tutorial the same way. The cinematic still waits for a real order, but it no longer cares which gesture you used. If you already play raids by pecking short move orders, the tutorial matches that habit.

## Pause when you leave the window

Alt-tabbing, clicking another app, or losing OS focus now pauses the sim until the window is focused again. Headless runs stay unaffected. Saves written while unfocused do not store that pause, so a quicksave taken mid-alt-tab does not load stuck paused.

![Settlement orbit — the colony waits while the window is unfocused](/devtalks/any-order-unlocks-the-raid/settlement.png)

## Mirrored roofs stay outside-in

Flipped warehouses and other mirrored placements share MultiMesh buckets. Godot does not flip face culling per MultiMesh instance, so a negative-determinant transform used to draw roof undersides and dark interiors. Flipped buckets now bake a mesh pre-mirrored on local X with reversed winding, keep a positive instance determinant, and keep materials (window glow included).

![Production buildings — mirrored faces should read as roofs, not insides](/devtalks/any-order-unlocks-the-raid/buildings.png)

## What to feel in a build

- On the first tutorial raid, issue any garrison order (even a short RMB move) — Fight should unlock without a formation drag.
- Alt-tab away from the game — the world should freeze until you return; a save taken while unfocused should not load paused.
- Place or view mirrored warehouses on a batched colony — roofs and walls should face outward, not show dark undersides.
