# AGENTS.md

A browser osu!mania finger trainer: a metronome, live note generation and keyboard/touch input.
There is no music and no beatmap.

## Shape of the project

`index.html` is the whole application. Inline CSS and JS, Canvas 2D, Web Audio. No build step, no
npm, no framework, no CDN, no network requests, no external fonts or assets. Opening the file
works; serving it statically works too. Keep it that way.

`LAZER_NOTES.md` records the osu!lazer source facts this app follows, with file and line.

## Stage and scroll

- Virtual stage is 480 units high, drawn into `H` pixels: `sc = H / 480`. The stage is centred
  and fills the viewport height. Under 820 px width the layout stacks.
- The judgement line is at `hy = H * hitpos / 480`, measured from the top. `hitpos` is the stable
  skin.ini `HitPosition` (240 to 480). Default 440.
- Notes and receptors are anchored by their **bottom edge**: a note is drawn at
  `y = hy - (t - now) * pps`. A perfect hit puts the note exactly on its receptor.
- Scroll speed comes from lazer's time range: `11485 / speed` ms covers 402 units of our 480-unit
  stage (lazer: 643.2 of 768, and `643.2 / 1.6 = 402`). So
  `pps = H * (402 / 480) * speed / 11.485` pixels per second, independent of `hitpos`.
  `11485 / speed` is the time to travel from the top of the stage to the line when `hitpos` is
  the legacy default 402. Lazer's non-legacy default is `HIT_TARGET_POSITION = 110` from the
  bottom, which is 411.25 from the top in our space.
- Column width is `cw * sc`, clamped so the stage fits the viewport; stage width is
  `keymode * lw`. Column order: mirrored white/blue, yellow centre in odd modes.

## Clock and input

- One song clock for rendering and judging:
  `now = performance.now() / 1000 + smoothedOffset`. The offset comes from
  `AudioContext.getOutputTimestamp()`, sampled about every 250 ms, corrected by at most 1 ms per
  frame, never decreasing. Never place notes or judge from `AudioContext.currentTime`.
- Input time comes from `KeyboardEvent.timeStamp` / `PointerEvent.timeStamp` (same origin as
  `performance.now()`), converted with the same offset. Never read the clock inside a handler.
- Audio events are scheduled in AudioContext time as
  `songTime + AudioContext.currentTime - clock()`, so they are heard at the song time.
- Metronome: click every beat from `t0 = start + 0.4 s`, accent every 4th beat. First note at
  `t0 + 4 * beat`. Row `i` at `firstNote + i * step`, `step = beat / snap`.
- No allocations in the frame loop: no `filter`/`map`/`some`/`every`, no object literals, no
  gradient or font creation. Use the cached layout, fonts and key-light gradients. Notes are
  time-sorted with a moving start index and per-lane LN end times.
- DOM panels update at most 10 Hz and only when a value changed.

## Judgement (lazer)

- Windows, half-widths in ms, OD 0/5/10: perfect 22.4/19.4/13.9, great 64/49/34,
  good 97/82/67, ok 127/112/97, meh 151/136/121, miss 188/173/158; `floor(interpolated) + 0.5`.
  At OD 8: 16.5, 40.5, 73.5, 103.5, 127.5, 164.5.
- A press hits the earliest unresolved note in its lane inside the miss window. Inside the miss
  window but outside meh (including early) is a Miss and consumes it.
- A note auto-misses at `+meh` (lazer `CanBeHit` uses the meh window).
- LN: head uses normal windows; tail uses 1.5x windows. A missed head counts two Misses.
  Releasing earlier than `tail - 1.5 * meh` is a Miss; holding past `tail + 1.5 * meh` misses.
- Accuracy weights MAX/300 1, 200 2/3, 100 1/3, 50 1/6, Miss 0. Combo rises on any non-Miss and
  resets on Miss. Mean error, early/late, UR (stddev x 10), max combo from running sums.
- `offset` is subtracted from the press time (positive = the player taps late).

## Pattern generator

- One phrase is one bar: `4 * snap` rows. Every type holds its shape for a whole phrase. `mixed`
  and `ln_mixed` pick a new sub-pattern only at a phrase boundary.
- `diff` 1-10 maps to `d = (diff - 1) / 9` and changes chord frequency and size, jack length and
  density, not just a chord coin.
- Chords land on beat rows (`row % snap === 0`), strongest on the downbeat, and are split across
  hands. Streams keep a persistent stair/cycle/split direction and mirror to the other hand when
  one hand would run longer than four notes.
- Stream = single notes only. Jumpstream = stream with jumps on beats. Handstream = singles,
  doubles and hands (3-note chords) on beats. Chordstream = 2-4 note chords on every beat over a
  stream. Jacks/minijacks = repeated-lane bursts with a cooldown. Chordjack = repeated or
  evolving chords. Trill = two alternating lanes for a phrase. Roll = directional adjacent-lane
  movement. Bracket = one-hand two-note chords alternating hands. Anchor = one lane repeated
  inside a moving pattern.
- Holds own their lane until `row + holdSteps`. `generateRow` returns per-row `count` and
  `holdSteps`; the frame loop builds `endTime` from `holdSteps * step`, never a fixed length.
- The generator snapshots keymode, snap, diff and type at session start, so moving a slider
  mid-run cannot corrupt the current phrase.
- Keep `generateRow` allocation-free: reuse the lane buffer, the result object and typed arrays.

## UI

- Dark, flat, compact. Solid docked panels: left settings (Pattern, Stage, Audio, Keys,
  Calibrate/Start), right Live, Judgements, Timing. Every slider has a typable number box.
- Pattern type and Skin are the only dropdowns. Snap is typed as `1/denominator`.
- Controls: lane keys play, `Esc` stops, `Enter` starts (Space is a lane key in odd modes).
  Pointer plays lanes with multi-touch. Blur fields on Enter/change.
- Results and calibration cards over the playfield. Judgement colours: MAX `#9ff0ff`,
  300 `#ffe066`, 200 `#8fe05a`, 100 `#5aa8ff`, 50 `#c0a4ff`, Miss `#ff6070`.
- Settings persist in `localStorage` under `m6k`, validated on load. Changing key mode resets
  the keys to that mode's default.

## Rules

- Do not change the pattern generator or the settings schema without being asked.
- Do not add dependencies, build tools or network features.
- When a lazer behaviour changes a rule here, update this file and `LAZER_NOTES.md` in the same
  change.
