---
inclusion: always
---

# Product: Bad Reception

A Chrome extension that limits time on YouTube and social media by making the screen behave like dead hardware. YouTube turns into an old analog TV losing its signal. Social feeds turn into an old mobile phone losing its network. Nothing is ever blocked: the content gets steadily less worth watching.

Built for Kiroween 2026, Resurrection category: analog signal decay, once a flaw, is brought back as the mechanism that protects attention.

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
3. **TV mode** on youtube.com: degrades the video player in stages as signal drops.
4. **Phone mode** on social sites (x.com and instagram.com first): degrades the feed in stages as signal drops.
5. **Antenna ritual**: the user can fiddle with the antenna (TV) or raise the phone (phone mode) for a short burst of clear picture. The first use gives 20 seconds; each further use in the same visit gives half the previous duration. It does not change the signal value.
6. **Focus sessions**: a Pomodoro timer in the popup. Finishing one restores signal.
7. **Popup**: a signal meter drawn as reception bars, the focus timer, and settings.
8. **Demo mode**: a time multiplier (default 60x) so a full decay and refill cycle can be shown in under a minute. Clearly labelled in the popup while on.
9. **Try-it page**: a standalone web page with a signal slider over a sample video and a sample feed, so anyone can see both modes without installing.

## Principles

- **Diegetic only.** All on-page feedback must look like it comes from the TV or the phone.
- **Never block.** At signal 0 the content is unwatchable but the page still works, and the user can always leave.
- **Local only.** No accounts, no network requests, no analytics. All state stays in the browser.
- **Safe to look at.** See `accessibility.md`. Reduced-motion users get a calm version of every effect.
- **Original artwork.** No real broadcaster, phone maker or network marks. Test cards, logos and typefaces must be our own or openly licensed.
