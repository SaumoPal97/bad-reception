# Bad Reception

A Chrome extension that puts YouTube inside a dying TV and Instagram inside a dying phone. The longer you stay, the worse the reception, until the station goes off the air.

**[Try it in your browser](https://saumopal97.github.io/bad-reception/)** (no install) · [Install the extension](#install) · [How it was built with Kiro](#built-with-kiro)

![The try-it page: a television and a handset losing signal](docs/screenshots/try-it.png)

## What it does

Bad Reception keeps one number, your **signal**, from 100 down to 0. It is shared across YouTube, X and Instagram.

| Situation | Change per minute |
|---|---|
| A video you searched for, opened from a link, or reached from subscriptions | −1.5 |
| Shorts, autoplay-next, the YouTube home feed, any social feed | −4.0 |
| Away from all tracked sites | +1.0 |
| Completing a 25-minute focus session | +40, once |

As the signal falls, the screen gets worse, in six stages.

- **On YouTube** an old television cabinet is drawn around the whole browser window, and everything on its screen decays: a little snow, then ghosting, then heavy snow with the colour draining away and the picture rolling, then almost nothing but static, then a sign-off and a test card.
- **On Instagram and X** the tab moves into its own phone-sized window, so the site lays itself out for a phone, and an old handset is drawn around it: the bars drop, pictures arrive line by line, the feed breaks into blocks, the colours collapse into a green-grey LCD, and at zero the screen reads No Service. (Turn **Phone window** off in the popup to stay in the tab; a phone-sized handset is then drawn over the feed and the rest of the window is covered.)

**While there is signal, the site works**; it just gets steadily less worth watching. **At zero it is off the air:** the screen is fully covered, the site takes no clicks, scrolling or key presses, and its video and sound are paused, until you have been away long enough for some signal to return. The page itself is never navigated, reloaded or rewritten, and you can always close the tab.

You can drag the **antenna** on the cabinet (or raise the phone) for a burst of clear, working screen, even at zero: 20 seconds the first time, 10 the next, then 5. It never changes your signal.

| On YouTube | On Instagram and X | The popup |
|---|---|---|
| ![An old television cabinet around the browser window](docs/screenshots/tv-window.png) | ![An old handset over the feed](docs/screenshots/phone-window.png) | ![The popup with reception bars and a focus session](docs/screenshots/popup.png) |

## Install

1. Download the zip from the [latest release](https://github.com/SaumoPal97/bad-reception/releases/latest) and unzip it. (Or build it: see [Development](#development).)
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the unzipped folder.
3. Open YouTube or Instagram. Click the extension's icon to see your signal.

The toolbar icon carries the current signal as a badge: green while reception is good, amber when it is bad, and OFF at zero. In the popup you can also change the drain and refill **Rates**, and **This week** shows the last seven days: time on feeds, time on chosen videos, times off the air and focus sessions completed. All of it stays on your machine.

On the wide handset (with **Phone window** off) the keys work: the soft keys go back and home, the D-pad scrolls, and keys 1 to 4 open the site's main places.

To see every stage quickly, turn on **Demo mode** in the popup. Time then runs 60 times faster, a focus session takes 25 seconds, and a slider sets the signal directly.

Chrome 120 or later.

## Privacy and permissions

Everything stays on your machine.

- Permissions: `storage` (your signal and settings) and `alarms` (to settle the signal and finish focus sessions). Nothing else. Moving a tab into the phone window needs no permission.
- Content scripts run only on `youtube.com`, `instagram.com`, `x.com` and `twitter.com`.
- The extension makes no network requests. The build fails if a network call appears in any bundle.

## Safe to look at

Static, rolling pictures and flicker can trigger seizures and migraines, so these limits are project rules with tests behind them:

- Nothing flashes more than 3 times a second. Noise updates at most 12 times a second, with a capped brightness range. No saturated red flashes.
- With "reduce motion" set in your system, or **Calm effects** on in the popup, every animated treatment is replaced by a still one (blur, dimming, fixed grain). The stages stay distinguishable.
- The hiss is never louder than the video, never plays while the video is muted or paused, and can be turned off with **Mute effects sound**.

## Development

```sh
npm install
npm test          # unit and property-based tests (Vitest + fast-check)
npm run lint      # ESLint and the TypeScript compiler
npm run build     # the extension, into dist/
npm run zip       # dist/ packed for a release
npm run demo      # build and serve the try-it page
npm run build:demo
```

| Folder | What lives there |
|---|---|
| `src/engine/` | The pure signal engine: drain, refill, focus sessions, antenna bursts, settling stored state |
| `src/intent/` | Pure page classification: passive, intentional or untracked |
| `src/platform/` | The only code that may touch `chrome.*`, with in-memory fakes for tests |
| `src/background/` | The service worker. It keeps nothing in memory between events |
| `src/content/` | The TV and phone renderers and the page reporter |
| `src/popup/` | The toolbar popup |
| `src/demo/` | The try-it page |

No runtime dependencies.

## Built with Kiro

All of the application code was written by Kiro, spec first.

- **Specs** (`.kiro/specs/`): seven features, each as requirements, a design with numbered correctness properties, and small tasks. 127 requirements, 109 correctness properties, 353 tasks.
- **Property-based tests**: every correctness property has a fast-check test, tagged with the spec and property it checks.
- **Steering** (`.kiro/steering/`): the product rules, the technical limits, the folder structure, the look of each stage, and the accessibility limits.
- **Hooks, agents and MCP** (`.kiro/hooks/`, `.kiro/agents/`, `.kiro/settings/mcp.json`): tests after each task, lint on save, a guard against network code, a manifest check, a build-log entry and a commit per task; an effects agent and a reviewer; a Playwright server for screenshots.
- **Build log** ([`docs/build-log.md`](docs/build-log.md)): what was built in each task, every counterexample fast-check found, and every note from running the real extension in a browser.

Kiro was run from its CLI in headless mode with file tools only. Between sessions the tests, the build and a real browser were run from outside and the results passed back to Kiro; the build log marks those notes as "operator".

## Credits and licence

MIT. See [LICENSE](LICENSE).

The try-it page's broadcast and feed are original and drawn in code. Bad Reception is not affiliated with YouTube, Instagram or X.
