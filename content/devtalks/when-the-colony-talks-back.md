---
title: "Colony Feedback, Battle Cards, and Continuous Water"
excerpt: "Settlers carry thought badges, problem alerts jump straight to stalled sites, battles gain bronze unit cards and cavalry charges, and water renders as one continuous sheet."
date: "2026-10-07"
author: "Provincia Dev Team"
tags:
  - ui
  - combat
  - water
  - colony
coverImage: "/devtalks/when-the-colony-talks-back/juice.png"
---

This week's changes focus on readability across the whole game: making the colony report its own problems, giving battles clear unit cards and cavalry charges, and replacing tiled water quads with a continuous surface.

![Building placement settle and sand dust plume in a Roman district](/devtalks/when-the-colony-talks-back/juice.png)

## A colony that reports itself

You should not have to click ten huts to find out why production slowed down. At mid zoom, colonists now carry small thought badges showing needs, work, sleep, and the specific material they are hauling, fading out cleanly when you zoom far away. On the right edge of the screen, a problem-alert stack flags disconnected roads, unstaffed buildings, and starved workshops. Clicking an alert moves the camera to the site and highlights it.

![Problem-alert stack on the colony HUD](/devtalks/when-the-colony-talks-back/alerts.png)

Placing or removing buildings triggers a short settle animation and dust plume, while construction progress and deliveries pop up in-world. Pressing **J** opens a compact Colony Statistics panel above the build dock with population, happiness, military, and production graphs. Hovering a building shows a quick fact card, mornings with notable events show a brief dawn recap card, shift-click queues repeat placements, windows glow at dusk, and ambient world audio plays under the music.

![Colony Statistics panel open above the build dock](/devtalks/when-the-colony-talks-back/stats.png)

## Bronze unit cards, cavalry, and raid roles

Battles now use a centered bronze unit strip with live portrait busts, hotkeys, troop counts, and health bars. Clicking either a card or a soldier selects the whole squad. Selected formations display gold-rimmed ground pads with facing chevrons and tall faction standards so lines remain readable from above.

![Bronze battle unit cards with live portraits and faction emblem](/devtalks/when-the-colony-talks-back/unit-cards.png)

Equites and barbarian horsemen share infantry move and attack orders, building speed into a lance-bonus charge that punches through ranks before cycling back. On the attacker side, a deterministic raid commander assigns squads to pin, flank, reinforce, screen, or siege instead of clumping every raider onto one target.

![Formation ground pads, facing chevrons, and faction standards](/devtalks/when-the-colony-talks-back/formation-markers.png)

## Water as one continuous sheet

Water visuals moved from per-cell teal tiles to one blended surface shader. The shader smooths depth across neighboring cells and measures distance to dry banks, grading shallow shores softly into deeper water with gentle drift. Ditches pick up downhill current lanes along the cut, and aqueduct troughs keep the same water surface neatly inside their stone lips.

![Continuous water sheet inside a stone aqueduct trough](/devtalks/when-the-colony-talks-back/water-sheet.png)
