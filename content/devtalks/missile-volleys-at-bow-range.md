---
title: "Missile Volleys and Seamless Music"
excerpt: "Archers hold bow range with deterministic line-of-fire rules, barbarian hunters wear modular bow gear, winter terrain gets snowy dry fields, and music beds crossfade cleanly."
date: "2026-08-12"
author: "Provincia Dev Team"
tags:
  - combat
  - missiles
  - audio
  - polish
coverImage: "/devtalks/missile-volleys-at-bow-range/cover.png"
---

Ranged units on the settlement apron now behave like archers instead of infantry who fire once and charge. Alongside ranged combat and winter terrain styling, this week's pass also removes audible seams from colony music and fixes several Jobs and placement rough edges.

![Barbarian hunters firing a volley toward Roman lines](/devtalks/missile-volleys-at-bow-range/cover.png)

## Holding standoff at bow range

Previously, missile squads shared melee contact logic. Once they reached bow distance, close-quarters charge behavior triggered and archers jogged straight into swords after their first shot.

Missile squads now skip melee-contact charging and hold a dedicated ranged standoff (14 m default bow range). They march cleanly to their firing line, wait until living archers settle on their formation slots, and hold position while targets shift within bow range.

## Deterministic shots and corridor blocking

Combat in Provincia stays fully deterministic, with no dice rolls. Clear shots apply standard damage plus a rear-sector bonus when hitting from behind. If another unit stands in the firing corridor, the shot is blocked. Rear ranks inside the same missile squad do not block their own front rank, so deep archer formations can still fire full volleys while friendly or enemy infantry in front shield targets behind them.

![Close view of wood-and-iron arrows in flight](/devtalks/missile-volleys-at-bow-range/volley-close.png)

Arrows render as slender 0.34 m wooden shafts with small iron tips and subtle fletching so volleys read clearly without looking like thick debug lines. Barbarian hunters also use a modular leather and bow loadout rather than reusing the shield-bearing infantry mesh.

![Wide view of a ranged clash on the settlement apron](/devtalks/missile-volleys-at-bow-range/apron-overview.png)

## Winter ground and seamless music loops

Seasonal terrain palettes now give winter moist olive riverbanks paired with snow-dusted dry fields, making winter visually distinct across the same terrace grid.

On the audio side, day, night, title, and combat music tracks no longer hard-loop at the end of the file. Instead, `AudioDirector` overlaps the tail of each track into a fresh copy on a spare player using a 6-second equal-power crossfade, keeping loudness steady through the join. Switching between day, night, and combat keeps its own mode crossfade.

![Golden-hour settlement under the colony music bed](/devtalks/missile-volleys-at-bow-range/golden-hour.png)

## Jobs and placement polish

- Dragging a row in the Jobs panel into the empty space below the last entry now commits cleanly, and pressing Escape cancels the drag.
- Workshop ghosts give specific placement messages (*Place in water* or *Raise path 1 above workshop*) when water-wheel rules are not met.
- Build dock tabs stay populated across frame reloads, and leaving a category clears lingering tooltips.
