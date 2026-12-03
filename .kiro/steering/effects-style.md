---
inclusion: fileMatch
fileMatchPattern: ["src/content/**/*", "src/demo/**/*", "src/popup/**/*"]
---

# Effects style guide

Each stage must be recognisable from real hardware at a glance, and each must be clearly worse than the one before. Transitions between stages are gradual, never a hard cut.

## Stages

| Stage | Signal | TV mode (YouTube) | Phone mode (social feed) |
|---|---|---|---|
| 0 Clear | 100–80 | Untouched picture | Untouched feed, nothing drawn on the page (the popup shows 5 bars) |
| 1 Weak | 80–60 | Faint snow, slight colour bleed at edges | 4 bars, images reveal top to bottom, line by line |
| 2 Poor | 60–40 | Ghosting (a faint offset double image), scanlines, colours wash out | 3 bars, images shown at low resolution with blocky pixels, new posts appear after a delay |
| 3 Bad | 40–20 | Picture rolls vertically now and then, heavy snow, audio hiss mixed in | 2 bars, feed shifts to a monochrome green-grey LCD palette |
| 4 Failing | 20–1 | Mostly static, picture breaks through briefly | 1 bar, "Searching for network…" covers the feed on and off |
| 5 Off-air | 0 | Station sign-off, then a test card | 0 bars, "No Service" |

## Look

- **TV:** curved-glass vignette, visible phosphor scanlines, warm slightly green-shifted whites, rounded corners. Snow is fine-grained and monochrome, not coloured confetti.
- **Phone:** chunky pixel type, hard-edged reception bars, flat LCD colours with no gradients or shadows.
- **Type:** pixel lettering is drawn from our own bitmap font defined in code. No font files, no web fonts.
- **Test card and sign-off:** our own original design. No real broadcaster names, logos or recognisable test patterns.
- **Halloween touch, used sparingly:** at stages 4 and 5 a faint figure or face may appear in the static for a fraction of a second. It must be subtle enough to doubt.

## Antenna ritual

- TV: a small rabbit-ears antenna sits at the top corner of the player. Dragging it clears the picture for the burst duration, then the picture decays back over about 2 seconds.
- Phone: a "raise phone" control at the top of the feed does the same.
- Show the shrinking return only through the effect itself: each burst is visibly shorter. No numbers.

## Rules

- Follow `accessibility.md` for every effect.
- Never cover or disable the host page's own controls (play, pause, volume, close, navigation).
- The untouched state must be pixel-identical to the site without the extension.
- Build injected DOM with `createElement` and `textContent` only. YouTube enforces Trusted Types, so `innerHTML`, `outerHTML` and `insertAdjacentHTML` throw there.
- On YouTube the overlay lives inside the player element, above the video and below the player controls, so it also shows in fullscreen.
