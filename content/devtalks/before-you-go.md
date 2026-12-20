---
title: "Before You Go"
excerpt: "Shipped builds now pause on quit with a short feedback ask: write a note by email, return to the colony, or save and exit. Dev and headless runs still quit immediately."
date: "2026-12-20"
author: "Provincia Dev Team"
tags:
  - ui
  - feedback
  - shipping
coverImage: "/devtalks/before-you-go/cover.png"
---

Closing a shipped build used to drop straight out of the window. That is fine for a nightly build on my machine; it is a missed chance when someone has just spent an evening with a settlement. This ship adds one stop before exit.

![Quit feedback dialog over a live colony — Write feedback, Back to game, Quit](/devtalks/before-you-go/cover.png)

## A short ask on the way out

In standalone exports, closing the game window, quitting from the title screen, or pressing the title Quit button opens a dialog: **Before you go…** It asks how the settlement went — what you enjoyed, what confused you, what broke — and offers three exits.

- **Write feedback** opens a pre-filled mail to me (version, OS, and language already in the body).
- **Back to game** dismisses the dialog so you can keep playing.
- **Quit** saves when needed and exits. A second close while the dialog is open counts as quit-now.

Dev checkouts and headless runs skip the dialog and quit at once, so tools and tests stay unblocked. Strings ship in all twenty locales.

![Thank-you state after Write feedback — mail client should already be open](/devtalks/before-you-go/thanks.png)

## What to feel in a build

- In a shipped build, close the window or hit Quit on the title — the dialog should appear instead of an instant exit.
- Tap **Write feedback** — your mail app should open with a Provincia feedback draft; the dialog switches to the thank-you text.
- Tap **Back to game**, then quit again and confirm **Quit** — the colony should save and close as before.
