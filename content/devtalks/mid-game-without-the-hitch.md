---
title: "Mid-Game Without the Hitch"
excerpt: "World restores and post-raid resumes slice across frames, water simulation and meshing run in Rust, combat and HUD batching cut frame spikes, and an unarmed-defender raid crash is fixed."
date: "2026-12-13"
author: "Provincia Dev Team"
tags:
  - performance
  - raids
  - water
  - combat
coverImage: "/devtalks/mid-game-without-the-hitch/cover.png"
---

Large settlements used to feel smooth until a raid ended, a map slot loaded, a big lake flowed, or a full roster panel opened. This week's work tackles those stalls together while fixing a hard crash that could end early raids mid-fight.

![Dense mid-game settlement streets benefiting from sliced restores and batched rendering](/devtalks/mid-game-without-the-hitch/cover.png)

## Raids that start cleanly, finish safely, and hand the colony back

When colony defenders fought without a sword or spear equipped, installing the fallback combat animation library while the soldier was mid-blend could crash Godot. Both combat clip library installers now stop the animation player before adding clips and resume the active clip cleanly, leaving combat timing and damage unchanged.

Raid openings and endings are also smoother. Instead of parsing banners, soldier meshes, and unit-card busts in one blocking frame, raid start streams banners and soldier rigs across frames, and short world sound effects decode to PCM once. When a raid ends, returning settlers no longer pathfind back to work in a single spike: post-raid resume queues workers and dispatches walks under a 4 ms per-frame budget with a shared door cache, using the same sliced path for job priority reshuffles.

![Raid clash with batched soldiers and smoother battle start and teardown](/devtalks/mid-game-without-the-hitch/battle.png)

## Sliced map restores and Rust extensions

Switching map slots or loading a settled colony now slices world restoration and building rebuilds across frames, while colonist meshes, building GLBs, and stone-cutter wheels preload in the background.

Water simulation and surface meshing now ship as Rust GDExtensions (`water_sim_rs` and `water_mesh_rs`) alongside our Rust combat, housing, pathfinding, and terrain kernels, all included in Linux, Windows, and macOS exports. Terrain chunk culling is tighter, underground fill stops casting unnecessary shadows, and unchanged water current uploads are skipped.

![Flowing water backed by the Rust simulation and meshing extensions](/devtalks/mid-game-without-the-hitch/water.png)

## Lighter HUD panels and large-colony remodels

On the battle apron, soldier animation and distant batches merge MultiMesh surfaces and budget battle teardown. On the HUD, cached glyph icons replace per-frame Unicode symbol shaping, the colonist list streams rows, and the stats recorder and minimap skip redundant registry reloads. Remodeling districts in large settlements now batches decorative trees into spatial MultiMesh chunks and builds the housing zone map in Rust, keeping camera pans responsive while you edit.

![Colony Statistics panel running without reshaping the full roster every frame](/devtalks/mid-game-without-the-hitch/stats.png)
