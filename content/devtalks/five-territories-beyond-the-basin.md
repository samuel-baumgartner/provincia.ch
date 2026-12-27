---
title: "Five Territories and Clearer Build Materials"
excerpt: "Conquest opens five cloud-covered territories beyond a locked home basin with a flowing frontier river, while build tiles replace truncated cost badges with a full Materials sheet."
date: "2026-11-03"
author: "Provincia Dev Team"
tags:
  - frontier
  - conquest
  - ui
  - hud
coverImage: "/devtalks/five-territories-beyond-the-basin/cover.png"
---

This week brings two major shifts in how you read and expand your settlement: a structured Conquest campaign across five cloud-covered territories, and a clearer way to inspect full construction costs right from the build dock.

![Home basin bordering the hostile quarry valley in Conquest mode](/devtalks/five-territories-beyond-the-basin/cover.png)

## Tutorial 2: Conquest across five territories

From the title screen, **Conquest** starts a dedicated campaign slot in a restricted southwestern home basin with a town hall, two connected homes, starting supplies, and guided opening steps. Attacks remain locked until those steps finish.

Once ready, clicking territories on the minimap opens the frontier panel showing rewards, original garrison size, and why a region is still locked. The five territories unlock in fixed order:

| Territory | Defenders | Opens |
|---|---:|---|
| Western woodland | 16 | Standing timber and forestry room |
| Southern meadow | 16 | Open ground for farms, trees, and homes |
| River plain | 24 | Waterfront farmland and northern approach |
| Quarry valley | 32 | Rich stone at full yield |
| Northern pass | 40 | Northern uplands |

Clicking **Conquer** opens a paused formation battle with your equipped garrison; Space resumes the fight. Unexplored regions stay hidden under soft cloud cover and side mist. Clouds clear when you march into a territory; if an offensive fails, clouds roll back over that valley, while territories you capture remain revealed. Home-basin stone slows down as you extract it, whereas the Quarry valley's rich deposit stays at full yield, highlighted whenever you arm the Stone quarry tool. A continuous river fed by protected northern headwaters runs south through the campaign map.

## Materials sheets instead of cost badges

Multi-resource buildings used to show a cramped chip row with a fleeting `+N` overflow. A Bath needs wood, planks, slabs, mortar, bricks, and tiles; seeing only a wood icon forced guesswork.

![Bath Materials sheet showing stored versus required stock with missing planks highlighted](/devtalks/five-territories-beyond-the-basin/materials-sheet.png)

Every paid tile in the build dock now shows a **Materials** button (free tools still read **Free**). Clicking **Materials** pins a sheet listing every required resource as `stored / required`, highlighting shortages in gold. You can still place a footprint while short on stock and let haulers deliver the missing goods afterward. Opening another tile's sheet closes the previous one, and closing the sheet leaves your armed build tool ready to place.

![Close view of the Materials sheet and build dock buttons](/devtalks/five-territories-beyond-the-basin/materials-close.png)

The same UI pass updates the HUD with Roman ink-and-bronze frames, a dial clock next to the speed controls, and a shared management lane for Jobs, People, and Stats that stays readable at 720p and 1080p.
