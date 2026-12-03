---
inclusion: always
---

# Product: Bad Reception

A Chrome extension that limits time on YouTube and social media by making the screen behave like dead hardware. YouTube is watched through an old analog TV that is losing its signal. Instagram and other social feeds are used through an old mobile phone that is losing its network. While there is signal the site stays usable and gets steadily less worth watching. At zero the set is off the air: the site cannot be seen or used until signal returns.

YouTube and Instagram are the two sites that matter most. x.com follows the Instagram rules.

Analog signal decay, once a flaw of old hardware, is brought back as the mechanism that protects attention.

## Who it is for

People who have tried site blockers and turned them off. They want friction that is hard to resent and hard to ignore.

## Core idea: one signal

- A single value, `signal`, from 0 to 100. It is shared across all tracked sites.
- Signal drains while a tracked site is in the active, focused tab.
- Signal refills while no tracked site is in the active tab.
- The screen is the only feedback. No pop-ups, banners, countdowns or "you have watched N minutes" messages on the page.

## Rules of the signal (defaults, all configurable)

| Situation | Change per minute |
|---|---|
| Passive viewing: YouTube Shorts, autoplay-next, YouTube home feed, any social feed | -4.0 |
| Intentional viewing: a YouTube video reached from search, a direct link or a subscription | -1.5 |
| Away from all tracked sites | +1.0 |
| Completed focus session (25 minutes) | +40 once, on completion |

- Signal is clamped to 0–100 at all times.
- Passive viewing must always drain strictly faster than intentional viewing.
- Time away must never lower the signal.
- An abandoned focus session gives no bonus.

## Features

1. **Signal engine**: pure logic that turns elapsed time and viewing context into a new signal value.
2. **Intent detection**: classifies the current page as passive, intentional or untracked.
3. **TV mode** on youtube.com: an old television cabinet is drawn around the whole browser window, and everything on its screen degrades in stages as signal drops.
4. **Phone mode** on instagram.com and x.com: the tab is moved into its own phone-sized window, so the site shows its real mobile layout, and an old handset is drawn around that window; everything on its screen degrades in stages as signal drops. If the window is made wide again, a phone-sized handset is drawn over the site's main column and the rest of the window is covered.
5. **Antenna ritual**: the user can fiddle with the antenna (TV) or raise the phone (phone mode) for a short burst of clear picture. The first use gives 20 seconds; each further use in the same visit gives half the previous duration. It does not change the signal value.
6. **Focus sessions**: a Pomodoro timer in the popup. Finishing one restores signal.
7. **Popup**: a signal meter drawn as reception bars, the focus timer, and settings.
8. **Demo mode**: a time multiplier (default 60x) so a full decay and refill cycle can be shown in under a minute. Clearly labelled in the popup while on.
9. **Try-it page**: a standalone web page with a signal slider over a sample video and a sample feed, so anyone can see both modes without installing.

## Principles

- **Diegetic only.** All on-page feedback must look like it comes from the TV or the phone.
- **Block only at zero.** Above zero the site inside the screen always works. At signal 0 the screen is fully covered, the site takes no clicks, scrolling or key presses, and its sound and video are paused. An antenna or raise-phone burst brings it back for the length of the burst. The page itself is never navigated, reloaded or rewritten, and the user can always close or leave the tab.
- **The device is always there.** The cabinet or handset frames the window at every stage, including full signal. At full signal the site inside the screen is untouched.
- **Local only.** No accounts, no network requests, no analytics. All state stays in the browser.
- **Safe to look at.** See `accessibility.md`. Reduced-motion users get a calm version of every effect.
- **Original artwork.** No real broadcaster, phone maker or network marks. Test cards, logos and typefaces must be our own or openly licensed.
