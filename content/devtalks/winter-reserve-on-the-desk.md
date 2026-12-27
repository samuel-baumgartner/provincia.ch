---
title: "Winter Reserves and the Raid Calendar"
excerpt: "A collapsible frost notice tracks food reserves before winter, farms pause cleanly with an autumn turnip window, and one campaign calendar now targets your strongest province or curia."
date: "2026-12-01"
author: "Provincia Dev Team"
tags:
  - winter
  - raids
  - farming
  - campaign
coverImage: "/devtalks/winter-reserve-on-the-desk/cover.png"
---

Winter and raids used to punish players with quiet timers and unclear targets. This update puts winter food planning directly on the HUD and replaces separate per-province counterattack clocks with a single campaign raid calendar.

![Winter details open showing reserve covered and farmhouses paused until spring](/devtalks/winter-reserve-on-the-desk/cover.png)

## Planning winter reserves ahead of frost

Eleven days before winter begins, a collapsible frost notice appears under the top bar. Opening it shows `stored / suggested food` covering winter plus a two-day spring buffer and any missed rations already owed. Shortfalls highlight in gold and update live as your pantry fills.

![Autumn winter-planning notice highlighting a food shortfall before frost](/devtalks/winter-reserve-on-the-desk/shortfall.png)

When frost arrives, staffed farmhouses display **Paused for winter** with a countdown to spring; standing crops survive the freeze while planting and harvesting wait. Foresters can still fell mature trees through winter, while new saplings wait for spring. In autumn, farms also get an emergency turnip sowing window for a fast crop before the freeze. Collapsing the notice shrinks it to a compact badge that keeps the spring countdown and food ratio visible without blocking the screen.

![Collapsed winter badge over paused farmhouses](/devtalks/winter-reserve-on-the-desk/badge.png)

## One raid calendar for the whole campaign

Home raids and frontier counterattacks used to run on separate clocks, with every conquered province arming its own 600-second countdown. Those per-province timers are gone. One campaign calendar now drives every wave:

- Raids open on colony day 8 and recur every 6 days, with a 2-day warning.
- If you hold conquered provinces, the wave targets your **strongest** owned province, ranked by that territory's original garrison size.
- If you hold no provinces, raiders march on the town hall (curia).
- If raiders take a province, the next scheduled raid is delayed by **6 extra days**, giving you a full extra interval to rebuild your garrison and reclaim the ground.

![Raiders staging on the settlement apron while the calendar warning runs](/devtalks/winter-reserve-on-the-desk/raid-staging.png)

The same pass adds **Building / Construction** tabs inside inspectors during upgrades so you can track incoming deliveries, and replaces vague waiting messages with clearer **Missing production inputs** chips.
