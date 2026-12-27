---
title: "First Steps With Provincia"
excerpt: "Provincia puts every building, road, water cell, and housing district on one 200x200 terrace grid so terrain and logistics always agree."
date: "2026-04-28"
author: "Provincia Dev Team"
tags:
  - architecture
  - simulation
  - grid
  - housing
coverImage: "/devtalks/first-steps-with-provincia/colony-overview.png"
---

Provincia starts from one structural choice: everything lives on a single 200x200 grid with 1 m terrace steps. Placement previews, roads, sewage underlays, water flow, and colonist haul routes all read the same cell coordinates. When you dig a ledge or lay a street, every system sees the change at once.

![Colony settlement overview on the terrace grid](/devtalks/first-steps-with-provincia/colony-overview.png)

*A growing colony on the grid: housing districts along low ground, aqueduct runs on the edge, and work sites expanding outward.*

## Starting a Roman colonia

You play as the curator of a small colonia at the edge of the province. A fresh settlement opens with a town hall, starting homes, ponds that already hold water, and families ready for orders. New settlers arrive over time as your colony grows. The focus is logistics and city-building on uneven ground rather than abstract map painting.

Buildings are defined in data tables (`data/buildings.csv` and `data/building_footprints.csv`) covering footprints, costs, worker slots, and entrance cells. Custom footprints such as L-shaped homes and aqueduct inlets sit in the same coordinate model, so the placer, water simulator, and pathfinder never disagree on what a cell holds.

## Housing that upgrades in place

Dwellings come in four lines: Small, Big, L, and Slim homes. Each house upgrades in place across four stages, moving from rough timber walls to tiled Roman masonry and increasing bed capacity without forcing you to bulldoze the street.

![Stage 1 housing](/devtalks/first-steps-with-provincia/housing-stage-01.png)

![Stage 3 housing](/devtalks/first-steps-with-provincia/housing-stage-03.png)

![Stage 4 housing](/devtalks/first-steps-with-provincia/housing-stage-04.png)

## Packing housing districts on slopes

Dragging a housing district across flat ground is simple. On 1 m terrace steps, a naive fill puts doors in mid-air or buries entrances behind dirt ledges. Instead of forcing you to hand-rotate dozens of huts, the district solver packs clusters bottom-up while routing roads between them.

The solver checks the same terrain rules used by single-building placement: footprints must sit on flat cells, and each house's entrance road must match its doorstep height. Road paths step between terraces only where ramps are legal. To keep large district drags responsive, the grid search runs through our native Rust acceleration layer (`housing_rs`) with a GDScript fallback.

![Housing district packed along terraced ground beside an aqueduct](/devtalks/first-steps-with-provincia/district-context.png)

When a steep zone cannot fit every requested dwelling cleanly, the preview shows the smaller count that actually fits instead of cramming broken doors into a hillside. Putting terrain, roads, water, and housing on one grid is what makes those checks stay consistent from the first hut to a full district.
