# AGENTS.md

Instructions for AI agents (and humans) building this project.

## 1. What we are building

An osu!mania **finger trainer** for the browser. No music, no beatmaps. A metronome plays, notes are generated live on a snap grid, and the player taps along on a keyboard (or touch). It exists for raw finger training: streams, jumpstream, jacks, trills, rolls, LNs.

The owner is a 6K osu!mania player. **Fidelity to real osu!mania behaviour and feel matters more than novelty.** The main technical goal is a rendering and timing pipeline that stays perfectly smooth at very high scroll speeds and high refresh rates.

This file is the spec. Where it states a rule, follow it exactly. If you must deviate, change this file in the same commit and say why.

If a prototype `index.html` is present in the repo root, use it only as a behavioural reference for this spec, and delete it once the new app reaches parity (section 9).

## 2. Stack

| Concern | Choice |
|---|---|
| Build | **Vite + TypeScript (strict)** |
| Renderer | **PixiJS v8** (WebGL2, WebGPU when available), custom single `requestAnimationFrame` loop |
| Panels / dialogs | **Preact** + `@preact/signals`, fully separate from the game loop |
| Audio | Web Audio API (`latencyHint: "interactive"`), pre-generated `AudioBuffer`s |
| Unit tests | **Vitest** |
| Smoke / screenshot tests | **Playwright** |
| Hosting | **GitHub Pages** via GitHub Actions |

Rules:
- No runtime network requests: no CDNs, remote fonts, analytics, or telemetry. Fonts are `system-ui`.
- No UI framework or DOM elements in the hot path. Notes are never DOM nodes.
- Keep dependencies minimal. Adding anything beyond the list above needs a reason in the PR description.
- If PixiJS profiles badly, the approved fallback is raw WebGL2 with instanced quads. Do not switch to Phaser, Three.js, Godot or WASM.

## 3. Repo layout

```
index.html                 Vite entry
vite.config.ts             base set from env (Pages sub-path)
src/
  main.ts                  bootstrap, wires modules together
  state/
    settings.ts            schema, defaults, validation, persistence, migrations
    session.ts             state machine: idle > countIn > playing > results (also calibrating)
    stats.ts               live and final statistics
  audio/
    clock.ts               smoothed song clock (section 6.1)
    metronome.ts           lookahead scheduler, click buffers
    sfx.ts                 hit sound
    calibrate.ts           tap calibration
  core/
    rng.ts                 seedable RNG (mulberry32 or similar)
    patterns/              one file per pattern type + index.ts (section 5)
    chart.ts               note store, per-lane queues (section 6.2)
    judge.ts               windows, press/release, auto-miss, scoring
  input/
    keys.ts                keyboard + pointer, timestamps, rebinding
  render/
    app.ts                 Pixi app, resize, layout (section 7)
    textures.ts            pre-baked note/receptor/key-light textures
    stage.ts               stage, columns, bar lines, hit line, receptors, key lights
    notes.ts               sprite pools, LN bodies, visible window
    hud.ts                 combo and judgement text on the playfield
    debug.ts               F3 performance overlay (section 10)
  ui/
    App.tsx, Panel*.tsx, Card*.tsx, fields/*.tsx
    styles.css
tests/                     Vitest unit tests
e2e/                       Playwright tests
.github/workflows/pages.yml
AGENTS.md
```

Commands (put these in `package.json`): `dev`, `build`, `preview`, `test` (Vitest), `e2e` (Playwright), `lint`, `typecheck`.

## 4. Settings (data model)

One typed `Settings` object, validated on load (clamp every number, reset invalid enums, repair the key array length). Persist to `localStorage` (try/catch, tolerate missing or stale data) under a versioned key, with a `version` field and a migration function. If an older settings object from the prototype (key `m6k`) exists, import what maps cleanly.

| Key | Meaning | Default | Range / options |
|---|---|---|---|
| `keymode` | number of lanes | 6 | 4 to 10 |
| `bpm` | metronome BPM | 180 | 40 to 400 |
| `snap` | stored as notes per beat; edited as a **denominator** (`snap * 4`) | 4 (1/16) | denominator 1 to 64 (so 1/6 = 1.5 per beat) |
| `diff` | chord density | 5 | 1 to 10 |
| `type` | pattern type | `mixed` | section 5 |
| `len` | session length in seconds, 0 = endless | 0 | 0 to 3600 |
| `speed` | scroll speed | 24 | 5 to 40 |
| `cw` | column width in osu units | 34 | 15 to 80 |
| `skin` | note skin | `bar` | `bar`, `circle`, `arrow` |
| `hitpos` | HitPosition (skin.ini style) | 440 | 240 to 480 |
| `od` | overall difficulty | 8 | 0 to 10 |
| `metVol` | metronome volume | 50 | 0 to 100 |
| `hitVol` | hit sound volume | 30 | 0 to 100 |
| `offset` | input offset, ms | 0 | -400 to 400 |
| `aoff` | metronome click offset, ms | 0 | -400 to 400 |
| `keys` | lane key bindings | per mode | one key per lane |

Default keys: 4K `d f j k`; 5K `d f Space j k`; 6K `s d f j k l`; 7K `s d f Space j k l`; 8K `a s d f j k l ;`; 9K `a s d f Space j k l ;`; 10K `a s d f v n j k l ;`. Changing key mode resets keys to that mode's defaults.

## 5. Pattern generation (spec)

Notes are generated live, one **row** per snap step, starting after a 4-beat count-in. **Every snap step has at least one note. There are no random rests.** Difficulty only changes chord probability and size:

- `dc = (diff - 1) / 9`
- `cp = 0.5 * dc` (chance to add a chord note)
- `maxC = min(keymode, 1 + round(dc * 3))` (largest chord)

Generation runs ahead of the visible window, using a seedable RNG so sessions can be reproduced. All lanes must stay in `0..keymode-1`, and a row can never be empty.

Types (the generator keeps per-type state, reset at session start):

| Type | Behaviour |
|---|---|
| `random` | Chord size `z` starts at 1 and grows while `z < maxC` and `rng < cp`. Pick `z` lanes. If the previous row was a single note, exclude its lane. |
| `stream` | Single note. New lane = previous lane ±1 or ±2 within bounds (starts at the centre lane). |
| `jumpstream` | Alternate rows. On the "alt" rows, with probability `0.4 + 0.6*dc` play a 2-note chord, otherwise a single. Always exclude the previous row's lanes. |
| `handstream` | Like jumpstream with a `min(3, keymode >> 1)`-note chord. Only for keymode >= 6. |
| `jacks` | With 75% probability repeat the previous row's lanes exactly. Otherwise pick fresh lanes of the same size (first row: size 1, or 2 with probability `cp`). |
| `chordjack` | Chord size 2, or 3 with probability `0.2 + 0.5*dc`. Keep each previous lane with probability 0.6, then fill up to the size. |
| `trill` | Two lanes `a`, `b` alternating. Re-pick the pair every 8 to 15 notes. |
| `roll` | Sweep lanes 0 to last and back, never repeating the end lane. |
| `bracket` | Only for keymode >= 6. Alternate hands. Play two adjacent lanes inside that hand (left hand = first `keymode>>1` lanes, right hand = last `keymode>>1`). |
| `anchor` | One lane repeats every other row. Rows in between use a random other lane. The anchor lane re-rolls with 2% chance per row. |
| `mixed` | Every 8 to 17 rows, switch to a random allowed non-mixed rice type. |

**Chord inflation:** for `stream`, `trill`, `roll` and `anchor` (the types without their own chord logic), with probability `cp` add one extra lane while the row is smaller than `maxC`.

**Long-note (LN) types:** `ln_hold`, `ln_stream`, `ln_roll`, `ln_mixed` (switches every 8 to 17 rows between the other three). LN types never get chord inflation, and rice types never produce LNs.
- `ln_hold`: 1 held lane, or 2 with probability `0.25 + 0.45*dc`. Re-pick the lanes with 18% chance per row.
- `ln_stream` uses the `stream` lane logic. `ln_roll` uses the `roll` lane logic.
- LN length in snap steps `k`: `ln_hold` uses `2 + rand{0,1,2} + round((diff-1)/3)`, the others use 2. Tail time = `t + k*step - min(step*0.5, 0.05 s)`. This leaves a gap so the lane is free for the next head.
- A lane that still has an unfinished LN at row time `t` receives no new note at `t`.

## 6. Timing, input and judgement (spec)

### 6.1 Clock (the core of smoothness)

The song clock `clock.now()` returns seconds and is used for **rendering and judging**:

- Anchor the audio timeline to `performance.now()`: every ~250 ms read `audioContext.getOutputTimestamp()` and pair `contextTime` with `performanceTime`. Keep a smoothed offset estimate (low-pass) and clamp the per-frame correction (about 1 ms) so time **never jumps and never goes backwards**.
- `now = (performance.now() - origin) / 1000 + smoothedOffset`. It advances every frame at display rate and is independent of audio render-quantum quantisation.
- Audio events (metronome clicks, hit sounds) are scheduled in `AudioContext` time. Convert using the same offset.
- `KeyboardEvent.timeStamp` and `PointerEvent.timeStamp` share the `performance.now()` origin. Convert them straight to song time. **Do not read the clock inside input handlers.**

Session timeline: `t0` = start + 0.4 s. Metronome clicks every beat (`60/bpm`) from `t0`; accent every 4th beat (1500 Hz, others 1000 Hz, 60 ms). First note time `ns = t0 + 4 beats`. Row `i` is at `ns + i * step`, `step = beat / snap`. Show a big count-in number during the first 4 beats. If `len > 0`, stop generating after `len` seconds and end the session once all notes are resolved.

Offsets:
- `offset` (input): judging time = `hitTime - offset/1000`. Positive means the player taps late and gets compensated.
- `aoff` (click): shifts only when the metronome sound plays, not the notes.

### 6.2 Note store

Notes are stored data-oriented: typed arrays (or a preallocated ring buffer) for time, lane, tail time and state flags. **No object per note and no allocation in the frame loop.** Notes are time-sorted. Keep a queue per lane with a head index so the next judgeable note in a lane is O(1). The visible window is two moving indices, not a per-note test.

### 6.3 Judgement (osu!mania, OD from `od`)

Windows in ms: MAX `16`, 300 `64-3*od`, 200 `97-3*od`, 100 `127-3*od`, 50 `151-3*od`, Miss `188-3*od`. At OD 8 that is 16, 40, 73, 103, 127, 164.

- A press hits the **earliest unresolved note in its lane** if it is within the 50 window.
- A press earlier than the 50 window but inside the Miss window is a **Miss** and consumes that note (two Misses if it is an LN).
- A note not hit by `+50 window` auto-misses (an LN with a missed head counts two Misses: head and tail).
- LN: the head uses the normal windows. The tail uses **1.5x windows**. Releasing early (before `tail - 1.5*W50`) is a Miss. Still holding past `tail + 1.5*W50` auto-misses the tail.
- Accuracy weights: MAX 1, 300 1, 200 2/3, 100 1/3, 50 1/6, Miss 0. Combo increments on any non-Miss and resets on Miss.
- Stats: mean hit error (ms, negative = early), early/late counts, unstable rate = standard deviation of hit errors x 10, max combo, per-judgement counts. Maintain them with running sums, not arrays.
- A hit sound (900 Hz, 35 ms, `hitVol`) plays on every lane press, in and out of sessions.

### 6.4 Calibration

16 clicks at 100 BPM (0.6 s apart). Each tap (any lane key, Space, Enter, or click) is matched to the nearest click and its error in ms recorded. Discard the first 4, take the **median** of the rest, store it as `offset`, and show it on a dialog. Positive means the player taps after the click.

## 7. Rendering (spec)

The canvas fills the **entire viewport** and the stage is always horizontally centred.

- Virtual stage height is 480. Scale `sc = H / 480`. `hy = H * hitpos / 480` is the judgement line.
- **The judgement line is the bottom edge of the receptors and notes.** Every note is positioned by its bottom edge at `hy - (t - now) * pps`. A perfect hit makes the note exactly cover its receptor. Never anchor notes by their centre.
- Scroll: a note crosses the full stage height in `11485 / speed` ms, so `pps = H * speed / 11.485`. Speed is independent of hit position.
- Column width = `cw * sc` (clamped so the stage fits the viewport width). Note sizes derive from column width: bar width ~0.94 lw and height `max(12, 0.3 lw)`; circle radius 0.45 lw; arrow height ~0.9 lw. Text sizes scale with `sc`.
- Stage: dark background, stage side borders, faint column lines, beat and measure lines (beat alpha low, every 4th beat stronger), a faint hit line at `hy`.
- Receptors: outlined shapes at the hit line, filled when the lane key is held (held state, not a timed flash). Key light: a gradient rising `3.2 lw` above the hit line from the lane colour to transparent while held.
- LN: body drawn from head to tail (width ~0.8 lw for bars, 0.5 lw for others, low alpha), tail shown as a dimmer copy of the note shape. While held, the head stays on the hit line. Missed notes fade (alpha 0.25).
- Column colours: odd key counts have a **yellow** centre; otherwise mirrored index `m = min(i, km-1-i)`: even `m` white, odd `m` blue. 6K is W B W W B W.
- Arrows: outer lanes point left (left half) and right (right half), then alternate down and up going inward, with **up** in the centre of odd modes. 6K is left, down, up, up, down, right.
- HUD on the playfield: combo at 35% height; the last judgement with its ms error below it, fading over 500 ms; count-in number. Nothing else is drawn over the stage while playing.
- Hot-path rules: pooled sprites only `y` changes per frame; textures baked on resize at the current lane width and device pixel ratio; one stretched sprite per LN body; no filters, blend modes, or full-screen translucent overlays; avoid per-frame text creation (use bitmap text or cached textures). Create the renderer with `antialias: false`, `powerPreference: "high-performance"`, and try `desynchronized: true` where supported.

## 8. UI (spec, owner preferences)

- **Dark, flat, compact.** No gradients, bevels, drop shadows, title bar, window frame, status bar or retro styling. System font, 11 to 12 px.
- Two **solid, docked, always-visible** side panels flush to the left and right viewport edges, overlaying the canvas edges. Do not auto-hide them, and add no floating toolbars or corner buttons.
- Panels use **bordered sections** (a `fieldset`-like box: 1 px border, small radius, small blue bold legend). Keep that look.
- Left panel (about 222 px), sections in this order:
  - **Pattern**: Keys, BPM, Snap 1/, Chords (difficulty), Type, Length (s)
  - **Stage**: Scroll (shows the crossing time in ms), Col width, Hit pos, Skin, OD
  - **Audio**: Metronome, Hit sound, Input ms, Click ms
  - **Keys** (click a key to rebind): one box per lane
  - A row with **Calibrate** and a green **Start** (which becomes Stop while running)
- Right panel (about 148 px): **Live** (big combo, last judgement with ms, accuracy, notes judged, current pattern), **Judgements** (MAX, 300, 200, 100, 50, Miss, each in its colour), **Timing** (mean, early/late, UR, max combo). Update it at most 10 Hz and only when values change.
- **Every setting is typable.** Each slider has a number box beside it. Number boxes accept typed values, clamp on Enter or blur, and blur on Enter. Pattern type and Skin are the only dropdowns. Snap is typed as the denominator.
- Dialogs over the playfield: a Results card (accuracy, max combo, all judgement counts, mean, early/late, UR, Play again) and a Calibrating/Calibrated card. Plain dark rounded boxes.
- Judgement colours: MAX `#9ff0ff`, 300 `#ffe066`, 200 `#8fe05a`, 100 `#5aa8ff`, 50 `#c0a4ff`, Miss `#ff6070`.
- Controls: lane keys play. `Esc` stops a session. `Enter` starts one. Lane keys must work again right after editing a field (blur fields on Enter, and blur selects and sliders on change). Space is a lane key in odd modes, so it never starts a session there. Pointer: touching a lane plays it, with multi-touch.
- Under 820 px width the layout stacks: playfield on top (60% of viewport height), then the panels.

## 9. How to do the build properly

Work in this order. Each phase ends with passing tests and a commit. Do not start a phase before the previous one meets its acceptance criteria.

1. **Scaffold.** Vite + TS strict, ESLint, Prettier, Vitest, Playwright, the Pages workflow, `base` configured. Acceptance: `npm run build` and `npm test` pass, and an empty page deploys on Pages.
2. **Pure logic with tests.** `settings` (validation, migration, defaults), `rng`, every pattern generator, judgement windows and scoring, LN rules, chord limits. Acceptance: tests assert lane bounds, no empty rows, the key-mode restrictions, LN blocking and the gap rule, determinism for a fixed seed, and every judgement boundary at several ODs.
3. **Audio and clock.** Clock with drift smoothing, metronome scheduler, hit sound, calibration. Acceptance: the debug overlay (section 10) shows drift between the smoothed clock and the audio timeline stays tiny, and `now()` never decreases.
4. **Renderer.** Stage, receptors, key lights, notes, LNs, HUD, all three skins, scaling. Acceptance: Playwright screenshots confirm the bottom edge of a note on the hit line coincides with the receptor bottom edge for each skin, and the stage scales with viewport height. The frame budget (section 10) is met at maximum scroll speed.
5. **Session and input.** State machine, press/release, timestamps, rebinding, touch. Acceptance: a scripted session produces expected judgements, early/late presses behave per section 6.3, LN release rules pass.
6. **UI.** Panels, fields, dialogs per section 8. Acceptance: every field is typable, clamped and persisted, and lane keys work right after editing a field.
7. **Polish and parity pass.** Walk the manual checklist below on desktop and a phone. Delete the prototype `index.html` if present. Update this file to match what exists.

### Manual checklist (run before every release)

1. Loads with no console errors, panels render, stage centred and full height.
2. Start, count-in, notes scroll, metronome clicks, Esc stops, Results shows.
3. Every pattern type looks different, in 4K, 6K and 10K (mode-restricted types hidden when invalid).
4. LN: hold, early release, late release, missed head.
5. Calibration sets a sensible offset and the Input ms box updates.
6. Every number box accepts typing and clamps. Lane keys work afterwards.
7. Rebinding keys (including Space) and switching key modes.
8. All skins: note bottom edge exactly on receptor bottom edge.
9. Resize and fullscreen: scaling follows height.
10. Phone: multi-touch lanes work, layout stacks.
11. A 5-minute session at maximum scroll speed and 1/16 snap shows no dropped-frame spikes.

## 10. Performance requirements and tooling

- **Targets:** no visible stutter at the maximum scroll speed at 1/16 snap on a 144 Hz display, and on a mid-range laptop with 4x CPU throttling. p99 frame time under 1.5x the refresh interval. Under 2 ms of CPU per frame at 144 Hz. Zero allocations per frame (verify with a flat heap over 5 minutes in Chrome's memory timeline).
- **Debug overlay (F3):** frame-time graph with p95 and p99, GC/long-frame markers, drift between the smoothed clock and `getOutputTimestamp()`, and input timestamp jitter. Build it early and use it to justify every perf decision.
- Never accumulate position deltas. Always compute from time. Never read layout (`getBoundingClientRect`) inside the frame loop. Update DOM panels only from a throttled store, never from the render loop directly.

## 11. Hosting on GitHub Pages

- `vite.config.ts`: `base` from an env var, `/<repo>/` on Pages and `/` locally.
- Workflow `.github/workflows/pages.yml`: on push to `main`, `actions/checkout`, `actions/setup-node` (LTS), `npm ci`, `npm run build`, `actions/upload-pages-artifact` (path `dist`), then `actions/deploy-pages`. Repo Settings > Pages > Source: GitHub Actions.
- The build output must work from a sub-path and contain no absolute `/` asset URLs.

## 12. Conventions

- Strict TypeScript, no `any` without a comment. Pure logic modules (`core/`, `state/`) must not import DOM, Pixi, or Web Audio.
- Small focused commits with clear messages. Do not mix behaviour changes with refactors.
- Comment the *why* for timing, clock, and judgement code. Cite the section of this file.
- Any change to a rule, setting, id, or storage format updates this file in the same commit.
- Do not change gameplay or UI behaviour described here without asking the owner.

## 13. Backlog (after the build reaches parity)

1. Visual offset setting (separate from audio and input).
2. Count-in length setting and optional pre-roll.
3. Pause and resume with a short re-count.
4. BPM ramp mode (start BPM, end BPM, step per N seconds).
5. Pattern weights for Mixed mode, and a seed field for reproducible sessions.
6. Named setting profiles (save, load, delete).
7. Session history in `localStorage` with a small table and trend, export and import as JSON.
8. Per-lane accuracy and mean error on the Results card.
9. Optional hit-error bar on the playfield.
10. Pattern options: jack length, trill span, roll direction, bracket size, max simultaneous LNs.
11. Metronome options: subdivision clicks, click sounds, accent patterns. Hit sound choices.
12. Offline support (PWA manifest and service worker).
13. Accessibility: aria labels on number boxes, reduced-motion setting.
