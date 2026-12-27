---
title: "Work Choreography, Soldier Variety, and Raid Fixes"
excerpt: "Mines, quarries, and sawmills run site-specific worker choreography with growing output piles, colonist hands curl naturally, soldiers get deterministic variety, and post-raid field bugs are fixed. Shipped builds also ask for feedback on quit."
date: "2026-12-19"
author: "Provincia Dev Team"
tags:
  - colonists
  - production
  - combat
  - polish
coverImage: "/devtalks/carts-crates-and-curled-hands/cover.png"
---

This week brings production yards and battle lines to life while fixing several rough edges around tutorial raids, window focus, mirrored buildings, and post-raid field work.

![Roman production district and housing blocks in a live settlement](/devtalks/carts-crates-and-curled-hands/cover.png)

## Site choreography, output piles, and curled hands

Staffed workshops no longer share one generic arm-bob loop. Production buildings now run site-specific rounds driven by a baked KayKit work clip library:

- **Ore mine:** a two-worker round where one miner pushes and tips an ore cart along a curved track while the second shovels, carries, and stacks crates.
- **Stone quarry:** hewers work opposing quarry faces through the cycle.
- **Sawmill:** the water-wheel linkage and log carriage animate together during sawing.

Finished goods also stack visibly in growing output piles next to each hut, so you can read yard output at a glance without opening an inspector.

![Sawmill water-wheel linkage and log carriage](/devtalks/carts-crates-and-curled-hands/sawmill.png)

Colonist meshes now feature two-joint mitten hands with a relaxed curl keyed into idle, walk, and work clips instead of flat paddles, carried through to far-crowd LODs so hands do not flatten when you zoom out.

![Colonist at work with curled hands and tool grip](/devtalks/carts-crates-and-curled-hands/colonist.png)

## Deterministic variety across battle lines

Battle squads used to look like one stamped soldier repeated across a formation. Each soldier now hashes a fixed visual profile from its soldier ID: slight cloth tint shifts, height and width scale, a few degrees of stance yaw, offset idle timing, and one of four barbarian shield colors (red, ochre, green, or linen).

All three render paths (close skinned rigs, medium VAT animation batches, and far static batches) apply the same profile so soldiers keep their look across LOD transitions. Because every trait hashes deterministically from the ID and never feeds combat math, replays stay identical.

## Tutorial raids, focus pause, mirrored roofs, and field resume

- **Tutorial raid unlock:** any garrison order (move, attack squad, attack point, or formation drag) now unlocks Fight during the first tutorial raid instead of requiring a line drag.
- **Pause when unfocused:** alt-tabbing or clicking away pauses the simulation until you return, without saving that temporary pause into quicksaves.
- **Mirrored MultiMesh buildings:** flipped warehouses and other mirrored buildings now use pre-mirrored meshes with reversed winding so roofs and walls always face outward.
- **Foresters and farmhands after raids:** aborting a field round when a raid ends now deposits carried yield, releases plant and harvest claims, clears the hut's busy flag, and cancels stale coroutines with round tokens, so workers return to planting and harvesting without needing a reload.
- **Feedback on quit:** in shipped builds, closing the window or quitting from the title now opens a short "Before you go" dialog. **Write feedback** opens a pre-filled email with version, OS and language, **Back to game** returns to the colony, and **Quit** saves and exits. Dev checkouts and headless runs still quit at once. The text is translated into all twenty languages.
