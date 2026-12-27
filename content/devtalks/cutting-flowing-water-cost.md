---
title: "Cutting Flowing Water Cost"
excerpt: "Drying water cells update only their local chunks instead of rescanning the full 200x200 map, terrain edits wake nearby flow cleanly, and idle cameras skip world LOD work."
date: "2026-10-14"
author: "Provincia Dev Team"
tags:
  - water
  - performance
  - terrain
coverImage: "/devtalks/cutting-flowing-water-cost/cover.png"
---

Large ponds and flowing rivers used to cause noticeable script spikes even when only a few cells at the water's edge were changing. The bottleneck was not the core flow math itself; it was bookkeeping around the grid. Whenever a single wet cell dried up, the next update rescanned all 40,000 map cells to rebuild active water chunk presence.

![Pond on terraced terrain where edge cells frequently wet and dry](/devtalks/cutting-flowing-water-cost/cover.png)

## Local chunk presence instead of full-map scans

When a wet cell dries, the simulator now recomputes active presence only for that 16x16 chunk and its four cardinal neighbors (`_refresh_presence_around_cell`). The underlying rule stays identical: a chunk stays active if it holds water, contains an active emitter, or borders a chunk that does. Region indices rebuild only when a chunk's presence bit actually flips.

On flowing lakes and rivers, full-grid presence rebuilds drop back to initial setup instead of firing during ordinary movement. Terrain edits follow the same local mindset: digging a trench or raising a dirt lip patches nearby water topology and wakes local flow so water immediately responds to earthworks without stalling the frame.

![Flowing water channel cutting across terraced ground](/devtalks/cutting-flowing-water-cost/channel.png)

## Lighter hot-path work and idle world LOD

Chunk lists and active cell index tables are now pre-sized and filled locally rather than growing dynamically per cell. Quiet-chunk and border checks bind grid references once per pass instead of repeatedly fetching full-map buffers inside inner loops. Combined with our Rust water simulation and meshing extensions (`water_sim_rs` and `water_mesh_rs`), large water footprints keep the exact same fill and overflow behavior while using far less frame time.

We also tightened the world LOD controller. When the camera has not moved and no chunk updates are pending, the LOD system skips per-chunk and per-tree reclassification until you pan or zoom again.

![Terrace pool keeping consistent depth and overflow rules](/devtalks/cutting-flowing-water-cost/lake.png)

## What to notice in a build

- Fill a broad pond or let a river flow across terraces: water movement should feel steadier as edges wet and dry.
- Dig a channel off a pond or raise a bank beside a stream: water should follow the new cut or stop at the raised wall on the next flow step.
- Leave the camera still over a populated valley: LOD classification stays idle until you move the view.
