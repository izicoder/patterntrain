# osu!mania Finger Trainer

A little browser thing for warming up your osu!mania fingers. Pick a pattern, turn on the metronome, and try to keep up. No songs, beatmaps, installs, or setup.

**[Give it a go](https://izicoder.github.io/patterntrain/)**

## What’s in it

- 4-10 keys, with these pattern styles:
  - streams, jumpstreams, handstreams, chordstreams, jacks, chordjacks, trills,
    rolls/stairs, brackets, anchors
- Set your BPM, scroll speed, snap, difficulty, and session length
- Difficulty controls how dense the pattern is: chord frequency and size, jack length, and note
  density all scale with it
- Play on your keyboard or tap the lanes
- Tweak your keys, hit sounds, and timing offset; run a quick calibration if you like
- See your accuracy, combo, judgements, and timing as you play
- Your settings stick around in your browser

## Playing

Hit **Enter** to start, then use the lane keys shown on the left. **Esc** stops the run. You can also click or touch the lanes. In odd key modes, **Space** is one of the lanes.

## Running it yourself

Open [`index.html`](index.html). That's the whole app: no build step, dependencies, or setup. A static file server works too.

Pattern-generator tests: `node pattern-tests.js` (Node only, nothing to install).

The [lazer notes](LAZER_NOTES.md) explain which osu!lazer behaviours the trainer follows. It’s a finger trainer, so it doesn’t load songs or beatmaps.
