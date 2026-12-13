---
title: "Mid-Game Without the Hitch"
excerpt: "Map-slot restores, mid-game mesh loads, flowing water, big battles, and 300-settler panels used to pile freezes into the same play session. This ship slices restore work, preloads assets, ports water to Rust, and cuts per-frame HUD and remodel cost."
date: "2026-12-13"
author: "Provincia Dev Team"
tags:
  - performance
  - water
  - combat
  - ui
coverImage: "/devtalks/mid-game-without-the-hitch/cover.png"
---

Mid-game used to feel fine until you switched maps, opened a full roster panel, or kept a wet colony running under a crowded camera. Freezes stacked from different systems. This ship targets those stalls together so a large settlement stays playable while you build, fight, and manage.

![Busy mid-game streets — the density that used to hitch on restore and panels](/devtalks/mid-game-without-the-hitch/cover.png)

## Map slots and mid-game loads

World restore and building rebuild no longer run as one blocking gulp. Sub-phases slice across frames, planting-zone lookups stay cached, and save preflight/serialization avoid the stalls that used to freeze the hand-off between map slots. Colonist and building GLBs plus stone-hut wheels preload in the background, agent feet offsets stay cached, and render warmup expands without mutating shared materials — so walking into a settled colony hitch less on cold meshes.

![Settlement orbit — switching maps and warming assets without locking the frame](/devtalks/mid-game-without-the-hitch/settlement.png)

## Water, terrain, and big fights

Water simulation and mesh work now ship as Rust GDExtensions (`water_sim_rs`, `water_mesh_rs`) with parity tests, skipping unchanged current uploads. Terrain chunk culling and rebuilds are tighter, underground-only fill stops casting useless shadows, and path/tree shader and lighting updates do less redundant work. On the raid apron, combat animation and distant batches combine MultiMesh surfaces, dirty groups stay tracked, soldier markers share meshes, and teardown is budgeted so a big fight does not tear the frame apart on exit.

![Flowing water where script mesh work used to dominate the step](/devtalks/mid-game-without-the-hitch/water.png)

![Raid overview — batched soldiers and a quieter battle teardown](/devtalks/mid-game-without-the-hitch/battle.png)

## Panels and remodel on a full roster

Unicode symbol shaping in the HUD is replaced with cached glyph icons. The colonist list streams rows, goals cache placement counts by `placement_version`, and the stats recorder plus minimap skip redundant registry reloads. Remodel on a ~500-settler colony batches decorative trees into spatial MultiMesh chunks, builds the housing zone map in Rust, and trims problem-alert, housing allocation, window glow, and status overlay work so district edits stop spiking every frame.

![Stats and colony panels that used to reshape the whole roster at once](/devtalks/mid-game-without-the-hitch/stats.png)

## What to feel in a build

- Switch map slots on a settled colony — restore should breathe across frames instead of freezing for a beat.
- Keep a wet map under camera motion — water and terrain should stay quieter while you pan.
- Open a raid and leave it — soldiers and teardown should hitch less than before.
- Open the colonist list / stats on a 200–300 settler save, then remodel housing — panels and trees should not spike the frame the way they did.
