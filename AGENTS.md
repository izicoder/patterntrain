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

- Tap notes only. LN pattern types were removed for now and need a separate hold-note rewrite.
- One phrase is one bar: `4 * snap` rows. `mixed` picks a new sub-pattern only at a phrase boundary.
  Every type keeps its shape for the whole phrase.
- `diff` 1-10 maps to `d = (diff - 1) / 9`. It controls the share of 1/16 bursts, chord size and
  chord frequency, jack burst and rest length, trill segment length and pair changes, and anchor
  tightness. It is not just a chord coin.
- Default density is 1/8 (`gap = snap / 2`), with 1/16 bursts (`gap = snap / 4`) that become common
  at high difficulty. Empty rows are rests and are normal.
- Stream: singles only at one constant gap, with no same-lane repeats. Jumpstream: stream plus jumps
  on 1/1 or 1/2, never two adjacent chords and never more than 2 notes. Handstream: stream plus
  hands (3-note chords) on 1/1 or 1/2, with occasional jumps. Chordstream: singles between 2-4 note
  chords on 1/1 or 1/2, using 3+ note chords outside 4K.
- Jacks: isolated 3-7 note same-lane bursts, each in a new lane, separated by rests. No stream
  background. Chordjack: dense repeated or evolving 2-4 note chords that keep 1-3 lanes between rows,
  with minijacks and longjacks; no stream filler. `mixed` only picks chordjacks at higher difficulty.
- Trill: segments of 3+ notes alternating between exactly two lanes; the pair may change between
  segments. Roll: explicit cycles of `keymode` notes that use every lane once (ascending,
  descending, inside-out or rotated); it does not use the stream walker.
- Bracket: two-note chords on adjacent lanes within one hand, alternating hands. No cross-hand
  jumps. Anchor: one lane on every second note inside a moving walk around it, for a 35-50% share of
  the phrase.
- Each type has its own phrase generator and a validator in `index.js`. `pattern-tests.js` runs the
  validators across keymodes, snaps and difficulties. Keep `generateRow` allocation-free: reuse the
  phrase row buffers, lane buffer and result object.
- The generator snapshots keymode, snap, diff and type at session start, so moving a slider
  mid-run cannot corrupt the current phrase.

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
