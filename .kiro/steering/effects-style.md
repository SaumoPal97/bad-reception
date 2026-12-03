---
inclusion: fileMatch
fileMatchPattern: ["src/content/**/*", "src/demo/**/*", "src/popup/**/*"]
---

# Effects style guide

Each stage must be recognisable from real hardware at a glance, and each must be clearly worse than the one before. Transitions between stages are gradual, never a hard cut.

## Stages

| Stage | Signal | TV mode (YouTube) | Phone mode (social feed) |
|---|---|---|---|
| 0 Clear | 100–80 | Untouched page inside the cabinet | Untouched page inside the handset, 5 bars |
| 1 Weak | 80–60 | Faint snow, slight colour bleed at edges | 4 bars, images reveal top to bottom, line by line |
| 2 Poor | 60–40 | Ghosting (a faint offset double image), scanlines, colours wash out | 3 bars, images shown at low resolution with blocky pixels, new posts appear after a delay |
| 3 Bad | 40–20 | Picture rolls vertically now and then, heavy snow, audio hiss mixed in | 2 bars, feed shifts to a monochrome green-grey LCD palette |
| 4 Failing | 20–1 | Mostly static, picture breaks through briefly | 1 bar, "Searching for network…" covers the feed on and off |
| 5 Off-air | 0 | Station sign-off, then a test card over the whole screen. The site is blocked | 0 bars, "No Service" over the whole screen. The site is blocked |

## The device

- The effects cover the whole screen: the entire window inside the frame, on every page of the site. No part of the site is left outside the treatment.
- **TV cabinet (YouTube):** a thin bezel along the top and sides, rounded inner screen corners, and a control strip along the bottom with the maker's badge "BAD RECEPTION", two knobs, a speaker grille and a power lamp that dims with the signal. The antenna stands on the cabinet.
- **Handset in the phone window (Instagram, X):** the tab lives in a phone-sized window (about 430 px wide), where the site lays itself out for a phone. There the handset is slim: a top strip with the reception bars, the maker's badge, an earpiece grille and the raise-phone control, thin side edges and a thin chin with rounded corners. It never covers the bottom of the page, because that is where these sites put their own navigation on a phone.
- **Handset in a wide window (fallback):** a phone-sized, upright candy-bar handset, not a frame around the whole window. Its screen is a phone-sized window (about 360 to 480 px wide, wider only where the site's own column is wider) placed over the site's main column, so the feed shows through it at its normal size. Above the screen: the reception bars, the maker's badge and an earpiece grille. Below it: two soft keys, a D-pad, a keypad and the raise-phone control. Everything outside the handset is covered by a plain dark backdrop that takes no input: the site is used through the phone's screen and nowhere else.
- It should read as a real object: bevels, a highlight, seams or screws. Not a flat coloured border.
- The site shows through the screen at its normal size and is never rescaled or restyled. On the television the frame covers the page's edges; on the handset everything outside the handset is covered. The device takes pointer events itself.

## Look

- **TV:** curved-glass vignette, visible phosphor scanlines, warm slightly green-shifted whites, rounded corners. Snow is fine-grained and monochrome, not coloured confetti.
- **Phone:** chunky pixel type, hard-edged reception bars, flat LCD colours with no gradients or shadows.
- **Type:** pixel lettering is drawn from our own bitmap font defined in code. No font files, no web fonts.
- **Test card and sign-off:** our own original design. No real broadcaster names, logos or recognisable test patterns.
- **A figure in the static, used sparingly:** at stages 4 and 5 a faint figure or face may appear in the static for a fraction of a second. It must be subtle enough to doubt.

## Antenna ritual

- TV: a small rabbit-ears antenna stands on the cabinet. Dragging it clears the picture for the burst duration, then the picture decays back over about 2 seconds.
- Phone: a "raise phone" control on the handset does the same.
- Show the shrinking return only through the effect itself: each burst is visibly shorter. No numbers.

## Rules

- Follow `accessibility.md` for every effect.
- Above zero, never disable the site's own controls inside the screen (play, pause, volume, close, navigation). The frame may cover the edges of the page.
- At zero the site is blocked as `product.md` says: fully covered, no input reaches it, its media is paused. Our own controls stay usable.
- At full signal the page inside the screen must be pixel-identical to the site without the extension. Only the frame is drawn.
- Build injected DOM with `createElement` and `textContent` only. YouTube enforces Trusted Types, so `innerHTML`, `outerHTML` and `insertAdjacentHTML` throw there.
- The frame and the whole-screen treatment are fixed to the viewport. On YouTube watch and Shorts pages the degraded picture is also drawn inside the player element, above the video and below the player controls, so it shows in fullscreen. At zero, fullscreen is left so that the block applies.
