---
inclusion: always
---

# Accessibility and safety

Static, rolling pictures and flicker can trigger seizures and migraines. These rules override any visual goal.

## Flash limits

- No effect may flash more than 3 times per second (WCAG 2.3.1).
- Static noise must be low contrast: the luminance difference between the darkest and brightest noise pixel is capped, and noise frames update at most 12 times per second.
- No full-frame switches between light and dark. The vertical roll moves the picture; it must not strobe it.
- No saturated red flashes.

## Reduced motion

When `prefers-reduced-motion: reduce` is set, or the user turns on "Calm effects" in the popup:

- Replace snow, roll, ghost flicker and intermittent overlays with static treatments: blur, desaturation, dimming and a fixed grain texture.
- Stages must still be clearly distinguishable from each other.
- The brief figure in the static is disabled.

## Sound

- Audio hiss never exceeds the page's own volume and never plays when the video is muted or paused.
- A "Mute effects sound" setting turns hiss off entirely.

## Controls

- The popup is fully usable by keyboard and labelled for screen readers.
- The signal level is exposed as text in the popup (for example "Signal 42 of 100"), not only as bars.
- The antenna control is reachable by keyboard and has an accessible name.
- While the site is blocked at zero, our own controls stay reachable by keyboard and the block is announced once to screen readers in plain words. Browser shortcuts and closing the tab are never interfered with.
