---
title: "When the Raid Gives the Colony Back"
excerpt: "Ending a raid used to stall a big colony for a second or two while every settler pathfinded back to work. Resume now slices across frames, and raid starts stream banners and meshes instead of hitching the open."
date: "2026-12-11"
author: "Provincia Dev Team"
tags:
  - raids
  - performance
  - polish
coverImage: "/devtalks/when-the-raid-gives-the-colony-back/cover.png"
---

Winning a raid should hand the streets back. On a 150–300 settler colony it often did the opposite: the fight ended, and the frame froze while every returning worker pathfinded to a hut door in one shot. That restore is now budgeted — a few milliseconds per frame — so the apron fades out and the colony keeps moving.

![Raid apron after contact — the hand-back used to hitch here](/devtalks/when-the-raid-gives-the-colony-back/cover.png)

## Slice the walk home

Post-raid resume used to call every work-site walk at once. It now queues the roster, fills idle slots in slices, and walks settlers back under a 4 ms/frame budget with a shared door cache. Injured colonists still wake at home; foresters and farmers keep their field jobs. The same slice path covers priority reshuffles — measured max spike on a 300-settler bench went from ~112 ms to ~21 ms.

![Busy streets after the fight — work resumes without a one-frame stall](/devtalks/when-the-raid-gives-the-colony-back/colony.png)

## Soften the raid open

Raid start was another hitch pile: both faction banners, then a cold soldier rig parse, then unit-card busts re-parsing the same meshes. Banners paint one per frame, soldier GLBs stream one per frame after the clip library, and busts wait until that stream finishes. Short world one-shots also decode to PCM once so `play_at` skips Vorbis header work on every footstep.

![Clash mid — banners and soldiers arrive without stalling the open](/devtalks/when-the-raid-gives-the-colony-back/clash.png)

## Also landed with this ship

- Rust combat / housing / pathfind / terrain kernels now ship in Linux, Windows, and macOS exports (not only hand-built Linux boxes).
- Flowing aqueduct colonies cut water `flow_post` from hundreds of ms per step to about 1 ms on the promo colony bench.

## What to feel in a build

- Finish a town-hall raid on a large colony — settlers should peel back to work without a multi-second freeze.
- Open a raid and watch the first second: banners and soldiers should stream in instead of locking the frame.
- Reassign work priorities on a full roster — the reshuffle hitch should be much shorter than before.
