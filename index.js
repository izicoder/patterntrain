/**
 * 6K / Multi-key Finger Trainer
 * osu!mania-style rhythm training tool
 *
 * Cleaned & documented for maintainability.
 * Original logic preserved 1:1.
 */

// =============================================================================
// 1. HELPERS & DEFAULTS
// =============================================================================

const $ = (id) => document.getElementById(id);
const random = Math.random;

const DEFAULTS = {
    keymode: 6,
    bpm: 180,
    snap: 4,
    diff: 5,
    type: "mixed",
    len: 0,          // 0 = endless
    speed: 24,
    cw: 34,          // column / lane width
    skin: "bar",
    hitpos: 440,
    od: 8,           // overall difficulty
    offset: 0,       // input offset in ms
    keys: null,
};

// Default key bindings per keymode
const DEFAULT_KEY_BINDINGS = {
    4: "dfjk",
    5: "df jk",
    6: "sdfjkl",
    7: "sdf jkl",
    8: "asdfjkl;",
    9: "asdf jkl;",
    10: "asdfvnjkl;",
};

// Tap pattern types. LN patterns were removed for now; they need a separate
// hold-note rewrite later.
const RICE_TYPES = [
    ["mixed", "Mixed (switches)"],
    ["random", "Random"],
    ["stream", "Streams"],
    ["jumpstream", "Jumpstream"],
    ["handstream", "Handstream"],
    ["chordstream", "Chordstream"],
    ["jacks", "Jacks"],
    ["chordjack", "Chordjacks"],
    ["trill", "Trills"],
    ["roll", "Rolls / stairs"],
    ["bracket", "Brackets"],
    ["anchor", "Anchor"],
];

// Minimum keymode required for certain patterns
const MIN_KEYMODE = {
    handstream: 6,
};

// Sub-pattern pick weights for mixed mode. Chordjacks are gated by difficulty
// at pick time, not by keymode.
const MIX_WEIGHTS = [
    ["stream", 18],
    ["jumpstream", 18],
    ["handstream", 12],
    ["chordstream", 10],
    ["trill", 10],
    ["roll", 10],
    ["jacks", 8],
    ["chordjack", 6],
    ["bracket", 5],
    ["anchor", 5],
    ["random", 3],
];

// Available pattern types for a given keymode
const typesFor = (keymode) =>
    RICE_TYPES.filter((t) => !(MIN_KEYMODE[t[0]] > keymode));

// Judgement names, colors, and scoring weights
const JUDGE_NAMES = ["MAX", "300", "200", "100", "50", "Miss"];
const JUDGE_COLORS = ["#9ff0ff", "#ffe066", "#8fe05a", "#5aa8ff", "#c0a4ff", "#ff6070"];
const JUDGE_WEIGHTS = [1, 1, 2 / 3, 1 / 3, 1 / 6, 0];

/**
 * Hit window ranges (from osu!lazer ManiaHitWindows).
 * Format: [od0, od5, od10] for each judgement tier.
 * Windows are calculated with: floor(interpolated) + 0.5
 */
const WINDOW_RANGES = [
    [22.4, 19.4, 13.9],  // MAX
    [64, 49, 34],        // 300
    [97, 82, 67],        // 200
    [127, 112, 97],      // 100
    [151, 136, 121],     // 50
    [188, 173, 158],     // Miss
];

// Settings fields definition for the UI
// [group, key, label, type, min/options, max]
const SETTINGS_FIELDS = [
    ["Pattern", "keymode", "Key mode", "num", 4, 10],
    ["Pattern", "bpm", "Tempo (BPM)", "num", 40, 400],
    ["Pattern", "snap", "Note spacing", "num", 1, 64],
    ["Pattern", "diff", "Difficulty", "rng", 1, 10],
    ["Pattern", "type", "Pattern", "sel", []],
    ["Pattern", "len", "Session length", "num", 0, 3600],
    ["Stage", "speed", "Scroll speed", "rng", 5, 40],
    ["Stage", "cw", "Lane width", "rng", 15, 80],
    ["Stage", "hitpos", "Judgement line", "rng", 240, 480],
    [
        "Stage",
        "skin",
        "Skin",
        "sel",
        [
            ["bar", "Bars"],
            ["circle", "Circles"],
            ["arrow", "Arrows"],
        ],
    ],
    ["Stage", "od", "Overall difficulty", "rng", 0, 10],
    ["Input timing", "offset", "Input offset (ms)", "num", -400, 400],
];

const HELP_TEXT = {
    keymode: "How many lanes to play. Changing it resets the lane key bindings.",
    bpm: "Tempo in beats per minute.",
    snap: "How many notes fit in one beat. A soft click plays on every division, even if there is no note.",
    diff: "Controls chord frequency and size, jack length, and density. Higher values are harder.",
    type: "The kind of pattern the trainer generates.",
    len: "How long the run lasts. Set 0 for an endless run.",
    speed: "How fast notes travel down the playfield. This does not change BPM.",
    cw: "The visual width of each lane.",
    hitpos: "Vertical position of the receptors. Higher number puts them lower on screen.",
    skin: "Choose bars, circles, or arrows for the notes and receptors.",
    od: "Tightens the judgement windows as it goes up.",
    offset: "Your input timing adjustment. Use a positive value if you usually tap late.",
};

// =============================================================================
// 2. SETTINGS STATE
// =============================================================================

let settings = { ...DEFAULTS };

try {
    Object.assign(settings, JSON.parse(localStorage.getItem("m6k") || "{}"));
} catch (e) { }

// Clamp / validate loaded settings
settings.keymode = Math.max(4, Math.min(10, parseInt(settings.keymode) || 6));
if (!(settings.speed >= 5 && settings.speed <= 40)) settings.speed = DEFAULTS.speed;
if (!(settings.hitpos >= 240 && settings.hitpos <= 480)) settings.hitpos = DEFAULTS.hitpos;
if (!(settings.cw >= 15 && settings.cw <= 80)) settings.cw = DEFAULTS.cw;
if (!(settings.od >= 0 && settings.od <= 10)) settings.od = DEFAULTS.od;
if (!Array.isArray(settings.keys) || settings.keys.length !== settings.keymode) {
    settings.keys = DEFAULT_KEY_BINDINGS[settings.keymode].split("");
}

function saveSettings() {
    try {
        localStorage.setItem("m6k", JSON.stringify(settings));
    } catch (e) { }
}

// Hit windows (calculated from OD)
let hitWindows = [0, 0, 0, 0, 0, 0];

function calculateHitWindows() {
    const od = settings.od;
    hitWindows = WINDOW_RANGES.map((range) => {
        const value =
            od <= 5
                ? range[0] + (od / 5) * (range[1] - range[0])
                : range[1] + ((od - 5) / 5) * (range[2] - range[1]);
        return Math.floor(value) + 0.5;
    });
}
calculateHitWindows();

// =============================================================================
// 3. GLOBAL STATE
// =============================================================================

let session = null;          // active play session
let patternState = null;     // pattern generator state
let calibration = null;      // calibration mode state
let audioContext = null;
let rebindIndex = -1;        // which key is being rebound (-1 = none)
let lastUIUpdate = 0;
let clockOffset = 0;
let lastClockSample = 0;
let lastClockValue = -1e9;
let uiDirty = true;
let shownPatternType = "";
let pixelsPerSecond = 0;

const layout = {
    laneWidth: 0,
    keymode: 6,
    totalWidth: 0,
    fieldX: 0,
    hitY: 0,
};

const fonts = {
    judge: "",
    ms: "",
};

// =============================================================================
// 4. SETTINGS UI
// =============================================================================

const fieldsetGroups = {};

// UI value converters (snap is stored as divisions-per-beat, shown as something else)
const toUI = (key, value) => (key === "snap" ? value * 4 : value);
const fromUI = (key, value) => (key === "snap" ? value / 4 : value);

function showSettingValue(key) {
    const speedDisplay = $("v_" + key);
    if (speedDisplay) {
        speedDisplay.textContent = Math.round(11485 / settings.speed) + " ms";
    }

    const numberInput = $("n_" + key);
    if (numberInput && document.activeElement !== numberInput) {
        numberInput.value = toUI(key, settings[key]);
    }

    const rangeInput = $("i_" + key);
    if (rangeInput && rangeInput.type === "range") {
        rangeInput.value = settings[key];
    }
}

SETTINGS_FIELDS.forEach(([group, key, label, type, minOrOptions, max]) => {
    let fieldset = fieldsetGroups[group];
    if (!fieldset) {
        fieldset = fieldsetGroups[group] = document.createElement("fieldset");
        fieldset.innerHTML = `<legend>${group}</legend>`;
        $("ctl").appendChild(fieldset);
    }

    const row = document.createElement("div");
    row.className = "r";
    row.title = HELP_TEXT[key];

    const options = key === "type" ? typesFor(settings.keymode) : minOrOptions;

    const numberInputHTML = (cls) =>
        `<input id="n_${key}" type="number" class="${cls}" min="${minOrOptions}" max="${max}" step="1">`;

    row.innerHTML = `
    <label title="${HELP_TEXT[key]}">${label}</label>
    <div class="c" title="${HELP_TEXT[key]}">
      ${type === "sel"
            ? `<select id="i_${key}">${options
                .map((o) => `<option value="${o[0]}">${o[1]}</option>`)
                .join("")}</select>`
            : type === "num"
                ? numberInputHTML("nf")
                : `<input id="i_${key}" type="range" min="${minOrOptions}" max="${max}" step="1">
               ${numberInputHTML("nb")}
               ${key === "speed" ? '<span id="v_speed"></span>' : ""}`
        }
    </div>
  `;

    fieldset.appendChild(row);

    const selectOrRange = $("i_" + key);
    const numberBox = $("n_" + key);

    const applyValue = (value) => {
        settings[key] = fromUI(key, value);
        showSettingValue(key);
        saveSettings();

        if (key === "od") calculateHitWindows();
        if (["cw", "hitpos", "speed", "keymode"].includes(key)) updateLayout();

        if (key === "keymode") {
            applyKeymode(true);
        } else {
            info();
        }
    };

    if (type === "sel") {
        selectOrRange.value = settings[key];
        selectOrRange.oninput = () => {
            settings[key] = selectOrRange.value;
            saveSettings();
            info();
        };
        selectOrRange.onchange = () => selectOrRange.blur();
    }

    if (type === "rng") {
        selectOrRange.value = settings[key];
        selectOrRange.oninput = () => applyValue(+selectOrRange.value);
        selectOrRange.onchange = () => selectOrRange.blur();
    }

    if (numberBox) {
        numberBox.value = toUI(key, settings[key]);
        numberBox.oninput = () => {
            const n = parseFloat(numberBox.value);
            if (!isNaN(n) && n >= minOrOptions && n <= max) {
                applyValue(n);
            }
        };
        numberBox.onchange = () => {
            const n = parseFloat(numberBox.value);
            applyValue(isNaN(n) ? toUI(key, DEFAULTS[key]) : Math.max(minOrOptions, Math.min(max, n)));
            numberBox.value = toUI(key, settings[key]);
        };
        numberBox.onkeydown = (e) => {
            if (e.key === "Enter") numberBox.blur();
        };
    }

    showSettingValue(key);
});

// Judgement counter UI
$("jl").innerHTML = JUDGE_NAMES.map(
    (name, i) =>
        `<div class="row"><span style="color:${JUDGE_COLORS[i]}">${name}</span><b id="j${i}">0</b></div>`
).join("");

function info() {
    // Placeholder for future info updates
}

// =============================================================================
// 5. KEY BINDING UI
// =============================================================================

function drawKeys() {
    const container = $("keys");
    container.innerHTML = "";
    container.style.gridTemplateColumns = `repeat(${settings.keymode}, 1fr)`;

    settings.keys.forEach((key, i) => {
        const btn = document.createElement("button");
        btn.textContent = i === rebindIndex ? "..." : key === " " ? "\u2423" : key;
        if (i === rebindIndex) btn.className = "on";

        btn.onclick = () => {
            rebindIndex = i;
            drawKeys();
        };
        container.appendChild(btn);
    });
}

function applyKeymode(resetBindings) {
    if (resetBindings || settings.keys.length !== settings.keymode) {
        settings.keys = DEFAULT_KEY_BINDINGS[settings.keymode].split("");
    }

    const typeSelect = $("i_type");
    const available = typesFor(settings.keymode);
    typeSelect.innerHTML = available
        .map((x) => `<option value="${x[0]}">${x[1]}</option>`)
        .join("");

    if (!available.some((x) => x[0] === settings.type)) {
        settings.type = "mixed";
    }
    typeSelect.value = settings.type;

    document.title = `${settings.keymode}K Finger Trainer`;
    drawKeys();
    info();
    saveSettings();
    updateLayout();
    uiDirty = true;

    // Return to idle if nothing is running
    if (!calibration && (!session || session.over) && !(session && session.tot)) {
        showIdleScreen();
    }
}

// =============================================================================
// 6. AUDIO + SMOOTHED CLOCK
// =============================================================================

/**
 * Song time is an estimate of the audio being heard.
 * Anchored to performance.now() and corrected from getOutputTimestamp()
 * in ~1 ms steps (never jumps, never goes backwards).
 * Rendering and judging read clock().
 * Input handlers convert their event.timeStamp.
 */

function getAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        seedClock();
    }
    if (audioContext.state === "suspended") {
        audioContext.resume();
    }
    return audioContext;
}

function seedClock() {
    if (!audioContext) return;

    clockOffset = audioContext.currentTime - performance.now() / 1000;
    lastClockSample = performance.now();
    lastClockValue = -1e9;

    try {
        const ts = audioContext.getOutputTimestamp && audioContext.getOutputTimestamp();
        if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
            clockOffset = ts.contextTime - ts.performanceTime / 1000;
            lastClockSample = performance.now();
        }
    } catch (e) { }
}

function alignClock() {
    if (!audioContext) return;

    try {
        const ts = audioContext.getOutputTimestamp && audioContext.getOutputTimestamp();
        if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
            clockOffset = ts.contextTime - ts.performanceTime / 1000;
            lastClockValue = -1e9;
            lastClockSample = performance.now();
        }
    } catch (e) { }
}

function sampleClock(nowPerformance) {
    if (!audioContext || nowPerformance - lastClockSample < 250) return;

    lastClockSample = nowPerformance;

    try {
        const ts = audioContext.getOutputTimestamp && audioContext.getOutputTimestamp();
        if (!ts || !(ts.contextTime > 0) || !(ts.performanceTime > 0)) return;

        const delta = ts.contextTime - ts.performanceTime / 1000 - clockOffset;
        // Smooth correction, max ±1 ms per sample
        clockOffset += Math.max(-0.001, Math.min(0.001, delta * 0.1));
    } catch (e) { }
}

function clock() {
    const now = performance.now() / 1000 + clockOffset;
    if (now < lastClockValue) return lastClockValue;
    lastClockValue = now;
    return now;
}

function eventTime(e) {
    let t = e.timeStamp;
    if (!t) return clock();

    // Convert high-resolution timestamps if needed
    if (t > 1e12) {
        t -= Date.now() - performance.now();
    }
    return t / 1000 + clockOffset;
}

function playDivisionClick(time) {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const duration = 0.04;

    osc.type = "sine";

    // Subtle pitch drop gives the click a crisper, woodblock-like attack
    osc.frequency.setValueAtTime(750, time);
    osc.frequency.exponentialRampToValueAtTime(550, time + duration);

    // Increased peak volume from 0.05 to 0.25
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.25, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(gain).connect(audioContext.destination);
    osc.start(time);
    osc.stop(time + duration + 0.02);
}


// =============================================================================
// 7. PATTERN GENERATOR
// =============================================================================

// Tap-only, phrase-based generator. One phrase is one bar (4 * snap rows).
// A row is { lanes: [...] }; an empty lanes array is a rest. Every pattern type
// has its own phrase generator; non-stream types never inherit a moving stream
// skeleton.
const rowResult = { lanes: null, count: 0, isLongNote: false, type: "", holdSteps: 0 };

function createPatternState() {
    const keymode = Math.max(1, settings.keymode | 0);
    const snap = Math.max(1, Math.round(Number(settings.snap) || 4));
    const diff = Number(settings.diff) || 5;
    const km = keymode;
    const leftCount = km >> 1;
    const rightStart = km - leftCount;
    const barRows = Math.max(1, snap * 4);
    const poolSize = Math.max(barRows, km * snap);
    const phraseRows = new Array(poolSize);
    for (let i = 0; i < poolSize; i++) phraseRows[i] = { lanes: [] };
    return {
        keymode: km,
        snap: snap,
        diff: diff,
        d: Math.max(0, Math.min(1, (diff - 1) / 9)),
        baseType: settings.type,
        type: "",
        currentType: settings.type,
        prevType: "",
        barRows: barRows,
        phraseRows: phraseRows,
        poolSize: poolSize,
        phraseRowCount: 0,
        phraseIndex: 0,
        phraseGap: 1,
        row: 0,
        buf: new Array(km),
        count: 0,
        lastLane: -1,
        leftCount: leftCount,
        rightStart: rightStart,
        // stream walker
        streamMode: 0,
        streamPos: 0,
        streamDir: 1,
        streamLast: -1,
        splitHand: 0,
        splitPosL: 0,
        splitPosR: rightStart,
        splitDirL: 1,
        splitDirR: -1,
        // trill
        trillA: 0,
        trillB: 1,
        trillToggle: 0,
        // bracket
        bracketA1: 0,
        bracketA2: 1,
        bracketB1: 0,
        bracketB2: 1,
        // anchor
        anchorLane: 0,
        anchorPos: 0,
        anchorDir: 1,
        // roll
        rollCycle: new Array(km),
        // chordjack
        cjLanes: new Array(km),
        cjCount: 0,
    };
}

function laneHandOf(st, lane) {
    if (lane < st.leftCount) return 0;
    if (lane >= st.rightStart) return 1;
    return 2;
}

function resetPhrase(st, size) {
    if (size > st.poolSize) size = st.poolSize;
    st.phraseRowCount = size;
    for (let i = 0; i < size; i++) st.phraseRows[i].lanes.length = 0;
}

function rowHasLane(row, lane) {
    for (let i = 0; i < row.lanes.length; i++) if (row.lanes[i] === lane) return true;
    return false;
}

function rowAddLane(st, row, lane) {
    if (lane < 0 || lane >= st.keymode || rowHasLane(row, lane)) return false;
    row.lanes.push(lane);
    return true;
}

function pickRandomLane(st, avoidA, avoidB) {
    const km = st.keymode;
    let lane = (random() * km) | 0;
    let guard = 0;
    while (guard++ < km * 3 && (lane === avoidA || lane === avoidB)) lane = (random() * km) | 0;
    if (lane === avoidA || lane === avoidB) {
        for (let i = 0; i < km; i++) {
            if (i !== avoidA && i !== avoidB) return i;
        }
    }
    return lane;
}

function pickLaneInRange(st, start, end, avoidA, avoidB) {
    const n = end - start;
    if (n <= 0) return -1;
    let lane = start + ((random() * n) | 0);
    let guard = 0;
    while (guard++ < n * 3 && (lane === avoidA || lane === avoidB)) lane = start + ((random() * n) | 0);
    if (lane === avoidA || lane === avoidB) {
        for (let i = start; i < end; i++) if (i !== avoidA && i !== avoidB) return i;
        return -1;
    }
    return lane;
}

function pickLaneInHand(st, hand, avoidA, avoidB) {
    if (hand === 0) return pickLaneInRange(st, 0, st.leftCount, avoidA, avoidB);
    if (hand === 1) return pickLaneInRange(st, st.rightStart, st.keymode, avoidA, avoidB);
    return pickRandomLane(st, avoidA, avoidB);
}

function buildChord(st, row, base, size) {
    if (size > st.keymode) size = st.keymode;
    rowAddLane(st, row, base);
    if (size <= 1) return row.lanes.length;
    const km = st.keymode;
    let guard = 0;
    while (row.lanes.length < size && guard++ < km * 3) {
        let lane;
        if (size >= 3 && row.lanes.length === 1) {
            const baseHand = laneHandOf(st, base);
            const otherHand = baseHand === 0 ? 1 : baseHand === 1 ? 0 : (random() < 0.5 ? 0 : 1);
            lane = pickLaneInHand(st, otherHand, base, -1);
            if (lane < 0) lane = pickRandomLane(st, base, -1);
        } else {
            lane = pickRandomLane(st, base, row.lanes[row.lanes.length - 1]);
        }
        if (lane >= 0) rowAddLane(st, row, lane);
    }
    return row.lanes.length;
}

// Default density is 1/8, with 1/16 bursts that become common at high difficulty.
function chooseGap(st) {
    const base = Math.max(1, Math.floor(st.snap / 2));
    const burst = Math.max(1, Math.floor(st.snap / 4));
    if (burst < base && random() < 0.05 + 0.45 * st.d) return burst;
    return base;
}

function initStream(st) {
    const km = st.keymode;
    st.streamLast = st.lastLane;
    st.streamPos = st.lastLane >= 0 ? st.lastLane : ((random() * km) | 0);
    st.streamDir = random() < 0.5 ? 1 : -1;
    st.splitHand = random() < 0.5 ? 0 : 1;
    st.splitPosL = (random() * st.leftCount) | 0;
    st.splitPosR = st.rightStart + ((random() * (km - st.rightStart)) | 0);
    st.splitDirL = random() < 0.5 ? 1 : -1;
    st.splitDirR = random() < 0.5 ? 1 : -1;
    const r = random();
    if (r < 0.45) st.streamMode = 0;       // stairs
    else if (r < 0.72) st.streamMode = 3;  // random walk
    else st.streamMode = 2;                // split hands
}

function nextLaneInHand(st, hand) {
    if (hand === 0) {
        let p = st.splitPosL + st.splitDirL;
        if (p < 0 || p >= st.leftCount) {
            st.splitDirL = -st.splitDirL;
            p = st.splitPosL + st.splitDirL;
        }
        if (p < 0) p = 0;
        if (p >= st.leftCount) p = st.leftCount - 1;
        st.splitPosL = p;
        return p;
    }
    if (hand === 1) {
        let p = st.splitPosR + st.splitDirR;
        if (p < st.rightStart || p >= st.keymode) {
            st.splitDirR = -st.splitDirR;
            p = st.splitPosR + st.splitDirR;
        }
        if (p < st.rightStart) p = st.rightStart;
        if (p >= st.keymode) p = st.keymode - 1;
        st.splitPosR = p;
        return p;
    }
    return pickRandomLane(st, st.streamLast, -1);
}

function nextStreamNote(st) {
    const km = st.keymode;
    let lane = st.streamLast;
    let guard = 0;
    do {
        if (st.streamMode === 0) {
            let next = st.streamPos + st.streamDir;
            if (next < 0 || next >= km) {
                st.streamDir = -st.streamDir;
                next = st.streamPos + st.streamDir;
            }
            st.streamPos = next;
            lane = next;
        } else if (st.streamMode === 2) {
            st.splitHand ^= 1;
            lane = nextLaneInHand(st, st.splitHand);
        } else {
            lane = pickRandomLane(st, st.streamLast, -1);
        }
        guard++;
    } while (guard < km * 3 && lane === st.streamLast);
    if (lane === st.streamLast) lane = pickRandomLane(st, st.streamLast, -1);
    st.streamLast = lane;
    st.streamPos = lane;
    return lane;
}

function fillSingleStream(st, gap) {
    for (let i = 0; i < st.phraseRowCount; i += gap) {
        rowAddLane(st, st.phraseRows[i], nextStreamNote(st));
    }
}

function generateStream(st) {
    resetPhrase(st, st.barRows);
    initStream(st);
    fillSingleStream(st, st.phraseGap);
}

function generateJumpstream(st) {
    resetPhrase(st, st.barRows);
    initStream(st);
    const gap = st.phraseGap;
    const jumpEvery = Math.max(2 * gap, st.d < 0.5 ? st.snap * 2 : st.snap);
    for (let i = 0; i < st.phraseRowCount; i += gap) {
        const lane = nextStreamNote(st);
        const row = st.phraseRows[i];
        rowAddLane(st, row, lane);
        if (i % jumpEvery === 0) {
            const hand = laneHandOf(st, lane);
            const otherHand = hand === 0 ? 1 : hand === 1 ? 0 : (random() < 0.5 ? 0 : 1);
            const extra = pickLaneInHand(st, otherHand, lane, -1);
            if (extra >= 0) rowAddLane(st, row, extra);
        }
    }
}

function generateHandstream(st) {
    resetPhrase(st, st.barRows);
    initStream(st);
    const gap = st.phraseGap;
    const handEvery = Math.max(2 * gap, st.d < 0.5 ? st.snap * 2 : st.snap);
    let chordIndex = 0;
    for (let i = 0; i < st.phraseRowCount; i += gap) {
        const lane = nextStreamNote(st);
        const row = st.phraseRows[i];
        rowAddLane(st, row, lane);
        if (i % handEvery === 0) {
            const isHand = chordIndex === 0 || random() < 0.35 + 0.65 * st.d;
            buildChord(st, row, lane, isHand ? 3 : 2);
            chordIndex++;
        }
    }
}

function generateChordstream(st) {
    resetPhrase(st, st.barRows);
    initStream(st);
    const gap = st.phraseGap;
    const chordEvery = Math.max(2 * gap, st.d < 0.55 ? st.snap * 2 : st.snap);
    let chordIndex = 0;
    for (let i = 0; i < st.phraseRowCount; i += gap) {
        const lane = nextStreamNote(st);
        const row = st.phraseRows[i];
        rowAddLane(st, row, lane);
        if (i % chordEvery === 0) {
            let size;
            if (st.keymode === 4) {
                size = st.d < 0.45 ? 2 : (random() < 0.5 ? 3 : 4);
            } else {
                size = st.d < 0.5 ? 3 : (random() < 0.6 ? 3 : 4);
            }
            buildChord(st, row, lane, size);
            chordIndex++;
        }
    }
}

function pickTrillPair(st, oldA, oldB) {
    const km = st.keymode;
    let a;
    let b;
    const twoHand = km <= 4 ? random() < 0.5 : random() < 0.55;
    if (twoHand) {
        a = (random() * st.leftCount) | 0;
        b = st.rightStart + ((random() * (km - st.rightStart)) | 0);
    } else {
        const hand = random() < 0.5 ? 0 : 1;
        if (hand === 0) {
            a = (random() * Math.max(1, st.leftCount - 1)) | 0;
            b = a + 1;
        } else {
            const start = st.rightStart;
            const n = Math.max(1, km - start - 1);
            a = start + ((random() * n) | 0);
            b = a + 1;
        }
    }
    if (a === b) b = (b + 1) % km;
    if (oldA >= 0 && ((a === oldA && b === oldB) || (a === oldB && b === oldA))) {
        let nb = (b + 1) % km;
        if (nb === a) nb = (nb + 1) % km;
        b = nb;
    }
    if (a === b) b = (b + 1) % km;
    st.trillA = a;
    st.trillB = b;
}

function generateTrill(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    const slots = Math.floor(st.phraseRowCount / gap);
    if (slots < 3) return;
    pickTrillPair(st, -1, -1);
    let a = st.trillA;
    let b = st.trillB;
    let last = st.lastLane;
    let toggle = random() < 0.5 ? 0 : 1;
    let segLeft = 0;
    const segLen = Math.max(4, 4 + Math.round(st.d * 12));
    let k = 0;
    while (k < slots) {
        const remaining = slots - k;
        if (segLeft === 0) {
            if (k > 0 && st.d >= 0.35) {
                pickTrillPair(st, a, b);
                a = st.trillA;
                b = st.trillB;
            }
            segLeft = Math.min(remaining, segLen);
            if (remaining - segLeft > 0 && remaining - segLeft < 3) segLeft = remaining;
            if (last === (toggle ? b : a)) toggle ^= 1;
        }
        const lane = toggle ? b : a;
        toggle ^= 1;
        rowAddLane(st, st.phraseRows[k * gap], lane);
        last = lane;
        segLeft--;
        k++;
    }
    st.lastLane = last;
}

function fillRollCycle(st, prevLast) {
    const cols = st.keymode;
    const cycle = st.rollCycle;
    const mode = (random() * 4) | 0;
    if (mode === 0) {
        for (let i = 0; i < cols; i++) cycle[i] = i;
    } else if (mode === 1) {
        for (let i = 0; i < cols; i++) cycle[i] = cols - 1 - i;
    } else if (mode === 2) {
        let lo = 0;
        let hi = cols - 1;
        let k = 0;
        while (lo <= hi) {
            cycle[k++] = lo++;
            if (lo <= hi) cycle[k++] = hi--;
        }
    } else {
        // Rotated sweep: still visits every lane once, but starts elsewhere.
        const start = (random() * cols) | 0;
        const dir = random() < 0.5 ? 1 : -1;
        for (let i = 0; i < cols; i++) cycle[i] = (start + dir * i + cols * 4) % cols;
    }
    if (cycle[0] === prevLast) {
        const first = cycle[0];
        for (let i = 0; i < cols - 1; i++) cycle[i] = cycle[i + 1];
        cycle[cols - 1] = first;
    }
}

function generateRoll(st) {
    const cols = st.keymode;
    // Easy rolls move at 1/4 (one lane per beat at snap 4); harder ones use the
    // phrase density, with 1/16 bursts at the top end.
    let gap = st.d < 0.3 ? st.snap : st.phraseGap;
    if (cols * gap > st.barRows) gap = Math.max(1, Math.floor(st.barRows / cols));
    const rowCount = Math.max(st.barRows, cols * gap);
    resetPhrase(st, rowCount);
    const slots = Math.floor(st.phraseRowCount / gap);
    let noteIndex = 0;
    let prevLast = st.lastLane;
    while (noteIndex < slots) {
        fillRollCycle(st, prevLast);
        const count = Math.min(cols, slots - noteIndex);
        for (let j = 0; j < count; j++) {
            const lane = st.rollCycle[j];
            rowAddLane(st, st.phraseRows[(noteIndex + j) * gap], lane);
            prevLast = lane;
        }
        noteIndex += count;
    }
    st.lastLane = prevLast;
}

function pickBracketPair(st, hand) {
    let start;
    let end;
    if (hand === 0) {
        start = 0;
        end = st.leftCount;
    } else {
        start = st.rightStart;
        end = st.keymode;
    }
    if (end - start < 2) return false;
    const a = start + ((random() * (end - start - 1)) | 0);
    if (hand === 0) {
        st.bracketA1 = a;
        st.bracketA2 = a + 1;
    } else {
        st.bracketB1 = a;
        st.bracketB2 = a + 1;
    }
    return true;
}

function generateBracket(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    const slots = Math.floor(st.phraseRowCount / gap);
    if (slots < 2) return;
    if (!pickBracketPair(st, 0) || !pickBracketPair(st, 1)) return;
    const segLen = Math.max(4, 4 + Math.round(st.d * 8));
    let segLeft = 0;
    let hand = random() < 0.5 ? 0 : 1;
    for (let k = 0; k < slots; k++) {
        if (segLeft === 0) {
            if (k > 0 && st.d >= 0.35) {
                pickBracketPair(st, 0);
                pickBracketPair(st, 1);
            }
            segLeft = Math.min(slots - k, segLen);
        }
        segLeft--;
        const row = st.phraseRows[k * gap];
        if (hand === 0) {
            rowAddLane(st, row, st.bracketA1);
            rowAddLane(st, row, st.bracketA2);
        } else {
            rowAddLane(st, row, st.bracketB1);
            rowAddLane(st, row, st.bracketB2);
        }
        hand ^= 1;
    }
}

function anchorNextLane(st, anchor, lastLane) {
    const km = st.keymode;
    for (let guard = 0; guard < km * 3; guard++) {
        let p = st.anchorPos + st.anchorDir;
        if (p < 0 || p >= km) {
            st.anchorDir = -st.anchorDir;
            p = st.anchorPos + st.anchorDir;
        }
        if (p < 0) p = 0;
        if (p >= km) p = km - 1;
        st.anchorPos = p;
        if (p !== anchor && p !== lastLane) return p;
    }
    return pickRandomLane(st, anchor, lastLane);
}

function generateAnchor(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    const slots = Math.floor(st.phraseRowCount / gap);
    if (slots < 4) return;
    const anchor = (random() * st.keymode) | 0;
    st.anchorLane = anchor;
    st.anchorPos = anchor === 0 ? 1 : 0;
    st.anchorDir = random() < 0.5 ? 1 : -1;
    // Low difficulty leaves one anchor slot empty; high difficulty anchors on
    // every second note.
    const skipSlot = st.d < 0.3 && slots >= 8 ? 4 : -1;
    let lastLane = -1;
    for (let k = 0; k < slots; k++) {
        const row = st.phraseRows[k * gap];
        if ((k & 1) === 0 && k !== skipSlot) {
            rowAddLane(st, row, anchor);
            lastLane = anchor;
        } else {
            const lane = anchorNextLane(st, anchor, lastLane);
            rowAddLane(st, row, lane);
            lastLane = lane;
        }
    }
    st.lastLane = lastLane;
}

function generateRandom(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    for (let i = 0; i < st.phraseRowCount; i += gap) {
        if (random() < 0.18 + 0.4 * (1 - st.d)) continue;
        const row = st.phraseRows[i];
        let size = 1;
        if (random() < 0.15 + 0.5 * st.d) size = 2;
        if (st.d > 0.7 && random() < 0.2 * st.d) size = 3;
        const base = pickRandomLane(st, -1, -1);
        buildChord(st, row, base, Math.min(size, st.keymode));
    }
}

function generateJacks(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    const slots = Math.floor(st.phraseRowCount / gap);
    if (slots < 4) return;
    const burstLen = Math.max(3, Math.min(3 + Math.round(st.d * 4), slots - 1));
    const restSlots = Math.max(1, Math.round(3 - 2 * st.d));
    let slot = 0;
    let lane = pickRandomLane(st, st.lastLane, -1);
    let first = true;
    while (slot < slots) {
        if (!first) lane = pickRandomLane(st, lane, -1);
        first = false;
        const burst = Math.min(burstLen, slots - slot);
        for (let n = 0; n < burst; n++) {
            rowAddLane(st, st.phraseRows[slot * gap], lane);
            slot++;
        }
        slot += restSlots;
    }
}

function generateChordjack(st) {
    resetPhrase(st, st.barRows);
    const gap = st.phraseGap;
    const slots = Math.floor(st.phraseRowCount / gap);
    if (slots < 2) return;
    const baseSize = st.keymode >= 4 ? (st.d < 0.35 ? 2 : st.d < 0.75 ? 3 : 4) : 2;
    const restChance = st.d < 0.55 ? 0.18 * (1 - st.d) : 0;
    const prev = st.cjLanes;
    let prevCount = 0;
    let chordCount = 0;
    for (let k = 0; k < slots; k++) {
        if (k > 0 && chordCount >= 2 && random() < restChance) continue;
        const row = st.phraseRows[k * gap];
        let size = Math.min(baseSize, st.keymode);
        if (k > 0 && size > 2 && random() < 0.35) size--;
        const keep = prevCount > 0 ? Math.min(prevCount, Math.max(1, size - (random() < 0.3 ? 1 : 0))) : 0;
        for (let i = 0; i < keep; i++) rowAddLane(st, row, prev[i]);
        let guard = 0;
        while (row.lanes.length < size && guard++ < st.keymode * 3) {
            const lane = pickRandomLane(st, -1, row.lanes[row.lanes.length - 1]);
            rowAddLane(st, row, lane);
        }
        if (row.lanes.length < 2) {
            const extra = pickRandomLane(st, row.lanes[0], -1);
            if (extra >= 0) rowAddLane(st, row, extra);
        }
        prevCount = row.lanes.length;
        for (let i = 0; i < prevCount; i++) prev[i] = row.lanes[i];
        chordCount++;
    }
}

const PATTERN_GENERATORS = {
    stream: generateStream,
    jumpstream: generateJumpstream,
    handstream: generateHandstream,
    chordstream: generateChordstream,
    jacks: generateJacks,
    chordjack: generateChordjack,
    trill: generateTrill,
    roll: generateRoll,
    bracket: generateBracket,
    anchor: generateAnchor,
    random: generateRandom,
};

function pickWeightedType(table, keymode, d) {
    let total = 0;
    for (let i = 0; i < table.length; i++) {
        const type = table[i][0];
        if ((MIN_KEYMODE[type] || 0) > keymode) continue;
        if (type === "chordjack" && d < 0.5) continue;
        total += table[i][1];
    }
    if (total <= 0) return "stream";
    let r = random() * total;
    let last = "stream";
    for (let i = 0; i < table.length; i++) {
        const type = table[i][0];
        if ((MIN_KEYMODE[type] || 0) > keymode) continue;
        if (type === "chordjack" && d < 0.5) continue;
        last = type;
        r -= table[i][1];
        if (r <= 0) return type;
    }
    return last;
}

function beginPhrase(st) {
    let type;
    if (st.baseType === "mixed") type = pickWeightedType(MIX_WEIGHTS, st.keymode, st.d);
    else type = st.baseType;
    if (type === "handstream" && st.keymode < 6) type = "jumpstream";
    if (type === "chordjack" && st.d < 0.5 && st.baseType === "mixed") type = "jacks";
    if (!PATTERN_GENERATORS[type]) type = "stream";
    st.prevType = st.type;
    st.type = type;
    st.currentType = type;
    st.phraseRow = 0;
    st.phraseIndex = 0;
    st.phraseGap = chooseGap(st);
    PATTERN_GENERATORS[type](st);
    st.phraseRow = 0;
    st.phraseIndex = 0;
}

function generateRow() {
    const st = patternState;
    if (!st) return rowResult;
    if (st.phraseIndex >= st.phraseRowCount) beginPhrase(st);

    const row = st.phraseRows[st.phraseIndex++];
    const count = row.lanes.length;
    st.count = count;
    for (let i = 0; i < count; i++) st.buf[i] = row.lanes[i];
    if (count > 0) st.lastLane = row.lanes[count - 1];

    st.currentType = st.type;
    rowResult.lanes = st.buf;
    rowResult.count = count;
    rowResult.isLongNote = false;
    rowResult.type = st.type;
    rowResult.holdSteps = 0;

    st.phraseRow++;
    st.row++;
    return rowResult;
}


// ---------------------------------------------------------------------------
// Pattern validators. These define the shape of each pattern and are used by
// the test harness; they are not part of the frame loop.
// ---------------------------------------------------------------------------

function noteRows(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
        if (rows[i].lanes.length > 0) out.push({ index: i, lanes: rows[i].lanes });
    }
    return out;
}

function hasRunOfSameLane(rows, min) {
    const notes = noteRows(rows);
    let lane = -1;
    let run = 0;
    for (let i = 0; i < notes.length; i++) {
        const r = notes[i];
        if (r.lanes.length === 1 && r.lanes[0] === lane) {
            run++;
        } else {
            lane = r.lanes.length === 1 ? r.lanes[0] : -1;
            run = lane >= 0 ? 1 : 0;
        }
        if (run >= min) return true;
    }
    return false;
}

// A moving run of four or more different single lanes is the stream skeleton
// that non-stream patterns must never inherit.
function hasContinuousStreamBackground(rows) {
    const notes = noteRows(rows);
    let run = 0;
    let last = -1;
    for (let i = 0; i < notes.length; i++) {
        const r = notes[i];
        if (r.lanes.length === 1) {
            if (r.lanes[0] !== last) {
                run++;
                last = r.lanes[0];
            } else {
                run = 1;
            }
        } else {
            run = 0;
            last = -1;
        }
        if (run >= 4) return true;
    }
    return false;
}

function validateStream(rows) {
    const notes = noteRows(rows);
    if (notes.length < 3) return false;
    for (let i = 0; i < notes.length; i++) {
        if (notes[i].lanes.length !== 1) return false;
        if (i > 0 && notes[i].lanes[0] === notes[i - 1].lanes[0]) return false;
    }
    const gap = notes[1].index - notes[0].index;
    for (let i = 2; i < notes.length; i++) {
        if (notes[i].index - notes[i - 1].index !== gap) return false;
    }
    return true;
}

function validateJumpstream(rows, ctx) {
    const notes = noteRows(rows);
    if (notes.length < 4) return false;
    let chords = 0;
    const strong = Math.max(1, Math.floor(ctx.snap / 2));
    for (let i = 0; i < rows.length; i++) {
        const n = rows[i].lanes.length;
        if (n > 2) return false;
        if (n === 2) {
            chords++;
            if (i % strong !== 0) return false;
            if (i + 1 < rows.length && rows[i + 1].lanes.length === 2) return false;
        }
    }
    return chords >= 1 && notes.length > chords;
}

function validateHandstream(rows, ctx) {
    const notes = noteRows(rows);
    if (notes.length < 4) return false;
    let hands = 0;
    const strong = Math.max(1, Math.floor(ctx.snap / 2));
    for (let i = 0; i < rows.length; i++) {
        const n = rows[i].lanes.length;
        if (n > 3) return false;
        if (n >= 2) {
            if (i % strong !== 0) return false;
            if (i + 1 < rows.length && rows[i + 1].lanes.length >= 2) return false;
            if (n === 3) hands++;
        }
    }
    return hands >= 1 && notes.length > hands;
}

function validateChordstream(rows, ctx) {
    const notes = noteRows(rows);
    if (notes.length < 4) return false;
    let chords = 0;
    const strong = Math.max(1, Math.floor(ctx.snap / 2));
    for (let i = 0; i < rows.length; i++) {
        const n = rows[i].lanes.length;
        if (n > 4) return false;
        if (n >= 2) {
            if (i % strong !== 0) return false;
            if (i + 1 < rows.length && rows[i + 1].lanes.length >= 2) return false;
            if (ctx.keymode > 4 && n < 3) return false;
            chords++;
        }
    }
    return chords >= 1 && notes.length > chords;
}

function validateJacks(rows) {
    const notes = noteRows(rows);
    if (notes.length < 3) return false;
    for (let i = 0; i < notes.length; i++) {
        if (notes[i].lanes.length !== 1) return false;
    }
    let hasRest = false;
    for (let i = 0; i < rows.length; i++) if (rows[i].lanes.length === 0) hasRest = true;
    return hasRest && hasRunOfSameLane(rows, 3) && !hasContinuousStreamBackground(rows);
}

function validateChordjack(rows) {
    const notes = noteRows(rows);
    if (notes.length < 2) return false;
    for (let i = 0; i < notes.length; i++) {
        if (notes[i].lanes.length < 2 || notes[i].lanes.length > 4) return false;
    }
    let shared = false;
    for (let i = 1; i < notes.length; i++) {
        const a = notes[i - 1].lanes;
        const b = notes[i].lanes;
        for (let j = 0; j < a.length; j++) {
            if (b.indexOf(a[j]) >= 0) {
                shared = true;
                break;
            }
        }
        if (shared) break;
    }
    return shared && !hasContinuousStreamBackground(rows);
}

function validateTrill(rows) {
    const notes = noteRows(rows);
    const n = notes.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) if (notes[i].lanes.length !== 1) return false;
    // Partition into segments of >= 3 notes alternating between two lanes.
    const ok = new Array(n + 1).fill(false);
    ok[0] = true;
    for (let i = 0; i < n; i++) {
        if (!ok[i] || i + 1 >= n) continue;
        const a = notes[i].lanes[0];
        const b = notes[i + 1].lanes[0];
        if (a === b) continue;
        for (let len = 3; i + len <= n; len++) {
            const want = ((len - 1) & 1) === 0 ? a : b;
            if (notes[i + len - 1].lanes[0] !== want) break;
            ok[i + len] = true;
        }
    }
    return ok[n];
}

function validateRoll(rows, ctx) {
    const notes = noteRows(rows);
    const cols = ctx.keymode;
    if (notes.length < cols) return false;
    for (let i = 0; i < notes.length; i++) if (notes[i].lanes.length !== 1) return false;
    const cycles = Math.floor(notes.length / cols);
    for (let c = 0; c < cycles; c++) {
        const seen = new Set();
        for (let j = 0; j < cols; j++) {
            const lane = notes[c * cols + j].lanes[0];
            if (seen.has(lane)) return false;
            seen.add(lane);
        }
    }
    return true;
}

function validateBracket(rows, ctx) {
    const notes = noteRows(rows);
    if (notes.length < 2) return false;
    for (let i = 0; i < notes.length; i++) {
        const lanes = notes[i].lanes;
        if (lanes.length !== 2) return false;
        const h0 = lanes[0] < ctx.leftCount ? 0 : lanes[0] >= ctx.rightStart ? 1 : 2;
        const h1 = lanes[1] < ctx.leftCount ? 0 : lanes[1] >= ctx.rightStart ? 1 : 2;
        if (h0 !== h1 || h0 === 2) return false;
    }
    for (let i = 1; i < notes.length; i++) {
        const a = notes[i - 1].lanes;
        const b = notes[i].lanes;
        if (a[0] === b[0] && a[1] === b[1]) return false;
    }
    return true;
}

function validateAnchor(rows, ctx) {
    const notes = noteRows(rows);
    if (notes.length < 4) return false;
    const counts = new Array(ctx.keymode).fill(0);
    for (let i = 0; i < notes.length; i++) {
        if (notes[i].lanes.length !== 1) return false;
        counts[notes[i].lanes[0]]++;
    }
    let maxLane = 0;
    let maxCount = 0;
    let secondCount = 0;
    for (let i = 0; i < counts.length; i++) {
        if (counts[i] > maxCount) {
            secondCount = maxCount;
            maxCount = counts[i];
            maxLane = i;
        } else if (counts[i] > secondCount) {
            secondCount = counts[i];
        }
    }
    if (maxCount / notes.length < 0.35) return false;
    if (maxCount < secondCount) return false;
    let run = 0;
    for (let i = 0; i < notes.length; i++) {
        if (notes[i].lanes[0] === maxLane) run++;
        else run = 0;
        if (run > 1) return false;
    }
    return true;
}

const PATTERN_VALIDATORS = {
    stream: validateStream,
    jumpstream: validateJumpstream,
    handstream: validateHandstream,
    chordstream: validateChordstream,
    jacks: validateJacks,
    chordjack: validateChordjack,
    trill: validateTrill,
    roll: validateRoll,
    bracket: validateBracket,
    anchor: validateAnchor,
};

function patternContext(st) {
    return {
        snap: st.snap,
        keymode: st.keymode,
        leftCount: st.leftCount,
        rightStart: st.rightStart,
    };
}

function validatePattern(type, rows, ctx) {
    const fn = PATTERN_VALIDATORS[type];
    return fn ? fn(rows, ctx) : true;
}

// =============================================================================
// 8. JUDGEMENT
// =============================================================================

function registerJudgement(index, ms) {
    session.counts[index]++;
    session.scoreSum += JUDGE_WEIGHTS[index];
    session.totalNotes++;

    if (index < 5) {
        session.combo++;
        session.maxCombo = Math.max(session.maxCombo, session.combo);
    } else {
        session.combo = 0;
    }

    if (ms != null) {
        session.errorCount++;
        session.errorSum += ms;
        session.errorSumSq += ms * ms;
        if (ms < 0) session.earlyCount++;
    }

    session.lastJudgement = {
        text: JUDGE_NAMES[index],
        ms,
        color: JUDGE_COLORS[index],
        at: performance.now(),
    };
}

function handlePress(lane, when) {
    const now = when != null ? when : clock();

    if (calibration) {
        calibrationTap(now);
        return;
    }
    if (!session || session.over) return;

    const hitTime = now - settings.offset / 1000;
    const windows = hitWindows;

    // Find best matching note
    let best = null;
    for (let i = session.head; i < session.notes.length; i++) {
        const note = session.notes[i];
        if (note.lane !== lane || note.done || note.holding) continue;

        if (
            note.time - hitTime < windows[5] / 1000 &&
            hitTime - note.time <= windows[4] / 1000 &&
            (!best || note.time < best.time)
        ) {
            best = note;
        }
    }

    if (!best) return;

    const ms = (hitTime - best.time) * 1000;

    // Too early → miss
    if (ms < -windows[4]) {
        registerJudgement(5, null);
        if (best.endTime) registerJudgement(5, null); // LN head miss also misses tail
        best.done = 2;
        session.liveNotes--;
        return;
    }

    // Determine judgement tier
    let tier = 0;
    while (tier < 5 && Math.abs(ms) > windows[tier]) tier++;

    registerJudgement(tier, ms);

    if (best.endTime) {
        // Start holding the LN
        best.holding = 1;
        best.holdActive = 1;
    } else {
        best.done = 1;
        session.liveNotes--;
    }
}

function handleRelease(lane, when) {
    if (!session || session.over) return;

    const hitTime = (when != null ? when : clock()) - settings.offset / 1000;
    const windows = hitWindows;

    for (let i = session.head; i < session.notes.length; i++) {
        const note = session.notes[i];
        if (note.lane !== lane || !note.holdActive) continue;

        note.holdActive = 0;
        note.done = 1;
        session.liveNotes--;

        const ms = (hitTime - note.endTime) * 1000;

        // LN release windows are 1.5× normal
        if (ms < -windows[4] * 1.5) {
            registerJudgement(5, null);
        } else {
            let tier = 0;
            while (tier < 5 && Math.abs(ms) > windows[tier] * 1.5) tier++;
            registerJudgement(tier, ms);
        }
    }
}

// =============================================================================
// 9. SESSION CONTROL
// =============================================================================

function showCard(title, html) {
    $("card").innerHTML = `<div class="ct">${title}</div><div class="cb">${html}</div>`;
    $("ov").classList.remove("h");
    const btn = $("go");
    if (btn) btn.onclick = startSession;
}

function showIdleScreen() {
    showCard(
        `${settings.keymode}K Finger Trainer`,
        `<p>Pick a tempo and pattern, then press Start or Enter.</p>
     <button class="btn go" id="go">Start</button>`
    );
}

function startSession() {
    if (calibration) endCalibration();

    getAudioContext();
    alignClock();

    const beat = 60 / settings.bpm;
    const startTime = clock() + 0.4;

    patternState = createPatternState();

    session = {
        startTime,
        beat,
        step: beat / patternState.snap,
        noteStart: startTime + 4 * beat,   // 4 beat intro
        genIndex: 0,
        metronomeIndex: 0,
        notes: [],
        head: 0,
        liveNotes: 0,
        lnEnd: new Array(settings.keymode).fill(-1),
        counts: [0, 0, 0, 0, 0, 0],
        scoreSum: 0,
        totalNotes: 0,
        combo: 0,
        maxCombo: 0,
        errorCount: 0,
        errorSum: 0,
        errorSumSq: 0,
        earlyCount: 0,
        over: false,
        generating: true,
        lastJudgement: null,
    };

    $("ov").classList.add("h");

    // Metronome / division clicks
    session.timer = setInterval(() => {
        const now = clock();
        const latency = audioContext.currentTime - now;

        while (session.startTime + session.metronomeIndex * session.step < now + 0.15) {
            const target = session.startTime + session.metronomeIndex * session.step;
            playDivisionClick(Math.max(audioContext.currentTime, target + latency));
            session.metronomeIndex++;
        }
    }, 25);

    uiDirty = true;
    updateLiveStats();
}

function stopSession() {
    if (!session || session.over) return;

    session.over = true;
    clearInterval(session.timer);
    uiDirty = true;
    updateLiveStats();

    const total = session.totalNotes;
    const meanError = session.errorCount ? session.errorSum / session.errorCount : 0;
    const unstableRate = session.errorCount
        ? Math.sqrt(Math.max(0, session.errorSumSq / session.errorCount - meanError * meanError)) * 10
        : 0;

    if (!total) {
        showIdleScreen();
        return;
    }

    showCard(
        "Results",
        `<div class="st">
      <span>Accuracy</span><b>${((session.scoreSum / total) * 100).toFixed(2)}%</b>
      <span>Max combo</span><b>${session.maxCombo}</b>
      ${JUDGE_NAMES.map((name, i) => `<span>${name}</span><b>${session.counts[i]}</b>`).join("")}
      <span>Mean error</span><b>${meanError.toFixed(1)} ms</b>
      <span>Early / late</span><b>${session.earlyCount} / ${session.errorCount - session.earlyCount}</b>
      <span>Unstable rate</span><b>${unstableRate.toFixed(0)}</b>
    </div>
    <button class="btn go" id="go">Play again</button>`
    );
}

// Live HUD updates (throttled)
const textCache = {};
function setText(id, value) {
    if (textCache[id] !== value) {
        textCache[id] = value;
        $(id).textContent = value;
    }
}

function updateLiveStats() {
    const s = session;
    const total = s ? s.totalNotes : 0;

    setText("cb", s && !s.over && s.combo ? String(s.combo) : "-");
    setText("acc", (total ? (s.scoreSum / total) * 100 : 100).toFixed(2) + "%");
    setText("nn", String(total));

    JUDGE_NAMES.forEach((_, i) => setText("j" + i, String(s ? s.counts[i] : 0)));
    setText("mx", String(s ? s.maxCombo : 0));

    if (s && s.errorCount) {
        const mean = s.errorSum / s.errorCount;
        setText("mn", mean.toFixed(1) + " ms");
        setText("el", s.earlyCount + " / " + (s.errorCount - s.earlyCount));
        setText(
            "ur",
            (Math.sqrt(Math.max(0, s.errorSumSq / s.errorCount - mean * mean)) * 10).toFixed(0)
        );
    } else {
        setText("mn", "-");
        setText("el", "-");
        setText("ur", "-");
    }

    // Floating judgement text
    const jt = $("jt");
    if (s && !s.over && s.lastJudgement && performance.now() - s.lastJudgement.at < 500) {
        const text =
            s.lastJudgement.text +
            (s.lastJudgement.ms != null
                ? " " + (s.lastJudgement.ms > 0 ? "+" : "") + s.lastJudgement.ms.toFixed(0) + "ms"
                : "");
        setText("jt", text);
        if (textCache.jtc !== s.lastJudgement.color) {
            textCache.jtc = s.lastJudgement.color;
            jt.style.color = s.lastJudgement.color;
        }
    } else {
        setText("jt", "");
    }

    setText("pt", s && !s.over ? patternState.currentType : "-");
}

// =============================================================================
// 10. CALIBRATION
// =============================================================================

function startCalibration() {
    if (session && !session.over) stopSession();

    getAudioContext();
    alignClock();

    calibration = {
        startTime: clock() + 0.5,
        beat: 0.6,
        metronomeIndex: 0,
        taps: [],
        targetCount: 16,
    };

    calibration.timer = setInterval(() => {
        if (!calibration) return;

        const now = clock();
        const latency = audioContext.currentTime - now;

        while (
            calibration.metronomeIndex < calibration.targetCount + 2 &&
            calibration.startTime + calibration.metronomeIndex * calibration.beat < now + 0.15
        ) {
            const target = calibration.startTime + calibration.metronomeIndex * calibration.beat;
            playDivisionClick(Math.max(audioContext.currentTime, target + latency));
            calibration.metronomeIndex++;
        }
    }, 25);

    showCard(
        "Calibrating",
        `<p>Tap any lane key, Space or click along with the clicks.
     <b id="cn">0</b> / 16</p>
     <button class="btn" id="cx">Cancel</button>`
    );
    $("cx").onclick = endCalibration;
}

function endCalibration() {
    if (!calibration) return;
    clearInterval(calibration.timer);
    calibration = null;
    showIdleScreen();
}

function calibrationTap(now) {
    const beatIndex = Math.round((now - calibration.startTime) / calibration.beat);
    if (beatIndex < 0) return;

    const errorMs = (now - (calibration.startTime + beatIndex * calibration.beat)) * 1000;
    calibration.taps.push(errorMs);
    $("cn").textContent = calibration.taps.length;

    if (calibration.taps.length >= calibration.targetCount) {
        // Use median of the last taps (drop first few)
        const sorted = calibration.taps.slice(4).sort((a, b) => a - b);
        settings.offset = Math.round(sorted[sorted.length >> 1]);
        saveSettings();
        $("n_offset").value = settings.offset;

        endCalibration();
        showCard(
            "Calibrated",
            `<p>Input offset set to ${settings.offset} ms.
       Positive means you tap after the click.
       Run again or fine-tune it in Audio.</p>
       <button class="btn go" id="go">Start</button>`
        );
    }
}

// =============================================================================
// 11. INPUT HANDLING
// =============================================================================

$("go2").onclick = () => {
    session && !session.over ? stopSession() : startSession();
};
$("cal").onclick = startCalibration;

addEventListener("keydown", (e) => {
    // Allow typing in number inputs
    if (e.target.tagName === "INPUT" && e.target.type === "number") {
        if (e.key !== "Escape") return;
    }

    // Key rebinding mode
    if (rebindIndex >= 0) {
        e.preventDefault();
        const key = e.key.toLowerCase();
        if (e.key !== "Escape" && key.length === 1 && !settings.keys.includes(key)) {
            settings.keys[rebindIndex] = key;
        }
        rebindIndex = -1;
        saveSettings();
        drawKeys();
        return;
    }

    if (e.key === "Escape") {
        calibration ? endCalibration() : stopSession();
        return;
    }

    if (calibration && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        calibrationTap(eventTime(e));
        return;
    }

    const lane = settings.keys.indexOf(e.key.toLowerCase());
    if (lane >= 0) {
        e.preventDefault();
        if (!e.repeat) handlePress(lane, eventTime(e));
        return;
    }

    if (e.key === "Enter" && (!session || session.over) && e.target.tagName !== "BUTTON") {
        e.preventDefault();
        startSession();
    }
});

addEventListener("keyup", (e) => {
    const lane = settings.keys.indexOf(e.key.toLowerCase());
    if (lane >= 0) {
        e.preventDefault();
        handleRelease(lane, eventTime(e));
    }
});

// Pointer / touch support
const activePointers = new Map();
const canvas = $("cv");
const ctx = canvas.getContext("2d");

canvas.addEventListener("pointerdown", (e) => {
    if (calibration) {
        e.preventDefault();
        getAudioContext();
        calibrationTap(eventTime(e));
        return;
    }
    if (!layout.laneWidth) return;

    const lane = Math.floor((e.offsetX - layout.fieldX) / layout.laneWidth);
    if (lane >= 0 && lane < settings.keymode) {
        e.preventDefault();
        activePointers.set(e.pointerId, lane);
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
        handlePress(lane, eventTime(e));
    }
});

const onPointerUp = (e) => {
    const lane = activePointers.get(e.pointerId);
    if (lane != null) {
        activePointers.delete(e.pointerId);
        handleRelease(lane, eventTime(e));
    }
};
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", onPointerUp);

// =============================================================================
// 12. RENDERING
// =============================================================================

let canvasWidth = 0;
let canvasHeight = 0;
let devicePixelRatio = 1;

function resize() {
    devicePixelRatio = window.devicePixelRatio || 1;
    const bounds = canvas.parentNode.getBoundingClientRect();
    canvasWidth = bounds.width;
    canvasHeight = bounds.height;

    canvas.width = Math.round(canvasWidth * devicePixelRatio);
    canvas.height = Math.round(canvasHeight * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

    updateLayout();
}

function updateLayout() {
    if (!canvasWidth || !canvasHeight) return;

    const keymode = settings.keymode;
    const laneWidth = Math.min((settings.cw * canvasHeight) / 480, (canvasWidth - 8) / keymode);
    const scale = canvasHeight / 480;

    layout.keymode = keymode;
    layout.laneWidth = laneWidth;
    layout.totalWidth = laneWidth * keymode;
    layout.fieldX = (canvasWidth - laneWidth * keymode) / 2;
    layout.hitY = (canvasHeight * settings.hitpos) / 480;

    // Scroll speed conversion (matches osu!lazer approx)
    // 11485 / speed ms covers 643.2 units in 768 space → 402 units in our 480 space
    pixelsPerSecond = (canvasHeight * settings.speed * (402 / 480)) / 11.485;

    fonts.judge = `700 ${Math.round(20 * scale)}px system-ui,sans-serif`;
    fonts.ms = `${Math.max(11, Math.round(12 * scale))}px system-ui,sans-serif`;

    uiDirty = true;
}

new ResizeObserver(resize).observe(canvas.parentNode);
resize();

// Lane colors (center gold on odd keymodes, alternating otherwise)
function laneColor(index, keymode) {
    const distFromEdge = Math.min(index, keymode - 1 - index);
    if (keymode % 2 && index === keymode >> 1) return "#ffd34a"; // center
    return distFromEdge % 2 ? "#4aa8ff" : "#e8ecf8";
}

function arrowAngle(index, keymode) {
    return [Math.PI, Math.PI / 2, -Math.PI / 2, 0][index % 4];
}

/**
 * Draw a note or receptor.
 * mode 0 = note, mode 1 = static receptor
 */
function drawShape(x, bottomY, lane, laneWidth, mode, alpha) {
    const color = laneColor(lane, settings.keymode);
    const scale = canvasHeight / 480;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();

    if (settings.skin === "circle") {
        const radius = laneWidth * 0.46;
        const cy = bottomY - radius;
        ctx.arc(x, cy, radius, 0, Math.PI * 2);

        if (mode === 1) {
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = Math.max(1, laneWidth * 0.025);
            ctx.stroke();
        } else {
            ctx.fillStyle = "#aeb2b5";
            ctx.fill();
            ctx.strokeStyle = "#f5f6f7";
            ctx.lineWidth = Math.max(1, laneWidth * 0.025);
            ctx.stroke();
        }
    } else if (settings.skin === "bar") {
        if (mode === 1) {
            // Receptor line
            ctx.fillStyle = "#e8f8ff";
            ctx.fillRect(
                x - laneWidth / 2,
                bottomY - Math.max(2 * scale, laneWidth * 0.05),
                laneWidth,
                Math.max(2 * scale, laneWidth * 0.05)
            );
        } else {
            const height = Math.max(8 * scale, laneWidth * 0.5);
            ctx.rect(x - laneWidth / 2, bottomY - height, laneWidth, height);
            ctx.fillStyle = color;
            ctx.fill();
        }
    } else {
        // Arrow skin
        const size = laneWidth * 0.46;
        ctx.translate(x, bottomY - size * 0.98);
        ctx.rotate(arrowAngle(lane, settings.keymode));

        ctx.moveTo(0, -size * 1.05);
        ctx.lineTo(size * 0.95, size * 0.1);
        ctx.lineTo(size * 0.4, size * 0.1);
        ctx.lineTo(size * 0.4, size * 0.92);
        ctx.lineTo(-size * 0.4, size * 0.92);
        ctx.lineTo(-size * 0.4, size * 0.1);
        ctx.lineTo(-size * 0.95, size * 0.1);
        ctx.closePath();

        if (mode === 1) {
            ctx.strokeStyle = "#f4f5f7";
            ctx.lineWidth = Math.max(1, 2 * scale);
            ctx.stroke();
        } else {
            ctx.fillStyle = color;
            ctx.fill();
            ctx.strokeStyle = "rgba(0,0,0,.75)";
            ctx.lineWidth = Math.max(1, 2 * scale);
            ctx.stroke();
        }
    }

    ctx.restore();
}

// =============================================================================
// 13. MAIN RENDER LOOP
// =============================================================================

function frame() {
    requestAnimationFrame(frame);

    const nowPerf = performance.now();
    sampleClock(nowPerf);
    const now = clock();

    const { laneWidth, keymode, totalWidth, fieldX, hitY } = layout;
    const pps = pixelsPerSecond;

    // Track current pattern type for HUD
    if (patternState && patternState.currentType !== shownPatternType) {
        shownPatternType = patternState.currentType;
        uiDirty = true;
    }

    // ---- Active session logic ----
    if (session && !session.over) {
        const lookAhead = canvasHeight / pps + 0.3;

        // Generate upcoming notes
        while (session.generating && session.noteStart + session.genIndex * session.step < now + lookAhead) {
            const time = session.noteStart + session.genIndex * session.step;

            if (settings.len && time - session.noteStart > settings.len) {
                session.generating = false;
                break;
            }

            const row = generateRow();

            // The generator decides how many rows each hold spans.
            const type = row.type;
            const lanes = row.lanes;
            const count = row.count;
            const isLongNote = row.isLongNote && row.holdSteps > 0;
            const endTime = isLongNote
                ? time + row.holdSteps * session.step - Math.min(session.step * 0.5, 0.05)
                : 0;

            for (let i = 0; i < count; i++) {
                const lane = lanes[i];
                // Avoid overlapping LNs on same lane
                if (session.lnEnd[lane] <= time - 0.001) {
                    if (isLongNote) {
                        session.notes.push({ lane, time, endTime, done: 0 });
                        session.lnEnd[lane] = endTime;
                    } else {
                        session.notes.push({ lane, time, done: 0 });
                        session.lnEnd[lane] = -1;
                    }
                    session.liveNotes++;
                }
            }
            session.genIndex++;
        }

        // Auto-miss notes that went past the window
        const hitTime = now - settings.offset / 1000;
        for (let i = session.head; i < session.notes.length; i++) {
            const note = session.notes[i];
            if (note.done) continue;

            if (!note.holding) {
                if (hitTime > note.time + hitWindows[4] / 1000) {
                    note.done = 2;
                    session.liveNotes--;
                    registerJudgement(5, null);
                    if (note.endTime) registerJudgement(5, null);
                }
            } else if (note.holdActive && hitTime > note.endTime + (hitWindows[4] * 1.5) / 1000) {
                note.holdActive = 0;
                note.done = 1;
                session.liveNotes--;
                registerJudgement(5, null);
            }
        }

        // Advance head pointer (cleanup old notes)
        while (
            session.head < session.notes.length &&
            session.notes[session.head].done &&
            (session.notes[session.head].endTime || session.notes[session.head].time) < now - 1
        ) {
            session.head++;
        }

        // Compact array occasionally
        if (session.head > 1024) {
            session.notes.copyWithin(0, session.head);
            session.notes.length -= session.head;
            session.head = 0;
        }

        // End session when generation finished and all notes are gone
        if (!session.generating && session.liveNotes <= 0) {
            stopSession();
        }
    }

    // Throttled HUD update
    if (nowPerf - lastUIUpdate > 100 && (uiDirty || (session && session.lastJudgement && nowPerf - session.lastJudgement.at < 600))) {
        lastUIUpdate = nowPerf;
        uiDirty = false;
        updateLiveStats();
    }

    // ---- Drawing ----
    ctx.fillStyle = "#040509";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Playfield background
    ctx.fillStyle = "#000";
    ctx.fillRect(fieldX, 0, totalWidth, canvasHeight);

    // Side borders
    ctx.fillStyle = "#262938";
    ctx.fillRect(fieldX - 2, 0, 2, canvasHeight);
    ctx.fillRect(fieldX + totalWidth, 0, 2, canvasHeight);

    // Lane dividers
    ctx.fillStyle = "rgba(255,255,255,.06)";
    for (let i = 1; i < keymode; i++) {
        ctx.fillRect(fieldX + i * laneWidth, 0, 1, canvasHeight);
    }

    // Receptors
    for (let i = 0; i < keymode; i++) {
        drawShape(fieldX + i * laneWidth + laneWidth / 2, hitY, i, laneWidth, 1, 1);
    }

    // Notes
    if (session && !session.over) {
        for (let i = session.head; i < session.notes.length; i++) {
            const note = session.notes[i];
            if (note.done === 1) continue; // successfully hit

            const x = fieldX + note.lane * laneWidth + laneWidth / 2;
            const alpha = note.done === 2 ? 0.25 : 1; // missed notes fade

            if (note.endTime) {
                // Long note body
                const topY = hitY - (note.endTime - now) * pps;
                const bottomY = note.holdActive ? hitY : hitY - (note.time - now) * pps;

                if (Math.max(topY, bottomY) < -60 || Math.min(topY, bottomY) > canvasHeight + 60) continue;

                const bodyWidth =
                    laneWidth * (settings.skin === "bar" ? 1 : settings.skin === "circle" ? 0.58 : 0.56);
                const bodyHeight = Math.max(0, bottomY - topY);

                if (settings.skin === "circle") {
                    ctx.beginPath();
                    if (ctx.roundRect) {
                        ctx.roundRect(x - bodyWidth / 2, topY, bodyWidth, bodyHeight, bodyWidth / 2);
                    } else {
                        ctx.rect(x - bodyWidth / 2, topY, bodyWidth, bodyHeight);
                    }
                    ctx.fillStyle = "#85898c";
                    ctx.globalAlpha = alpha * 0.9;
                    ctx.fill();
                    ctx.strokeStyle = "#f5f6f7";
                    ctx.lineWidth = Math.max(1, laneWidth * 0.025);
                    ctx.globalAlpha = alpha * 0.75;
                    ctx.stroke();
                } else {
                    ctx.fillStyle = laneColor(note.lane, keymode);
                    ctx.globalAlpha = alpha * (settings.skin === "bar" ? 0.95 : 0.5);
                    ctx.fillRect(x - bodyWidth / 2, topY, bodyWidth, bodyHeight);
                }
                ctx.globalAlpha = 1;

                // Head & tail
                drawShape(x, topY, note.lane, laneWidth, 0, alpha * 0.55);
                drawShape(x, bottomY, note.lane, laneWidth, 0, alpha);
            } else {
                // Regular note
                const y = hitY - (note.time - now) * pps;
                if (y < -60 || y > canvasHeight + 60) continue;
                drawShape(x, y, note.lane, laneWidth, 0, alpha);
            }
        }

        // Floating judgement popup
        if (session.lastJudgement && nowPerf - session.lastJudgement.at < 500) {
            const fade = 1 - (nowPerf - session.lastJudgement.at) / 500;
            ctx.textAlign = "center";
            ctx.fillStyle = session.lastJudgement.color;
            ctx.globalAlpha = fade;
            ctx.font = fonts.judge;
            ctx.fillText(session.lastJudgement.text, canvasWidth / 2, canvasHeight * 0.35);

            if (session.lastJudgement.ms != null) {
                ctx.font = fonts.ms;
                ctx.fillText(
                    (session.lastJudgement.ms > 0 ? "+" : "") + session.lastJudgement.ms.toFixed(0) + " ms",
                    canvasWidth / 2,
                    canvasHeight * 0.35 + (18 * canvasHeight) / 480
                );
            }
            ctx.globalAlpha = 1;
        }
    }
}

// =============================================================================
// 14. BOOT
// =============================================================================

applyKeymode(false);
frame();