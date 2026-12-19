# Pack opening

Opening a pack is the payoff for playing, so it's built as a physical moment:
sealed foil booster → finger-tracked tear → cards slide out → one-by-one
reveal → summary. The server has already rolled and recorded the cards when
`/packs/$id` loads; everything here is presentation.

## Pieces

| File | Role |
| --- | --- |
| `src/lib/packs/opening.ts` | Pure state machine (`sealed → tearing → torn → revealing → done`), tear resistance, haptic tick spacing, renderer choice, the reveal stack geometry. Unit-tested. |
| `src/components/packs/PackOpening.tsx` | Orchestrator: reducer, renderer choice, hides the tab bar until the summary, hand-off from pack to cards, summary. |
| `src/components/packs/Pack3D.tsx` | React wrapper for the 3D pack: lazy-loads the scene, hit-tests the seam, haptics, tilt. |
| `src/components/packs/pack3d/scene.ts` | three.js scene (lazy chunk, ~137 KB gz). Pouch geometry, foil materials, tear, flecks, snap, card emergence. |
| `src/components/packs/art.ts` | Pack and card-back art drawn to canvas (no image assets): colour + metal/ink mask + holo pattern. Shared by 3D and CSS. |
| `src/components/packs/PackCss.tsx` | The pack without WebGL (and the poster while 3D loads): same art, CSS holo, same tear gesture. |
| `src/components/packs/PackReveal.tsx` | DOM reveal: face-down stack, tap/swipe to flip (turns the way you swiped), throw to advance, rarity moments. |
| `src/lib/ui/haptics.ts`, `src/components/packs/useDeviceTilt.ts` | Haptics (Vibration API; iOS 18+ switch-toggle tick) and device tilt (iOS asks via a "Tilt to shine" chip). |

## Renderer choice

3D when a hardware WebGL context exists (`failIfMajorPerformanceCaveat`),
motion isn't reduced, Save-Data is off and the GPU context hasn't been lost
this session. Otherwise the CSS pack. If the 3D chunk fails to load, the
context is lost, or it isn't up within 6 s, the CSS pack takes over in place.

## Feel

- **Tear:** grab anywhere on the top crimp band (generous hit area past the
  edges), drag across. The first ~12% is stiff (`resist`), then it gives; the
  strip follows through a stiff spring, peels up toward you and sheds foil
  flecks; a white torn edge grows along a jagged seam. Haptic ticks every 12%.
  Let go before ~⅔ and it heals with a wobble; past it (or all the way) it
  snaps: strip flies, flash, burst, camera kick.
- **Emergence:** the pouch is pulled down off five card backs, the camera
  dollies to card scale, and the backs settle into exactly the DOM stack's
  geometry (`STACK`), so the hand-off is invisible.
- **Reveal:** most common first, rarest last. Rare+ backs glow their tier
  before the flip; Rare gets a gold glint, Holo Foil a holo sweep and sparks,
  Mythic a shiver and held breath, then a flash, embers, rays and a kick.
- **Reduced motion:** every step and every piece of information, no tear
  theatrics, sparks, shakes or haptics.

## Performance

DPR capped at 2 (drops to 1.25 after sustained slow frames); one draw-light
scene; all GPU resources disposed on unmount; the reveal is mounted invisibly
while the pack idles so the hand-off doesn't drop a frame. The 3D chunk is
prefetched at idle on `/packs`.
