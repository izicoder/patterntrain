# osu!mania Finger Trainer

A lightweight browser trainer for osu!mania finger control. It generates playable patterns against a metronome and judges keyboard or multitouch input. There is no music, beatmap, build step, or external dependency.

**Play now:** <https://izicoder.github.io/patterntrain/>

## Features

- 4–10 key modes with configurable patterns, BPM, snap, difficulty, and session length
- Adjustable scroll speed, column width, hit position, OD, and note skin
- Keyboard and multitouch play with configurable key bindings
- Metronome, hit sounds, input offset, and tap calibration
- Live judgements, accuracy, combo, and timing statistics
- Settings saved in the browser

## Run locally

Open [`index.html`](index.html) in a browser, or serve this folder with any static file server. The app is self-contained in that file.

## Controls

- Press the displayed lane keys to play; click or touch lanes for pointer input.
- Press **Enter** to start and **Esc** to stop.
- In an odd key mode, **Space** is a lane key.

## Project notes

[`LAZER_NOTES.md`](LAZER_NOTES.md) records the osu!lazer behaviour and rendering measurements used by the trainer. The app is a practice tool and does not load osu! beatmaps or audio.
