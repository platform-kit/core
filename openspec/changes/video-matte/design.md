# Design

## Decisions

1. **One window, fitted with container units.** The matte is a full-frame layer (`container-type: size`) holding one window sized `min(100cqw, 100cqh × r)` by `min(100cqh, 100cqw ÷ r)` and centred; a black box-shadow fills everything outside it. The same rule gives letterbox or pillarbox bars for any frame shape, including fullscreen on a 16:10 screen, with no script or resize listener.
2. **Stacking inside the skin.** The Video.js skin stacks its poster above the media with no z-index, its control backdrop at 10, title at 20 and controls at 30. The matte sits at 4 (above video and poster) and the caption layer at 5. Under the backdrop, the bars are frosted with the picture while the skin dims a paused frame, as bars baked into a film would be.
3. **Parsing lives in the shared library** (`src/lib/media-matte.ts`), so the build's content rule and the player read a value identically. A YAML `2.35:1` unquoted is a YAML 1.1 sexagesimal number in some parsers; the docs ask for quotes, and a bare number works too.
4. **Captions stay where they are.** The overlay line already sits just above the control bar; at 2.35:1 in a 16:9 frame that is the lower edge of the picture, clear of the controls.

## Risks / Trade-offs

- [The upload already carries baked-in bars] → a matte at the same ratio overlaps them exactly and changes nothing visible; a wrong ratio shows as a sliver of picture or a thicker bar, which the author sees at once.
