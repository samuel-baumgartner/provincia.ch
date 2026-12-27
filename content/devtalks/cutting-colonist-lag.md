---
title: "Cutting Colonist Lag"
excerpt: "Idle and sleeping settlers stop updating unused animation clips, haul scoring uses cached door distances, and English tutorial text gets a plain-language rewrite."
date: "2026-09-14"
author: "Provincia Dev Team"
tags:
  - colonists
  - performance
  - tutorial
coverImage: "/devtalks/cutting-colonist-lag/cover.png"
---

As a settlement grows past a few dozen people, small per-settler costs start to add up into visible frame hitches. Two culprits stood out in profiles: animating settlers you could not see, and recomputing full walk paths every time a hauler scored available depots. This pass trims both and cleans up the tutorial text.

![Busy colony streets where idle animation and haul costs used to pile up](/devtalks/cutting-colonist-lag/cover.png)

## Stop animating settlers who are not walking

Previously, every colonist kept active animation state even when standing still, sleeping indoors, visiting an amenity, or tucked away during a raid. At night, the game was still ticking animation players for bodies hidden inside houses.

Colonist visuals now initialize lazily and keep idle settlers light until they start walking. When a settler sleeps, visits a building, or hides for a raid, per-frame agent processing and unused GLB animation players pause until they return to the street. Facing updates run only while a settler is moving, and inspector work tracking runs only while that panel is open.

## Faster haul job selection

When haulers picked their next task, the haul board used to score candidate depots by rebuilding full door-to-door walks. It now looks up distances from a cached door distance field in constant time. Once a high-priority construction delivery beats workshop import or export work, the board stops scanning lower-priority huts early.

![Settlement orbit over an active district](/devtalks/cutting-colonist-lag/settlement-orbit.png)

Building lookups also track a lightweight tree fingerprint instead of repeatedly sorting the Buildings node hierarchy on every query, rebuilding the cached list only when buildings are added or removed.

## Plain-speech tutorial pass

Alongside the performance work, English tutorial strings went through an editing pass for shorter sentences and plainer phrasing. Arrival guidance, placement hints, and raid briefings explain the exact same game rules without stiff filler.

![Housing districts growing beside an aqueduct](/devtalks/cutting-colonist-lag/housing-push.png)

## What to notice in a build

- Grow a colony to several dozen settlers and watch busy streets at mid zoom: crowds should move with fewer periodic stutters.
- Queue new construction alongside active workshop deliveries so haulers pick tasks cleanly without freezing the frame.
- Start a fresh tutorial colony to read the cleaner arrival and raid steps.
