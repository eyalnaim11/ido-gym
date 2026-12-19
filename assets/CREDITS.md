# Asset credits (CC0 only)

Earlier assets (textures in assets/textures/, models in assets/models/ before 2026-12-07): Poly Haven (polyhaven.com), CC0, copied from
~/Documents/gym-game/assets/ under the original stage-1 spec.

## Added 2026-12-07 (realism pass)
| Asset | Source | Licence | Used as |
|---|---|---|---|
| Island Tree 01 (`island_tree_01`) | https://polyhaven.com/a/island_tree_01 | CC0 | assets/models/tree_olive_a (simplified: leaves pruned + 4 tris/leaf, wood 2%, 1k textures) |
| Island Tree 02 (`island_tree_02`) | https://polyhaven.com/a/island_tree_02 | CC0 | assets/models/tree_olive_b, tree_olive_far (simplified the same way, far = lighter) |
| Othonna Cerarioides (`othonna_cerarioides`) | https://polyhaven.com/a/othonna_cerarioides | CC0 | assets/models/cypress (3 variants of the original plants, 1k textures) |
| Kloofendal 48d Partly Cloudy (Pure Sky) 2K HDRI (`kloofendal_48d_partly_cloudy_puresky`) | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky (Greg Zaal, sky edits Jarod Guest) | CC0 | assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr: daylight sky background + lighting, blended over the procedural sky by sun height (night / sunrise / sunset stay procedural) |

Ido's room poster (night stadium, ball in the grass) is drawn in code on a canvas: no crest, logo, team or player. The curtains use the existing Poly Haven fabric texture (`fabric_pattern_07`), the punching bag the existing `fabric_leather_01`.

Stage 4 (aerobic room, pitch, luxury upgrades): no new downloaded assets. Everything new is built in code from the textures above (Poly Haven CC0) and canvas drawings (net twine, poster). Football pitch, goals, nets, stripes: generic, no crest, logo, club, player or kit design.

## Fix list 1 (2026-12-07)
| Asset | Source | Licence | Used as |
|---|---|---|---|
| Street Lamp 01 (`street_lamp_01`) | https://polyhaven.com/a/street_lamp_01 | CC0 | assets/models/lantern_head (only the lantern head above y = 3.02, simplified, lit bulb + frosted glass): gate pillars + street lights |
| Rubberized Track (`rubberized_track`) | https://polyhaven.com/a/rubberized_track | CC0 | assets/textures/rubberized_track (aerobic room floor; stage 5 running track) |
| Island Tree 01 (`island_tree_01`) | (see above) | CC0 | assets/models/tree_olive_a_near: a second, much denser version (22 000 small leaves, ~99k triangles) for the garden trees the player can walk up to |

The cypress-like `othonna_cerarioides` scan was dropped (read as a spiky weed); `island_tree_02` is now only the light far-ring variant.

## Fix list 2 (2026-12-07)
| Asset | Source | Licence | Used as |
|---|---|---|---|
| Ottoman 01 (`Ottoman_01`) | https://polyhaven.com/a/Ottoman_01 | CC0 | assets/models/Ottoman_01: two leather poufs in the third-floor game room (replace the bean bags) |
| Throw Pillows 01 (`throw_pillows_01`) | https://polyhaven.com/a/throw_pillows_01 | CC0 | assets/models/throw_pillows_01: cushions on the game-room sofa |

The game-room sofa is the existing scanned `sofa_03`. The trophy-cabinet glass is now a code material (`glassCab`: near-clear, strong environment reflection, Fresnel alpha); no new asset.

## Stage 6 (2026-12-09)
| Asset | Source | Licence | Used as |
|---|---|---|---|
| Lantern Chandelier 01 (`lantern_chandelier_01`) | https://polyhaven.com/a/lantern_chandelier_01 | CC0 | assets/models/lantern_chandelier_01 (1k): the living-room chandelier; the glass is rendered as plain transparency |

Everything else new in stage 6 is built in code from the textures above (Poly Haven CC0) and canvas drawings: the 25 cm pool tile texture, the limestone ashlar texture, the name plate (same canvas style as the porch sign). No crest, logo, club, player or kit design; the speakers and gym equipment details carry no brand names.

## Cardio machines: treadmill + upright bike (2026-12-09)
No new downloaded assets. The powder-coat, satin-plastic and brushed-aluminium normal / roughness maps and the belt texture are generated in code (value noise, canvas); the fine rubber grain reuses the existing Poly Haven `rubberized_track` normal + roughness maps (CC0, credited above). The console screens are canvas drawings (generic digits, no brand). No brand names, logos or trademarks anywhere on the machines (the plates are blank).

## Music (2026-12-10)
Nine CC0 tracks from OpenGameArt in assets/music/ (titles, authors and links in assets/music/README.md). Mixkit music was rejected: its free licence forbids video games.
