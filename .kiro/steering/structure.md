---
inclusion: always
---

# Project structure

```
.kiro/                 Kiro specs, steering, hooks, agents, settings (committed)
src/
  engine/              Pure signal logic. No Chrome or DOM imports allowed here.
  intent/              Page classification: passive, intentional, untracked
  background/          Service worker: time tracking, alarms, storage
  platform/            Thin adapters over chrome.* APIs, plus fakes for tests
  content/
    shared/            Shadow-root mount, signal subscription, stage mapping
    tv/                TV mode for YouTube
    phone/             Phone mode for social feeds
  popup/               Signal meter, focus timer, settings
  demo/                Try-it page (runs without the extension)
tests/                 Mirrors src/. Property tests end in .property.test.ts
public/                manifest.json, icons, fonts
docs/
  build-log.md         Appended to after each spec task
```

## Conventions

- One responsibility per module. `engine/` and `intent/` must stay importable from the demo page and from tests without any browser extension APIs.
- The effects read one input: the current signal reading (its stage, and how far through that stage it is). They never read storage or the wall clock to decide how degraded to be.
- How degraded a stage looks is decided by pure functions of the signal reading, so it can be property-tested without a browser. Drawing code only renders what those functions return.
- Stage thresholds live in one place, `src/content/shared/stages.ts`, and are used by TV mode, phone mode and the demo page.
- File names are kebab-case. Types and classes are PascalCase. Functions and variables are camelCase.
- Named exports only.
- Every public function in `engine/` has a doc comment stating its invariants.
