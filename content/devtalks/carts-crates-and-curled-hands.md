---
title: "Carts, Crates, and Curled Hands"
excerpt: "Production huts no longer loop a generic work pose. The ore mine pushes and tips a cart while a shoveller stacks crates; quarry and sawmill get their own rounds; colonist hands finally curl instead of staying flat."
date: "2026-12-19"
author: "Provincia Dev Team"
tags:
  - colonists
  - production
  - polish
coverImage: "/devtalks/carts-crates-and-curled-hands/cover.png"
---

Staffed production used to read as one shared work loop on every hut. A miner, a quarry hewer, and a sawyer all did the same arm-bob while the building sat still. This ship gives each site a round of its own — props move, piles grow, and the colonists’ hands finally look like hands.

![Production row — huts that should read as busy, not frozen](/devtalks/carts-crates-and-curled-hands/cover.png)

## Mine, quarry, sawmill

The ore mine runs a two-slot choreography: one worker pushes a cart along a curved ballast track and tips it on the heap; the other shovels, carries, and stacks crates. The stone quarry keeps hewers on opposing faces through the round. The sawmill drives its water-wheel linkage and carriage instead of a static GLB pose. Output piles beside each hut grow as finished goods appear, so the yard tells you what just left the round without opening a panel.

Work motion comes from a KayKit-based baked clip library — chop, dig, mine, saw, carry, push, lift, tip, and the rest — wired through the same colonist GLB path the crowd LOD already uses.

![Sawmill on the race — wheel and carriage should read as a working mill](/devtalks/carts-crates-and-curled-hands/sawmill.png)

## Hands that curl

Colonist meshes picked up two-joint mitten fingers (about 1759 vertices) with a relaxed curl keyed into idle, walk, and work. Flat paddle hands are gone at every clip; the far-crowd bake follows the same mesh so a LOD swap does not flatten the fists again.

![Colonist at a work site — fists should read curled, not flat paddles](/devtalks/carts-crates-and-curled-hands/colonist.png)

## What to feel in a build

- Staff an ore mine and watch a full post-production round — cart push/tip on one slot, shovel-and-stack on the other; crates should appear on the output pile.
- Watch a quarry and a sawmill through a round — hewers stay on the faces; the mill wheel and carriage move with the work.
- Zoom a colonist in idle, walk, and work — fingers should stay softly curled at every distance, including far crowd.

![Colony streets — production should read as motion in the yard, not a paused pose](/devtalks/carts-crates-and-curled-hands/colony.png)
