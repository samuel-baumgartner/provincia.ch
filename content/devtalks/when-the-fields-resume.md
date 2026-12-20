---
title: "When the Fields Resume"
excerpt: "After a raid, foresters and farmhands could freeze at the hut until you reloaded. Aborting a field round now clears the hut’s busy state for real, so planting and harvest pick up again."
date: "2026-12-20"
author: "Provincia Dev Team"
tags:
  - raids
  - colonists
  - bugfix
coverImage: "/devtalks/when-the-fields-resume/cover.png"
---

Raids already hand the streets back. What they did not always hand back was the woodlot and the field. A forester mid-plant when the fight ended could stand at the hut for the rest of the colony’s life — busy on paper, never planting — until you reloaded.

![Forester zone with workers chopping and stacking wood](/devtalks/when-the-fields-resume/cover.png)

## The round that never ended

When a raid finishes, the colony aborts every open job round so settlers can resume work. For plant workers that abort only reset the colonist’s phase. The hut still listed the round as running, kept the busy flag, and sometimes held carried wood. Every later job tick put the worker back into “wait for this round,” and the walk never resumed.

Abort now ends the round through the hut: deposits what they carried, releases plant and harvest claims, and clears busy. The record phase owns the round — if a round is still listed after the worker has left the field phase, the next tick ends it instead of pinning them. Each field round also carries a token, so a coroutine that wakes after its round was ended stops instead of starting a second one.

![Busy settlement streets after the fight — field work should peel back with them](/devtalks/when-the-fields-resume/colony.png)

## What to feel in a build

- Start a forester planting walk, win or lose a raid, and watch the worker leave the hut again and plant.
- Same for a farmhand mid-harvest: they should deposit and pick a new plant or harvest instead of idling at the post.
- You should not need a reload to unstick plant workers after a fight.
