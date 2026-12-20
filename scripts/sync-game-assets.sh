#!/usr/bin/env bash
# Sync game screenshots and art into provincia.ch/public for devtalks and /game.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITE_PUBLIC="$ROOT/public"

# Canonical game repo is my-colony-sim-game (the obsolete my-colony-sim starter is archived).
GAME=""
for candidate in "$ROOT/../my-colony-sim-game" "$ROOT/../my-colony-sim"; do
  if [[ -d "$candidate" && -f "$candidate/project.godot" ]]; then
    GAME="$(cd "$candidate" && pwd)"
    break
  fi
done

if [[ -z "$GAME" ]]; then
  echo "Game repo not found. Clone samuel-baumgartner/my-colony-sim-game as a sibling of provincia.ch:" >&2
  echo "  ../my-colony-sim-game" >&2
  exit 1
fi

if [[ "$(basename "$GAME")" != "my-colony-sim-game" ]]; then
  echo "Warning: using $GAME — prefer renaming/cloning as ../my-colony-sim-game" >&2
fi

echo "==> Running game capture scripts (needs display)..."
cd "$GAME"

if [[ "${SKIP_CAPTURE:-0}" == "1" ]]; then
  echo "    SKIP_CAPTURE=1 — using existing game assets only"
else
_run_capture() {
  local script="$1"
  if [[ -x "$script" ]]; then
    echo "    $script"
    "$script" || echo "    (capture failed — will use existing files if present)"
  fi
}

_run_capture "./tools/aqueduct_iterate.sh"
_run_capture "./tools/capture_water_channel.sh"
_run_capture "./tools/capture_colony_overview.sh"
fi

echo "==> Copying assets to website..."

copy_file() {
  local src="$1"
  local dest="$2"
  if [[ -f "$src" ]]; then
    mkdir -p "$(dirname "$dest")"
    cp "$src" "$dest"
    echo "    $(basename "$dest")"
  else
    echo "    skip missing: $src" >&2
  fi
}

# Game page gallery
GAME_DIR="$SITE_PUBLIC/game"
mkdir -p "$GAME_DIR"

# Prefer HUD-off itch marketing pack when present (tools/capture/capture_itch_pack.sh)
# Prefer .jpg when the pack ships compressed captures; fall back to .png.
copy_itch() {
  local src_base="$1"
  local dest="$2"
  local dest_ext="${dest##*.}"
  if [[ -f "${src_base}.${dest_ext}" ]]; then
    copy_file "${src_base}.${dest_ext}" "$dest"
  elif [[ -f "${src_base}.jpg" ]]; then
    copy_file "${src_base}.jpg" "${dest%.*}.jpg"
  elif [[ -f "${src_base}.png" ]]; then
    copy_file "${src_base}.png" "${dest%.*}.png"
  else
    echo "    skip missing: ${src_base}.{jpg,png}" >&2
  fi
}

ITCH="$GAME/dist/itch/screenshots"
if [[ -d "$ITCH" ]]; then
  echo "    itch screenshot pack → public/game"
  copy_itch "$ITCH/00_title_hero" "$GAME_DIR/title-hero.png"
  copy_itch "$ITCH/01_settlement_overview" "$GAME_DIR/colony-overview.png"
  copy_itch "$ITCH/02_town_hall_close" "$GAME_DIR/town-hall.jpg"
  copy_itch "$ITCH/03_housing_district" "$GAME_DIR/housing-district.png"
  copy_itch "$ITCH/04_water_aqueduct" "$GAME_DIR/aqueduct.jpg"
  copy_itch "$ITCH/05_production" "$GAME_DIR/production.jpg"
  copy_itch "$ITCH/06_title" "$GAME_DIR/title-secondary.png"
  copy_itch "$ITCH/07_battle_overview" "$GAME_DIR/battle-overview.png"
  copy_itch "$ITCH/08_battle_clash" "$GAME_DIR/battle-clash.png"
fi

# Fallbacks when itch pack is missing
if [[ ! -f "$GAME_DIR/colony-overview.png" ]]; then
  copy_file "$GAME/assets/debug/colony_overview.png" "$GAME_DIR/colony-overview.png"
fi
if [[ ! -f "$GAME_DIR/colony-overview.png" ]]; then
  copy_file "$GAME/assets/images/sawmill-connected-03.png" "$GAME_DIR/colony-overview.png"
fi
if [[ ! -f "$GAME_DIR/colony-overview.png" ]]; then
  copy_file "$GAME/assets/map_overview_popup_main_center_concept.png" "$GAME_DIR/colony-overview.png"
fi
if [[ ! -f "$GAME_DIR/title-hero.png" ]]; then
  copy_file "$GAME/assets/ui/title/title_hero.png" "$GAME_DIR/title-hero.png"
fi

_aqueduct_src="$GAME/assets/debug/aqueduct_top_corner.png"
copy_file "$_aqueduct_src" "$GAME_DIR/aqueduct-corner.png"
copy_file "$GAME/assets/debug/material_chain_panel.png" "$GAME_DIR/material-chain.png"
copy_file "$GAME/assets/map_overview_popup_main_center_concept.png" "$GAME_DIR/map-concept.png"
copy_file "$GAME/assets/images/stonehouse.png" "$GAME_DIR/stonehouse.png"
# Stone cutter / water sawmill (website asset; override from game repo when available)
if [[ -f "$GAME/assets/images/sawmill-connected-03.png" ]]; then
  copy_file "$GAME/assets/images/sawmill-connected-03.png" "$GAME_DIR/stone-cutter.png"
fi
copy_file "$GAME/assets/images/Colonists/roman_colonist_working.png" "$GAME_DIR/colonist-working.png"
copy_file "$GAME/assets/images/tutorial/curator_portrait.png" "$GAME_DIR/curator-portrait.png"
copy_file "$GAME/assets/images/Huts/roman-living-line1-stage01.png" "$GAME_DIR/housing-stage-01.png"
copy_file "$GAME/assets/images/Huts/roman-living-line1-stage04.png" "$GAME_DIR/housing-stage-04.png"
copy_file "$GAME/assets/3d/renders/roman_peasant_v2.png" "$GAME_DIR/roman-peasant-concept.png"

# Only crop aqueduct from debug if itch pack did not supply it
if [[ ! -f "$GAME_DIR/aqueduct.jpg" ]] && [[ ! -f "$GAME_DIR/aqueduct.png" ]]; then
  _colony_for_aqueduct="$GAME/assets/debug/colony_overview.png"
  if [[ -f "$_colony_for_aqueduct" ]] && command -v python3 >/dev/null; then
    echo "    aqueduct fallback (crop from colony overview)"
    python3 "$ROOT/scripts/crop-aqueduct-straight-run.py" \
      "$_colony_for_aqueduct" \
      "$GAME_DIR/aqueduct.jpg"
  else
    copy_file "$_aqueduct_src" "$GAME_DIR/aqueduct.jpg"
  fi
fi

# Devtalk images — prefer itch HUD-off screenshots for covers/context;
# keep isolated asset sheets for posts that discuss that specific art.
DT="$SITE_PUBLIC/devtalks"

# Prefer itch / public/game shots (may be .jpg); convert to expected .png dest when needed.
copy_scene() {
  local dest="$1"
  shift
  local src
  for src in "$@"; do
    if [[ -f "$src" ]]; then
      mkdir -p "$(dirname "$dest")"
      case "$src" in
        *.jpg|*.jpeg)
          if command -v convert >/dev/null; then
            convert "$src" "$dest"
          else
            # Fallback: keep extension if imagemagick missing
            cp "$src" "${dest%.*}.jpg"
            echo "    $(basename "${dest%.*}.jpg") (jpg; install imagemagick for png)" >&2
            return 0
          fi
          ;;
        *)
          cp "$src" "$dest"
          ;;
      esac
      echo "    $(basename "$dest")"
      return 0
    fi
  done
  echo "    skip missing scene for: $(basename "$dest")" >&2
}

echo "    DevTalk covers/context (itch pack preferred)"
copy_scene "$DT/first-steps-with-provincia/colony-overview.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png"

copy_file "$GAME/assets/images/Huts/roman-living-line1-stage01.png" "$DT/first-steps-with-provincia/housing-stage-01.png"
copy_file "$GAME/assets/images/Huts/roman-living-line1-stage03.png" "$DT/first-steps-with-provincia/housing-stage-03.png"
copy_file "$GAME/assets/images/Huts/roman-living-line1-stage04.png" "$DT/first-steps-with-provincia/housing-stage-04.png"

copy_scene "$DT/water-system-rebuild/channel.png" \
  "$ITCH/02_town_hall_close.jpg" \
  "$GAME_DIR/town-hall.jpg"
copy_scene "$DT/water-system-rebuild/pond-context.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png"

copy_file "$GAME/assets/images/Huts/roman-living-line1-stage02.png" "$DT/housing-on-slopes/housing-stage-02.png"
copy_file "$GAME/assets/images/stonehouse.png" "$DT/housing-on-slopes/stonehouse.png"
copy_scene "$DT/housing-on-slopes/district-context.png" \
  "$ITCH/03_housing_district.png" \
  "$GAME_DIR/housing-district.png" \
  "$GAME/assets/debug/colony_overview.png"

copy_scene "$DT/aqueducts-on-a-terrace-grid/straight-run.png" \
  "$ITCH/04_water_aqueduct.jpg" \
  "$GAME_DIR/aqueduct.jpg" \
  "$_aqueduct_src"
copy_file "$GAME/assets/debug/aqueduct_top_corner.png" "$DT/aqueducts-on-a-terrace-grid/corner.png"
if [[ -f "$GAME/assets/textures/aqueduct/ashlar_tile_albedo.png" ]] && \
   [[ -f "$GAME/assets/debug/aqueduct_top_material_compare.png" ]] && \
   command -v python3 >/dev/null; then
  echo "    aqueduct uv-preview (tile + module composite)"
  python3 "$ROOT/scripts/build-aqueduct-uv-preview.py" \
    "$GAME/assets/textures/aqueduct/ashlar_tile_albedo.png" \
    "$GAME/assets/debug/aqueduct_top_material_compare.png" \
    "$DT/aqueducts-on-a-terrace-grid/uv-preview.png" \
    || echo "    (aqueduct uv-preview failed — continuing)"
else
  copy_file "$GAME/assets/debug/aqueduct_uv_preview.png" "$DT/aqueducts-on-a-terrace-grid/uv-preview.png"
fi

copy_scene "$DT/colonists-and-the-haul-board/colony-at-work.png" \
  "$ITCH/05_production.jpg" \
  "$GAME_DIR/production.jpg" \
  "$GAME_DIR/colony-overview.png"
copy_file "$GAME/assets/debug/material_chain_panel.png" "$DT/colonists-and-the-haul-board/material-chain.png"
copy_file "$GAME/assets/images/Colonists/roman_colonist_working.png" "$DT/colonists-and-the-haul-board/colonist-working.png"

# Ten locales / clearer placement — real in-game captures (never AI)
copy_scene "$DT/ten-locales-clearer-placement/cover.png" \
  "$GAME/assets/debug/fertility_overlay_placement.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png"
copy_file "$GAME/assets/debug/fertility_overlay_placement.png" \
  "$DT/ten-locales-clearer-placement/placement-feedback.png"
copy_scene "$DT/ten-locales-clearer-placement/colony-context.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png"
copy_scene "$DT/ten-locales-clearer-placement/colony-busy.png" \
  "$ITCH/05_production.jpg" \
  "$GAME_DIR/production.jpg" \
  "$GAME_DIR/colony-overview.png"

# Missile volleys at bow range — in-game battle promo captures (never AI)
copy_scene "$DT/missile-volleys-at-bow-range/cover.png" \
  "$GAME/assets/promo/07_battle_volley_mid.png" \
  "$ITCH/08_battle_clash.png" \
  "$GAME_DIR/battle-clash.png"
copy_file "$GAME/assets/promo/07_battle_volley_close.png" \
  "$DT/missile-volleys-at-bow-range/volley-close.png"
copy_file "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$DT/missile-volleys-at-bow-range/apron-overview.png"


# Soft music reloops — refreshed in-game promo stills (never AI)
copy_scene "$DT/soft-music-reloops/cover.png" \
  "$GAME/assets/promo/06_golden_hour_mid.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png"
copy_file "$GAME/assets/promo/01_settlement_orbit_mid.png" \
  "$DT/soft-music-reloops/settlement-orbit.png"
copy_file "$GAME/assets/promo/02_city_timelapse_mid.png" \
  "$DT/soft-music-reloops/city-timelapse.png"

# Cutting colonist lag — busy colony promo stills (never AI)
copy_scene "$DT/cutting-colonist-lag/cover.png" \
  "$GAME/assets/promo/02_city_timelapse_mid.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png"
copy_file "$GAME/assets/promo/01_settlement_orbit_mid.png" \
  "$DT/cutting-colonist-lag/settlement-orbit.png"
copy_file "$GAME/assets/promo/03_housing_push_mid.png" \
  "$DT/cutting-colonist-lag/housing-push.png"

# Water that sees dirt edits — real CA / terrace fixtures (never AI)
copy_scene "$DT/water-that-sees-dirt-edits/cover.png" \
  "$GAME/assets/debug/water_deep_step/top.png" \
  "$ITCH/04_water_aqueduct.jpg" \
  "$GAME_DIR/aqueduct.jpg"
copy_file "$GAME/assets/debug/water_deep_step/close.png" \
  "$DT/water-that-sees-dirt-edits/channel.png"
copy_file "$GAME/assets/debug/water_deep_step/mid.png" \
  "$DT/water-that-sees-dirt-edits/terrace-pool.png"
copy_scene "$DT/water-that-sees-dirt-edits/colony-context.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png"

# Cavalry, cards, and raid lines — battle HUD / marker iterate + promo apron (never AI)
copy_scene "$DT/cavalry-cards-and-raid-lines/cover.png" \
  "$GAME/assets/debug/battle_hud_iter.png" \
  "$ITCH/07_battle_overview.png" \
  "$GAME_DIR/battle-overview.png"
copy_file "$GAME/assets/debug/battle_hud_iter_close.png" \
  "$DT/cavalry-cards-and-raid-lines/unit-cards-close.png"
copy_file "$GAME/assets/debug/combat_markers_iter_close.png" \
  "$DT/cavalry-cards-and-raid-lines/formation-markers.png"
copy_scene "$DT/cavalry-cards-and-raid-lines/apron-battle.png" \
  "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$ITCH/07_battle_overview.png" \
  "$GAME_DIR/battle-overview.png"

# Water as one sheet — polish iterate captures (never AI)
copy_file "$GAME/assets/debug/water_polish/pond_mid.png" \
  "$DT/water-as-one-sheet/cover.png"
copy_file "$GAME/assets/debug/water_polish/shallow_mid.png" \
  "$DT/water-as-one-sheet/shallow.png"
copy_file "$GAME/assets/debug/water_polish/channel_mid.png" \
  "$DT/water-as-one-sheet/channel.png"
copy_file "$GAME/assets/debug/water_polish/drop_close.png" \
  "$DT/water-as-one-sheet/fall.png"
copy_file "$GAME/assets/debug/water_polish/aqueduct_mid.png" \
  "$DT/water-as-one-sheet/aqueduct.png"

# When the colony talks back — thought / alert / juice / stats iterate (never AI)
copy_file "$GAME/assets/debug/colonist_thoughts/colony_mid.png" \
  "$DT/when-the-colony-talks-back/cover.png"
copy_file "$GAME/assets/debug/problem_alerts_colony_720_mid.png" \
  "$DT/when-the-colony-talks-back/alerts.png"
copy_file "$GAME/assets/debug/juice_iter_mid.png" \
  "$DT/when-the-colony-talks-back/juice.png"
copy_file "$GAME/assets/debug/stats_iter_open_01.png" \
  "$DT/when-the-colony-talks-back/stats.png"

# Cutting flowing water cost — large wet surfaces where script time used to hitch (never AI)
copy_file "$GAME/assets/debug/water_polish/pond_far.png" \
  "$DT/cutting-flowing-water-cost/cover.png"
copy_file "$GAME/assets/debug/water_polish/channel_far.png" \
  "$DT/cutting-flowing-water-cost/channel.png"
copy_file "$GAME/assets/debug/water_deep_step/mid.png" \
  "$DT/cutting-flowing-water-cost/lake.png"

# Ranks that turn and march — formation movement / attack-turn / status chips (never AI)
copy_file "$GAME/assets/debug/archer_movement/mid.png" \
  "$DT/ranks-that-turn-and-march/cover.png"
copy_file "$GAME/assets/debug/attack_turn/mid.png" \
  "$DT/ranks-that-turn-and-march/attack-turn.png"
copy_file "$GAME/assets/debug/cavalry_movement/mid.png" \
  "$DT/ranks-that-turn-and-march/cavalry.png"
copy_file "$GAME/assets/debug/building_status_chips_mid.png" \
  "$DT/ranks-that-turn-and-march/status-chips.png"

# Five territories beyond the basin — frontier / quarry conquest iterate (never AI)
copy_file "$GAME/assets/debug/frontier/locked_far.png" \
  "$DT/five-territories-beyond-the-basin/cover.png"
copy_file "$GAME/assets/debug/frontier/locked_mid.png" \
  "$DT/five-territories-beyond-the-basin/locked.png"
copy_file "$GAME/assets/debug/frontier/conquered_mid.png" \
  "$DT/five-territories-beyond-the-basin/conquered.png"

# Materials instead of cost badges — build-dock materials iterate (never AI)
copy_file "$GAME/assets/debug/ui/materials_mid_900.png" \
  "$DT/materials-instead-of-cost-badges/cover.png"
copy_file "$GAME/assets/debug/ui/materials_close_720.png" \
  "$DT/materials-instead-of-cost-badges/close.png"
copy_file "$GAME/assets/debug/ui/materials_far_1080.png" \
  "$DT/materials-instead-of-cost-badges/far.png"

# Winter reserve on the colony desk — winter notice iterate (never AI)
copy_file "$GAME/assets/debug/ui/winter_mid_900.png" \
  "$DT/winter-reserve-on-the-desk/cover.png"
copy_file "$GAME/assets/debug/ui/winter_approaching_shortfall.png" \
  "$DT/winter-reserve-on-the-desk/shortfall.png"
copy_file "$GAME/assets/debug/ui/winter_collapsed_mid_900.png" \
  "$DT/winter-reserve-on-the-desk/badge.png"

# Raids on your strongest province — frontier / apron captures (never AI)
copy_file "$GAME/assets/debug/frontier/conquered_mid.png" \
  "$DT/raids-on-your-strongest-province/cover.png"
copy_file "$GAME/assets/debug/frontier/locked_mid.png" \
  "$DT/raids-on-your-strongest-province/locked.png"
copy_file "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$DT/raids-on-your-strongest-province/battle.png"

# Raids that finish the fight — melee / clash promo stills (never AI)
copy_file "$GAME/assets/promo/07_battle_melee_mid.png" \
  "$DT/raids-that-finish-the-fight/cover.png"
copy_file "$GAME/assets/promo/07_battle_clash_mid.png" \
  "$DT/raids-that-finish-the-fight/clash.png"
copy_file "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$DT/raids-that-finish-the-fight/overview.png"

# When the raid gives the colony back — apron / streets / clash (never AI)
copy_file "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$DT/when-the-raid-gives-the-colony-back/cover.png"
copy_scene "$DT/when-the-raid-gives-the-colony-back/colony.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png" \
  "$DT/cutting-colonist-lag/cover.png"
copy_file "$GAME/assets/promo/07_battle_clash_mid.png" \
  "$DT/when-the-raid-gives-the-colony-back/clash.png"

# Mid-game without the hitch — busy colony / water / battle / stats stills (never AI)
copy_scene "$DT/mid-game-without-the-hitch/cover.png" \
  "$GAME/assets/promo/02_city_timelapse_mid.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$DT/cutting-colonist-lag/cover.png"
copy_scene "$DT/mid-game-without-the-hitch/settlement.png" \
  "$GAME/assets/promo/01_settlement_orbit_mid.png" \
  "$DT/cutting-colonist-lag/settlement-orbit.png" \
  "$DT/soft-music-reloops/settlement-orbit.png"
copy_scene "$DT/mid-game-without-the-hitch/water.png" \
  "$GAME/assets/debug/water_polish/pond_far.png" \
  "$DT/cutting-flowing-water-cost/cover.png"
copy_scene "$DT/mid-game-without-the-hitch/battle.png" \
  "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$GAME_DIR/battle-overview.png"
copy_scene "$DT/mid-game-without-the-hitch/stats.png" \
  "$GAME/assets/debug/stats_iter_open_01.png" \
  "$DT/when-the-colony-talks-back/stats.png"

# Any order unlocks the raid — apron / settlement / building stills (never AI)
copy_file "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$DT/any-order-unlocks-the-raid/cover.png"
copy_scene "$DT/any-order-unlocks-the-raid/settlement.png" \
  "$GAME/assets/promo/01_settlement_orbit_mid.png" \
  "$DT/mid-game-without-the-hitch/settlement.png" \
  "$DT/cutting-colonist-lag/settlement-orbit.png"
copy_scene "$DT/any-order-unlocks-the-raid/buildings.png" \
  "$GAME_DIR/stonehouse.png" \
  "$GAME_DIR/production.jpg" \
  "$DT/first-steps-with-provincia/cover.png"

# No two soldiers alike — melee / clash / overview stills (never AI)
copy_scene "$DT/no-two-soldiers-alike/cover.png" \
  "$GAME/assets/promo/07_battle_melee_mid.png" \
  "$GAME/assets/promo/itch-refresh-2026-12-16/melee.jpg" \
  "$GAME/assets/promo/07_battle_clash_mid.png" \
  "$GAME_DIR/battle-clash.png"
copy_scene "$DT/no-two-soldiers-alike/clash.png" \
  "$GAME/assets/promo/07_battle_clash_mid.png" \
  "$GAME/assets/promo/itch-refresh-2026-12-16/gallery/3_battle.jpg" \
  "$GAME_DIR/battle-clash.png"
copy_scene "$DT/no-two-soldiers-alike/overview.png" \
  "$GAME/assets/promo/07_battle_overview_mid.png" \
  "$GAME_DIR/battle-overview.png"

# Carts, crates, and curled hands — production / sawmill / colonist stills (never AI)
copy_scene "$DT/carts-crates-and-curled-hands/cover.png" \
  "$GAME_DIR/production.jpg" \
  "$ITCH/05_production.jpg" \
  "$GAME/assets/images/sawmill-connected-03.png"
copy_scene "$DT/carts-crates-and-curled-hands/sawmill.png" \
  "$GAME/assets/images/sawmill-connected-03.png" \
  "$GAME_DIR/production.jpg"
copy_scene "$DT/carts-crates-and-curled-hands/colonist.png" \
  "$GAME_DIR/colonist-working.png" \
  "$GAME/assets/images/Colonists/roman_colonist_working.png" \
  "$DT/colonists-and-the-haul-board/colonist-working.png"
copy_scene "$DT/carts-crates-and-curled-hands/colony.png" \
  "$DT/colonists-and-the-haul-board/colony-at-work.png" \
  "$GAME_DIR/colony-overview.png"

# Before you go — quit feedback dialog captures (never AI)
copy_file "$GAME/assets/debug/feedback_quit/ask.png" \
  "$DT/before-you-go/cover.png"
copy_file "$GAME/assets/debug/feedback_quit/thanks.png" \
  "$DT/before-you-go/thanks.png"

# When the fields resume — forester zone / busy streets after raid (never AI)
copy_file "$GAME/assets/reference/game_vision/game_vision_05_forester_zone.png" \
  "$DT/when-the-fields-resume/cover.png"
copy_scene "$DT/when-the-fields-resume/colony.png" \
  "$DT/when-the-raid-gives-the-colony-back/colony.png" \
  "$ITCH/01_settlement_overview.png" \
  "$GAME_DIR/colony-overview.png" \
  "$GAME/assets/debug/colony_overview.png"

echo "==> Done. Assets in $SITE_PUBLIC"
