---
title: "Twenty Locales and Clearer Placement"
excerpt: "Provincia's interface speaks twenty languages from one string table, placement ghosts explain why a spot is blocked, and dawn and dusk stagger their pathfinding."
date: "2026-08-04"
author: "Provincia Dev Team"
tags:
  - localization
  - placement
  - performance
  - ui
coverImage: "/devtalks/ten-locales-clearer-placement/cover.png"
---

This update focuses on three everyday quality-of-life areas: full interface localization, direct placement feedback when a footprint cannot land, and smoother day-to-night transitions in busy settlements.

![Colony overview with localized interface panels](/devtalks/ten-locales-clearer-placement/colony-context.png)

## One string table across twenty languages

Player-facing text used to live scattered inside individual UI scripts. All menus, building names, tutorial guidance, combat labels, alerts, and options now read from a central `Loc` system backed by CSV translation tables in `data/locale/`.

What started as a ten-language pass now covers twenty locales: English, French, German, Spanish, Italian, Brazilian Portuguese, Russian, Japanese, Korean, Simplified and Traditional Chinese, Polish, Ukrainian, Turkish, Dutch, Czech, Hungarian, Romanian, Vietnamese, and Indonesian. Latin scripts keep Cinzel and Source Serif fonts, while CJK locales automatically load a fallback font. Only English loads at boot; other tables load on demand when you switch languages in Options, keeping startup fast.

## Placement ghosts that say what is wrong

A red ghost alone forces you to guess whether a building failed because of a slope, a missing road connection, or an obstacle. When placement is blocked, the build-mode strip now prints the concrete reason right away, such as uneven ground, a blocked footprint, or a missing water requirement.

![In-game placement feedback on terraced ground](/devtalks/ten-locales-clearer-placement/cover.png)

The strip also shows readable building names instead of internal IDs, and clearing or switching build tools resets the warning immediately so stale errors never linger on the next tool you pick.

## Quieter dawn and dusk transitions

In larger settlements, sunrise and sunset used to stack dozens of pathfinds into a single frame as everyone marched home to sleep, woke up for morning shifts, or checked haul jobs at once. That burst was especially noticeable at 5x and 10x game speed.

![A busy settlement moving through a full workday](/devtalks/ten-locales-clearer-placement/colony-busy.png)

Night marches, morning job reassignments, births, and haul scans are now budgeted across frames and staggered relative to simulation speed. The colony follows the same daily schedule, but dusk and dawn no longer hitch the camera.

## What to try in a build

- Open Options, switch to another language, and browse the build dock, Jobs panel, and tutorial steps.
- Hover a building over a steep terrace or blocked road to read the exact failure reason on the mode strip.
- Speed the clock up through dusk and dawn in a populated colony and watch the streets transition smoothly.
