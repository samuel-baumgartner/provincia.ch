---
title: "Ranks That Turn and March"
excerpt: "Formation drags face the direction you pull, rear and flank attacks re-slot in place without wheeling through bodies, soldiers slide instead of teleporting, and roads batch by chunk."
date: "2026-10-22"
author: "Provincia Dev Team"
tags:
  - combat
  - formation
  - colony
  - ui
coverImage: "/devtalks/ranks-that-turn-and-march/cover.png"
---

Unit cards and ground pads made squads easier to pick, but several movement quirks still made formations look stiff in motion. Reversing a drag sometimes kept the old facing, attacking behind a squad wheeled whole ranks through friendly soldiers, and men occasionally snapped onto slots instead of walking. This update fixes how formations turn and march, alongside a few colony-side cleanups.

![Roman and barbarian infantry ranks holding facing on open ground](/devtalks/ranks-that-turn-and-march/cover.png)

## Drag direction sets facing

Right-click dragging a formation line now treats the drag strictly as a directed front width. Pull left-to-right or right-to-left and the unit's facing flips accordingly, with no heuristic overriding your intended front. Preview spacing stays tied to each squad's own layout so narrow units do not stretch artificially across the field.

## Attack turns re-slot instead of wheeling through ranks

When an infantry squad is ordered to attack a target more than 45 degrees off its current facing, it keeps its center and assigns each living soldier to the nearest slot in the new facing. Men turn and step into position locally rather than marching through teammates to reach their old slot index. Cavalry skips this re-slot step so charging horsemen keep their momentum and impact path.

![Infantry reforming toward a flank threat using nearest-slot assignment](/devtalks/ranks-that-turn-and-march/attack-turn.png)

## Smooth marching without teleports

Locomotion enforces a strict movement cap (`max_speed * delta` on the ground plane) so soldiers always slide into place rather than popping across frames. Curved marches keep dressing cleanly until the squad anchor reaches its goal, yaw freezes on flank or rear contact so front ranks do not shear open, and loose melee contact enforces body separation so models do not stack inside opponents.

![Cavalry advancing in formation before impact](/devtalks/ranks-that-turn-and-march/cavalry.png)

## Roads, goals, and building changes

- **Building relocate removed:** in normal play, moving an existing building with its stockpile and workers intact is gone. Demolish and rebuild if you want a hut in a new spot.
- **Chunked road batching:** flat road slabs and curbs batch into per-chunk MultiMeshes (ramps remain individual meshes), cutting rebuild hitches when laying long streets.
- **Early goal order:** early colony goals now ask for planks before stone (`data/goals.csv`), matching the natural workshop progression.
- **Overhead status chips:** paused, unstaffed, and road-disconnected buildings share one connectivity snapshot per refresh so status icons stay accurate without extra path scans.

![Overhead status chips marking paused, unstaffed, and disconnected buildings](/devtalks/ranks-that-turn-and-march/status-chips.png)
