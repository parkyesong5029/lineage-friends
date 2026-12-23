# Map collision and line of sight

The browser (solo) and server (online) use the same collision routines in public/classic-navigation.js. All 19 map IDs (17 atlas images, with two ant cave aliases) retain the existing blocked-cell data.

- Character/monster movement uses a conservative 0.30-tile half-width footprint and continuously sweeps every segment. A blocked cell or corner cannot be bypassed even on a long frame or dash. Manual sliding is limited to independently safe axes. Click movement, pursuit and wandering use collision-aware A* with verified straight-segment smoothing.
- Spawn/NPC clearance exceptions are removed. The existing walkable connected region is determined from the mask. Invalid entrance, NPC, restored character and boss positions are relocated to valid connected floor; no wall cells are cleared. Creature spawning stays in the reachable region.
- Line of sight checks both endpoints and every intersected cell; a segment grazing a blocking corner is rejected. Melee, bows, spells, projectile impact and hostile AI check walls; loot and interactions also require sight.
- The prerendered map art is unchanged. Collision is based on the supplied map masks, rather than treating arbitrary image colors as terrain. A tall sprite drawn in front of a baked wall or roof may have visual overlap even though its ground footprint cannot enter that blocked tile.

Regression: node --test tests/*.test.*; browser test tests/collision-browser.cjs with local server, Playwright and TEST_URL/CHROMIUM_PATH. It enters all 19 maps and tests village, Gludio and ant-cave wall pairs with melee, magic, projectile, hostile attack, path around the obstacle and allowed open-floor attack. Online tests cover shared geometry and five client sessions. No live production save data is used.
