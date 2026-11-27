# LAZER_NOTES

Verified from the local osu!lazer source at `E:\dev\osu` (paths below are relative to it).
Read the constant; nothing here is guessed. Anything not read is marked **UNVERIFIED**.

Coordinate spaces:

- Lazer's playfield is 1024x768 units on desktop (`ManiaPlayfieldAdjustmentContainer.cs:56-59`,
  `DrawSizePreservingFillContainer.TargetDrawSize = 1024x768`, strategy `Minimum`).
  One stable unit = 1.6 lazer units: `LegacySkin.STABLE_MAGIC_SCALE_FACTOR = 1.6f`
  (`osu.Game/Skinning/LegacySkin.cs:36`).
- This app uses a 480-unit-high stage drawn into `H` pixels, so `px = unit * H / 480`.
  Converting lazer -> ours is therefore **divide by 1.6** (`768 / 480`).

## 1. Scroll speed -> note travel time

Facts:

1. `MAX_TIME_RANGE = 11485` and `MIN_TIME_RANGE = 290`
   (`osu.Game.Rulesets.Mania/UI/DrawableManiaRuleset.cs:38,43`).
2. `ComputeScrollTime(speed) => MAX_TIME_RANGE / speed`
   (`DrawableManiaRuleset.cs:183`). At speed 40 the base time range is 287.125 ms.
3. The time range **is** scaled by hit position:
   `scale = lengthToHitPosition / length_to_default_hit_position`
   (`DrawableManiaRuleset.cs:169-173`), then
   `TimeRange.Value = TargetTimeRange * ... * scale` (`:175`).
4. `length_to_default_hit_position = 768 - LegacyManiaSkinConfiguration.DEFAULT_HIT_POSITION`
   (`:169`), and `DEFAULT_HIT_POSITION = (480 - 402) * 1.6 = 124.8`
   (`osu.Game/Skinning/LegacyManiaSkinConfiguration.cs:19`). So the constant is
   `768 - 124.8 = 643.2`.
5. `hitPosition` is the skin's HitPosition, else `Stage.HIT_TARGET_POSITION`
   (`DrawableManiaRuleset.cs:160-162`).
6. The scrolling container's length is its draw height
   (`osu.Game/Rulesets/UI/Scrolling/ScrollingHitObjectContainer.cs:132`), and the hit object
   area is padded by `hitPosition` from the bottom
   (`osu.Game.Rulesets.Mania/UI/Components/HitPositionPaddedContainer.cs:39-41`).
   Therefore the distance a note covers in `TimeRange` is exactly `768 - hitPosition`.

Formula:

```
TimeRange      = (11485 / speed) * (768 - hitPosition) / 643.2   ms
scrollDistance = 768 - hitPosition                                units
noteSpeed      = scrollDistance / TimeRange = 643.2 / 11485 * speed   units/ms
```

`noteSpeed` is independent of hit position; changing hit position changes both the distance and
the time range by the same factor. With the legacy default hit position (`hitPosition = 124.8`,
i.e. stable 402) the time range is exactly `11485 / speed` and a note travels 643.2 lazer units
(402 units in our 480 space) in that time.

Our conversion: `643.2 / 1.6 = 402` units in 480 space, so

```
pps (480-space units/s) = 402 * speed / 11.485
pps (canvas px/s)      = H * 402/480 * speed / 11.485 = H * speed / 13.713...
```

| Quantity | lazer (768 space) | ours (480 space) |
|---|---|---|
| Base time range | `T = 11485 / speed` ms | same number |
| Distance covered | `D = 768 - HP` | `d = D / 1.6 = hitpos` (stable value) |
| Scaled time range | `T * D / 643.2` ms | `T * hitpos / 402` ms |
| Note speed | `643.2 / 11485 * speed` units/ms | `402 / 11485 * speed` units/ms |
| Time from top of stage to line | `(11485/speed) * D/643.2` | `(11485/speed) * hitpos/402` |

Prototype (`index.html:280-281`) used `pps = H * speed / 11.485`, i.e. it made a note cross the
whole 480-unit stage in `11485/speed` ms instead of 402 units. That is `480/402 = 1.194x` too
fast; at speed 40, 2.240 px/ms instead of 1.876 px/ms in a 768-px-tall canvas.

## 2. Hit position -> judgement line

Facts:

1. `Stage.HIT_TARGET_POSITION = 110` (`osu.Game.Rulesets.Mania/UI/Stage.cs:38`). This is the
   non-legacy default: distance from the **bottom** of the 768-high stage.
2. Legacy default: stable `HitPosition = 402`, stored as
   `(480 - 402) * 1.6 = 124.8` from the bottom (`LegacyManiaSkinConfiguration.cs:19`,
   decoder at `osu.Game/Skinning/LegacyManiaSkinDecoder.cs:94` clamps 240..480 before the
   conversion). Stable measures HitPosition from the top of its 480-high playfield.
3. `HitPositionPaddedContainer` sets `Padding.Bottom = hitPosition` when scrolling down
   (`HitPositionPaddedContainer.cs:39-41`), so the hit line is at
   `y = 768 - hitPosition` from the top.
4. Notes are anchored `Anchor = Origin = BottomCentre` for the down direction
   (`osu.Game.Rulesets.Mania/Objects/Drawables/DrawableManiaHitObject.cs:70`), and the
   scrolling Y is the object's position, so the **bottom edge** of the note sits on the line.
   The hit target pieces use `Anchor.BottomLeft` too
   (`osu.Game.Rulesets.Mania/UI/Components/DefaultHitTarget.cs:83-84`).

Converted to our 480-space, top-down line:

```
line_y = 480 - hitPosition / 1.6
       = 480 - (480 - stableHitPosition) = stableHitPosition
```

| Default | lazer, from bottom (768) | ours, from top (480) |
|---|---|---|
| Legacy default | 124.8 | 402 |
| Non-legacy default (`HIT_TARGET_POSITION`) | 110 | 411.25 |

So the stable `.osu`/skin value 402 and the non-legacy default are both "distance from top" in
our space; our `hitpos` setting is already in that space and the code puts the note's bottom
edge on `H * hitpos / 480` (`index.html:279, 285-289`). Orientation and edge are correct.

## 3. Column width and stage width

1. `Column.COLUMN_WIDTH = 80` and `SPECIAL_COLUMN_WIDTH = 70` in 768 space
   (`osu.Game.Rulesets.Mania/UI/Column.cs:32-33`).
2. Stage height is 768 on desktop, so default column width / stage height = `80/768 = 1/9.6`;
   in our 480 space that is **50 units**.
3. Legacy default column size is `30 * 1.6 = 48` in 768 space
   (`LegacyManiaSkinConfiguration.cs:17`), i.e. **30 units** in ours.
4. Each column gets 1 unit of left and right margin by default
   (`osu.Game.Rulesets.Mania/UI/ColumnFlow.cs:127-135`, `Stage.COLUMN_SPACING = 1` at
   `Stage.cs:36`); the visible column width itself is still the values above.
5. Our app is user-sized: `lw = cw * H / 480` clamped to `(W - 8) / keymode`, stage width
   `km * lw` (`index.html:279`). `cw` default 34 corresponds to lazer default 50 and legacy
   default 30. This is a deliberate setting, not a fixed lazer constant.

## 4. Judgement, accuracy and combo

1. Current mania windows (`osu.Game.Rulesets.Mania/Scoring/ManiaHitWindows.cs:12-17`):
   perfect `22.4 / 19.4 / 13.9`, great `64 / 49 / 34`, good `97 / 82 / 67`,
   ok `127 / 112 / 97`, meh `151 / 136 / 121`, miss `188 / 173 / 158` at OD 0/5/10.
   They are interpolated by `IBeatmapDifficultyInfo.DifficultyRange` and then
   `Math.Floor(value * multiplier) + 0.5` (`ManiaHitWindows.cs:154-159`).
   At OD 8: **16.5, 40.5, 73.5, 103.5, 127.5, 164.5 ms**.
2. The prototype had `16, 64-3*od, ...` (`index.html:100`): 16, 40, 73, 103, 127, 164 at OD 8.
   Off by 0.5 ms everywhere and the perfect base was the old 16 instead of the current
   `22.4/19.4/13.9` range.
3. Auto-miss uses the **meh (50) window**: `CanBeHit(offset) => offset <= WindowFor(Meh)`
   (`osu.Game/Rulesets/Scoring/HitWindows.cs:109`) and a non-user-triggered check applies the
   minimum result when `!CanBeHit` (`osu.Game.Rulesets.Mania/Objects/Drawables/DrawableNote.cs:105-108`).
   The prototype's `+W[4]` auto-miss is correct.
4. A press resolves against the miss window last: `ResultFor` walks Perfect -> Miss
   (`HitWindows.cs:82-93`), so a press inside the miss window but outside meh is a Miss.
   This includes early presses; the prototype's early-Miss branch is correct.
5. LN tail uses `RELEASE_WINDOW_LENIENCE = 1.5` (`osu.Game.Rulesets.Mania/Objects/TailNote.cs:19`)
   and divides the offset by it before checking (`DrawableHoldNoteTail.cs:58-60`), so all tail
   windows are 1.5x. Head + tail = two misses when the head is missed
   (`HoldNote.cs:89-118`, `DrawableHoldNote.cs:225-230`). Prototype matches.
6. Accuracy weights are the base score ratios: Perfect/Great 300, Good 200, Ok 100, Meh 50,
   Miss 0 (`osu.Game/Rulesets/Scoring/ScoreProcessor.cs:346-373`; mania only raises the score
   for Perfect, `ManiaScoreProcessor.cs:40-49`). Our weights `[1,1,2/3,1/3,1/6,0]` are correct.
7. Combo: any non-Miss increments, Miss resets (`index.html:175`) - matches `AffectsCombo`.

## 5. Rendering facts checked against the prototype

| Thing | Lazer source | Ours today | Verdict |
|---|---|---|---|
| Note bottom edge on line | `DrawableManiaHitObject.cs:70`, `ScrollingHitObjectContainer.cs:100-104` | `shape(x, y, ...)` draws `rect(x-w/2, yb-h, ...)` (`index.html:288`) | matches |
| Hit target | 12-unit black bar alpha 0.6 + 2-unit line (`DefaultHitTarget.cs:21,43-56`) | outlined receptor alpha 0.5 + faint hit line (`index.html:326-327`) | custom skin, kept |
| Key light | black gradient, height 110 (`DefaultKeyArea.cs:49,52,109`) | lane-colour gradient, height `3.2*lw` (`index.html:323-324`) | custom, per spec |
| Column width | 80 units (50 in ours) | `cw` default 34 | user setting |
| Note height (default skin) | `NOTE_HEIGHT = 12` (`Skinning/Default/DefaultNotePiece.cs:22`) -> 7.5 units | `max(12, 0.3*lw)` px (`index.html:288`) | custom skin |
| Beat lines | inside the hit-object area, so only above the line (`Stage.cs:97-113`), every beat with 4th stronger | drawn across the full stage, including below the line (`index.html:317-321`) | **mismatch**: clip to `y <= hy` |
| Column colours | Argon: 6K pink/orange/green/cyan/orange/pink (`Skinning/Argon/ManiaArgonSkinTransformer.cs:248-264`) | 6K W B W W B W (`index.html:282`) | **intentional** legacy palette from the project spec |
| Combo position | Argon: top centre, Y = 200/768 = 26% (`ManiaArgonSkinTransformer.cs:52-58`) | 35% of H (`index.html:340`) | custom, per spec |

UNVERIFIED: exact Argon colour hex values (the constants are defined outside the range read) and
legacy note-image heights, which come from skin assets that are not in this repository.
