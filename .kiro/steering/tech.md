---
inclusion: always
---

# Technology

## Stack

- **Chrome extension, Manifest V3.** Minimum Chrome 120.
- **TypeScript**, strict mode. No `any` in the signal engine.
- **Vite** for bundling (one build producing the service worker, content scripts and popup).
- **Vitest** for tests. **fast-check** for property-based tests.
- **No UI framework.** The popup and effects are plain TypeScript, DOM, Canvas 2D, CSS and SVG filters.
- **No runtime dependencies** in the shipped extension. Dev dependencies only.
- **ESLint + Prettier.**

## Commands

| Command | Purpose |
|---|---|
| `npm run build` | Build the extension into `dist/` |
| `npm run dev` | Rebuild on change |
| `npm test` | Run all tests once |
| `npm run lint` | Lint and type-check |
| `npm run demo` | Serve the try-it page locally |

## Manifest V3 rules

- The background is a service worker. It can be stopped at any time, so it must hold no state in memory. Read and write `chrome.storage.local` on every event.
- Never compute elapsed time from a running timer. Store timestamps and compute the difference when an event arrives.
- Use `chrome.alarms` for periodic ticks (minimum interval 30 seconds). Content scripts interpolate between ticks for smooth visuals.
- No remotely hosted code, no `eval`, no `new Function`, no inline scripts.
- Request the narrowest permissions that work: `storage`, `alarms`, and host permissions only for the tracked sites. Do not request `tabs` if `activeTab` or content-script messaging is enough. Never request `<all_urls>`.
- The extension makes no network requests of any kind.

## Effects

- Effects are overlays and CSS filters applied on top of the host page. Never remove or rewrite the host page's own DOM nodes.
- Overlays use `pointer-events: none` unless they are an interactive control (the antenna).
- Put all injected DOM inside a shadow root so host page styles cannot leak in or out.
- Host sites change their markup often. Find the video or feed through a small selector module with fallbacks, and fail quietly (no effect, no error) when nothing matches.
- Keep the page at 60 fps: draw noise on a small canvas and scale it up, and pause all drawing when the tab is hidden.

## Testing

- The signal engine is pure functions with no Chrome APIs, so it runs in plain Vitest.
- Every numbered rule in `product.md` under "Rules of the signal" must have a property-based test.
- Chrome APIs are accessed through a thin adapter so the background logic can be tested with a fake.
