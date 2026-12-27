---
title: "Aqueducts, Colonists, and the Haul Board"
excerpt: "Aqueducts carry real grid water over terraced ground without acting as dams, while colonists drink from wet cells or cisterns and move goods through the haul board."
date: "2026-05-05"
author: "Provincia Dev Team"
tags:
  - aqueduct
  - colonists
  - logistics
  - simulation
coverImage: "/devtalks/aqueducts-on-a-terrace-grid/straight-run.png"
---

Roman aqueducts in Provincia are working infrastructure, not decorative props. They carry simulated water across terrace drops and tie directly into the daily loop of colonists drinking, hauling, and staffing workshops.

![Aqueduct loop framing a terraced district](/devtalks/aqueducts-on-a-terrace-grid/straight-run.png)

## Aqueducts on a terrace grid

When you drag an aqueduct run, the placer walks the grid polyline, sets deck height from the starting anchor, excavates where the run needs a cut, and stacks single or double-height arches to meet the ground below. Straight segments merge into batched runs, and bends switch to dedicated corner pieces so channels turn cleanly without overlapping geometry.

![Aqueduct corner from above](/devtalks/aqueducts-on-a-terrace-grid/corner.png)

Pier cells are marked permeable in `data/building_footprints.csv`, so water on the ground can still pass through the arches instead of backing up behind a solid stone wall. On the art side, aqueduct meshes use the PBR materials and UV maps exported directly from Blender, preserving stone coursing across merged sections instead of stretching textures over long spans.

![Stone tile reference beside an aqueduct module with preserved Blender UVs](/devtalks/aqueducts-on-a-terrace-grid/uv-preview.png)

## Colonists, thirst, and work rounds

Colonists spawn from the town hall, staff production buildings by day, and return to registered housing beds at night. Thirst is tied to the same world state as the aqueducts: settlers walk to reachable wet water cells or stocked cisterns to drink rather than pulling water out of thin air.

Happiness directly affects how fast people move and work. Across the happiness range, colonist speed scales smoothly from 0.5x at zero happiness up to 1.5x at full happiness, so meeting housing, water, food, and amenity needs shows up directly in shorter haul times.

![Colonist working at a colony site](/devtalks/aqueducts-on-a-terrace-grid/colonist-working.png)

## The haul board and production chain

When a workshop needs raw inputs or a construction site waits for timber and slabs, the haul board posts delivery jobs and ranks them as needs shift. The town hall acts as the early central stockpile, while dedicated storage and production huts share one colony material ledger.

![Production chain graph showing raw harvest and refined goods](/devtalks/aqueducts-on-a-terrace-grid/material-chain.png)

If a workshop stalls, you can open the Production Chain view to trace which raw materials feed each Tier 1 and Tier 2 building instead of hunting through individual inspectors. Reloading a save also clears stale job claims cleanly so settlers return to active work rather than freezing mid-delivery.
