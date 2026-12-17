---
title: "No Two Soldiers Alike"
excerpt: "Battle lines used to read as stamped clones. Each soldier now gets a deterministic tint, build, stance jitter, idle timing, and barbarian shield paint — the same look whether they are close-skinned or far-batched."
date: "2026-12-17"
author: "Provincia Dev Team"
tags:
  - combat
  - raids
  - polish
coverImage: "/devtalks/no-two-soldiers-alike/cover.png"
---

Raid aprons and open-field clashes used to look like one mesh stamped a hundred times. Height, cloth tone, and shield paint were identical across the bag, so a dense line read as a wallpaper rather than a crowd. This ship gives every soldier a small, fixed look of its own — visual only, no combat dice.

![Melee contact — mixed builds and shield paints in the same bag](/devtalks/no-two-soldiers-alike/cover.png)

## Look from the soldier id

Tint bucket, height/width scale, a few degrees of yaw jitter, idle phase/rate, and barbarian shield colour all hash from the soldier id. Replay the same spawn and you get the same faces. Combat stays fully deterministic: none of these values feed damage, timing, or targeting.

Shield paints for barbarian bodies now include ochre, green, and linen alongside the original red. Only the shield albedo swaps; steel and skin stay in the same material family with a light warm/cool brightness shift.

## Same look at every LOD

Close soldiers stay on the skinned modular rig. Mid distance uses the VAT animation batch; far uses the static distant batch. All three paths apply the same tint, build scale, yaw offset, and shield variant, so a soldier does not “change clothes” when the camera pulls back or a LOD swap fires mid-fight.

![Clash mid — the line should still read as mixed people, not one stamp](/devtalks/no-two-soldiers-alike/clash.png)

![Apron overview — variety should still read when the whole field is in frame](/devtalks/no-two-soldiers-alike/overview.png)

## What to feel in a build

- Start a raid or battle sandbox and scan a full bag up close — heights, cloth tones, and barbarian shields should differ slightly soldier to soldier.
- Pull the camera to mid and far LOD — the same individuals should keep their tint and shield colour when they leave the skinned rig.
- Replay the same spawn layout — the lineup should match the previous run (no random reshuffle).
