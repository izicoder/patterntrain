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

// Rice (non-LN) pattern types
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

// Long-note pattern types
const LN_TYPES = [
    ["ln_mixed", "LN mixed"],
    ["ln_hold", "LN holds"],
    ["ln_stream", "LN streams"],
    ["ln_roll", "LN rolls"],
    ["ln_inverse", "LN inverse"],
];

// Minimum keymode required for certain patterns
const MIN_KEYMODE = {
    handstream: 6,
};

// Sub-pattern pick weights for the mixed modes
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

const LN_MIX_WEIGHTS = [
    ["ln_hold", 30],
    ["ln_stream", 30],
    ["ln_roll", 20],
    ["ln_inverse", 20],
];

// Available pattern types for a given keymode
const typesFor = (keymode) =>
    [...RICE_TYPES, ...LN_TYPES].filter((t) => !(MIN_KEYMODE[t[0]] > keymode));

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

// ---------------------------------------------------------------------------
// Phrase-based generator. One bar (4 beats) is one phrase; mixed modes only
// switch sub-patterns on phrase boundaries. All per-row work reuses buffers.
// ---------------------------------------------------------------------------

const rowResult = { lanes: null, count: 0, isLongNote: false, type: "", holdSteps: 0 };

function createPatternState() {
    const keymode = settings.keymode;
    const snap = Math.max(1, Number(settings.snap) || 4);
    const diff = Number(settings.diff) || 5;
    const type = settings.type;
    const km = Math.max(1, keymode | 0);
    const leftCount = km >> 1;
    const rightStart = km - leftCount;
    return {
        keymode: km,
        snap: Math.max(1, snap | 0),
        diff: diff,
        d: Math.max(0, Math.min(1, (diff - 1) / 9)),
        baseType: type,
        type: "",
        currentType: type,
        prevType: "",
        barRows: Math.max(1, (snap | 0) * 4),
        row: 0,
        phraseRow: 0,
        phraseLen: 0,
        buf: new Array(km),
        count: 0,
        mainLane: -1,
        lastLane: -1,
        prevLanes: new Int8Array(km),
        prevCount: 0,
        handRecent: [0, 0],
        lnFree: new Int32Array(km),
        leftCount: leftCount,
        rightStart: rightStart,
        streamPos: km >> 1,
        streamDir: 1,
        streamMode: 0,
        splitLeftPos: 0,
        splitRightPos: rightStart,
        splitLeftDir: 1,
        splitRightDir: -1,
        splitHand: 0,
        streamHand: -1,
        streamHandRun: 0,
        trillA: -1,
        trillB: -1,
        trillToggle: 0,
        trillRowsLeft: 0,
        trillRest: 0,
        trillLastHand: -1,
        jackLane: -1,
        jackPrevLane: -1,
        jackLeft: 0,
        jackCooldown: 0,
        cjLanes: new Array(4),
        cjCount: 0,
        cjLeft: 0,
        cjCooldown: 0,
        cjLaneAge: new Int32Array(km),
        bracketMode: 0,
        bracketToggle: 0,
        bracketA1: 0,
        bracketA2: 1,
        bracketB1: 0,
        bracketB2: 1,
        pair0: 0,
        pair1: 1,
        anchorLane: -1,
        holdLanes: new Array(3),
        holdCount: 0,
        holdStartRow: -1,
        holdUntilRow: -1,
        invHoldLane: -1,
        invHoldUntil: -1,
        invHoldHand: 2,
        allowEmpty: false,
        holdSteps: 0,
        isLongNote: false,
    };
}

function laneHand(st, lane) {
    if (lane < st.leftCount) return 0;
    if (lane >= st.rightStart) return 1;
    return 2;
}

function laneBusy(st, lane) {
    return lane < 0 || lane >= st.keymode || st.row < st.lnFree[lane];
}

function hasLane(st, lane) {
    for (let i = 0; i < st.count; i++) if (st.buf[i] === lane) return true;
    return false;
}

function prevHasLane(st, lane) {
    for (let i = 0; i < st.prevCount; i++) if (st.prevLanes[i] === lane) return true;
    return false;
}

function addLane(st, lane) {
    if (laneBusy(st, lane) || hasLane(st, lane)) return false;
    st.buf[st.count++] = lane;
    return true;
}

function fallbackLane(st, avoid) {
    let best = -1;
    let bestScore = -1e9;
    for (let lane = 0; lane < st.keymode; lane++) {
        if (laneBusy(st, lane) || lane === avoid) continue;
        const h = laneHand(st, lane);
        let score = random() * 2;
        if (h === 0) score += 2 - st.handRecent[0];
        else if (h === 1) score += 2 - st.handRecent[1];
        else score += 1;
        if (!prevHasLane(st, lane)) score += 0.8;
        if (score > bestScore) {
            bestScore = score;
            best = lane;
        }
    }
    if (best < 0) {
        for (let lane = 0; lane < st.keymode; lane++) if (!laneBusy(st, lane)) return lane;
    }
    return best;
}

function pickLaneInHand(st, hand, avoid1, avoid2) {
    let best = -1;
    let seen = 0;
    for (let lane = 0; lane < st.keymode; lane++) {
        if (laneBusy(st, lane) || lane === avoid1 || lane === avoid2) continue;
        const h = laneHand(st, lane);
        if (hand === 0 && h !== 0) continue;
        if (hand === 1 && h !== 1) continue;
        if (hand === 2 && h !== 2) continue;
        seen++;
        if (random() < 1 / seen) best = lane;
    }
    return best;
}

function pickBalancedLane(st, avoid1, avoid2) {
    let best = -1;
    let bestScore = -1e9;
    for (let lane = 0; lane < st.keymode; lane++) {
        if (laneBusy(st, lane) || lane === avoid1 || lane === avoid2) continue;
        const h = laneHand(st, lane);
        let score = random() * 2;
        if (h === 0) score -= st.handRecent[0] * 0.7;
        else if (h === 1) score -= st.handRecent[1] * 0.7;
        if (!prevHasLane(st, lane)) score += 1;
        else score -= 0.8;
        if (score > bestScore) {
            bestScore = score;
            best = lane;
        }
    }
    return best;
}

function pickChordLane(st, base, firstExtra, avoidPrevChance) {
    const baseHand = laneHand(st, base);
    let best = -1;
    let bestScore = -1e9;
    for (let lane = 0; lane < st.keymode; lane++) {
        if (lane === base || laneBusy(st, lane) || hasLane(st, lane)) continue;
        const h = laneHand(st, lane);
        let score = random() * 2.5;
        if (firstExtra) {
            if (baseHand === 0 && h === 1) score += 4;
            else if (baseHand === 1 && h === 0) score += 4;
            else if (h === 2) score += 2;
            else score -= 2;
        }
        const dist = lane > base ? lane - base : base - lane;
        if (dist >= 2) score += 1.5;
        else score -= 1;
        if (prevHasLane(st, lane)) score -= 1.2 + avoidPrevChance * 2;
        else score += 0.6;
        if (h === 0) score -= st.handRecent[0] * 0.6;
        else if (h === 1) score -= st.handRecent[1] * 0.6;
        if (score > bestScore) {
            bestScore = score;
            best = lane;
        }
    }
    return best;
}

function addChord(st, base, size, avoidPrevChance) {
    let guard = 0;
    while (st.count < size && guard++ < st.keymode * 2) {
        const lane = pickChordLane(st, base, st.count === 1, avoidPrevChance);
        if (lane < 0 || !addLane(st, lane)) break;
    }
}

function nextSplitLane(st) {
    let lane;
    if (st.splitHand === 0) {
        lane = st.splitLeftPos;
        st.splitLeftPos += st.splitLeftDir;
        if (st.splitLeftPos < 0) {
            st.splitLeftPos = 0;
            st.splitLeftDir = 1;
        } else if (st.splitLeftPos >= st.leftCount) {
            st.splitLeftPos = st.leftCount - 1;
            st.splitLeftDir = -1;
        }
        st.splitHand = 1;
    } else {
        lane = st.splitRightPos;
        st.splitRightPos += st.splitRightDir;
        if (st.splitRightPos < st.rightStart) {
            st.splitRightPos = st.rightStart;
            st.splitRightDir = 1;
        } else if (st.splitRightPos >= st.keymode) {
            st.splitRightPos = st.keymode - 1;
            st.splitRightDir = -1;
        }
        st.splitHand = 0;
    }
    return lane;
}

function nextStreamLane(st) {
    const km = st.keymode;
    let lane = -1;
    let guard = 0;
    do {
        if (st.streamMode === 2) {
            lane = nextSplitLane(st);
        } else if (st.streamMode === 0) {
            let next = st.streamPos + st.streamDir;
            if (next < 0 || next >= km) {
                st.streamDir = -st.streamDir;
                next = st.streamPos + st.streamDir;
            }
            st.streamPos = next;
            lane = st.streamPos;
        } else {
            st.streamPos = (st.streamPos + st.streamDir + km) % km;
            lane = st.streamPos;
        }
        guard++;
    } while (guard < km * 2 && (laneBusy(st, lane) || lane === st.lastLane));

    // Keep streams from camping on one hand: mirror into the other hand when
    // a stair or cycle keeps turning inside the same half.
    if (st.streamMode !== 2) {
        const h = laneHand(st, lane);
        const maxRun = st.d < 0.5 ? 3 : 4;
        if (h !== 2 && h === st.streamHand && st.streamHandRun >= maxRun) {
            let alt = km - 1 - lane;
            let altHand = laneHand(st, alt);
            if (altHand === h || altHand === 2) {
                alt = h === 0 ? st.rightStart : st.leftCount - 1;
                altHand = laneHand(st, alt);
            }
            if (!laneBusy(st, alt) && alt !== st.lastLane) {
                lane = alt;
                st.streamPos = alt;
                st.streamDir = altHand === 0 ? 1 : -1;
            }
        }
    }

    if (laneBusy(st, lane) || lane === st.lastLane) {
        lane = fallbackLane(st, st.lastLane);
        if (lane < 0) lane = fallbackLane(st, -1);
    }
    const finalHand = laneHand(st, lane);
    if (finalHand === 2) {
        st.streamHand = -1;
        st.streamHandRun = 0;
    } else if (finalHand === st.streamHand) {
        st.streamHandRun++;
    } else {
        st.streamHand = finalHand;
        st.streamHandRun = 1;
    }
    st.lastLane = lane;
    st.mainLane = lane;
    return lane;
}

function chooseStreamMode(st, type) {
    st.streamPos = st.lastLane >= 0 ? st.lastLane : st.keymode >> 1;
    st.streamDir = random() < 0.5 ? 1 : -1;
    if (type === "roll") {
        st.streamMode = random() < 0.65 ? 0 : 1;
    } else {
        const r = random();
        if (st.d < 0.35) st.streamMode = r < 0.7 ? 0 : 1;
        else if (r < 0.42) st.streamMode = 0;
        else if (r < 0.7) st.streamMode = 1;
        else st.streamMode = 2;
    }
    st.splitLeftPos = (random() * st.leftCount) | 0;
    st.splitRightPos = st.rightStart + ((random() * (st.keymode - st.rightStart)) | 0);
    st.splitLeftDir = random() < 0.5 ? 1 : -1;
    st.splitRightDir = random() < 0.5 ? 1 : -1;
    st.splitHand = random() < 0.5 ? 0 : 1;
}

function pickTrillPair(st) {
    const km = st.keymode;
    const oldA = st.trillA;
    const oldB = st.trillB;
    for (let attempt = 0; attempt < 16; attempt++) {
        let a;
        let b;
        let pairHand;
        const preferTwoHand = km <= 4 ? random() < 0.72 : random() < 0.5;
        if (preferTwoHand) {
            const g = (random() * st.leftCount) | 0;
            a = st.leftCount - 1 - g;
            b = st.rightStart + g;
            pairHand = 2;
        } else {
            let hand;
            if (st.trillLastHand === 0) hand = 1;
            else if (st.trillLastHand === 1) hand = 0;
            else hand = random() < 0.5 ? 0 : 1;
            if (hand === 0) {
                const n = st.leftCount;
                a = (random() * n) | 0;
                b = (random() * n) | 0;
            } else {
                const n = km - st.rightStart;
                a = st.rightStart + ((random() * n) | 0);
                b = st.rightStart + ((random() * n) | 0);
            }
            pairHand = hand;
        }
        if (a === b) continue;
        if ((a === oldA && b === oldB) || (a === oldB && b === oldA)) continue;
        st.trillA = a;
        st.trillB = b;
        st.trillLastHand = pairHand;
        return;
    }
    st.trillA = 0;
    st.trillB = st.keymode - 1;
    st.trillLastHand = 2;
}

function pickPairInRange(st, start, end, gapMin, gapMax) {
    const n = end - start;
    if (n < 2) {
        st.pair0 = start;
        st.pair1 = start;
        return;
    }
    const span = Math.min(gapMax, n - 1);
    const gap = gapMin + ((random() * (span - gapMin + 1)) | 0);
    const lo = start + ((random() * (n - gap)) | 0);
    st.pair0 = lo;
    st.pair1 = lo + gap;
}

function pickBracket(st) {
    // 1 = one-hand brackets (the real bracket shape), 0 = cross-hand jumps.
    st.bracketMode = random() < 0.7 ? 1 : 0;
    const gapMax = st.d > 0.5 ? 2 : 1;
    pickPairInRange(st, 0, st.leftCount, 1, gapMax);
    st.bracketA1 = st.pair0;
    st.bracketA2 = st.pair1;
    pickPairInRange(st, st.rightStart, st.keymode, 1, gapMax);
    st.bracketB1 = st.pair0;
    st.bracketB2 = st.pair1;
}

function pickAnchor(st) {
    let lane;
    let guard = 0;
    do {
        lane = (random() * st.keymode) | 0;
        guard++;
    } while (guard < 12 && (laneBusy(st, lane) || lane === st.anchorLane));
    st.anchorLane = lane;
}

function beginPhrase(st) {
    let type;
    if (st.baseType === "mixed") type = pickWeightedType(MIX_WEIGHTS, st.keymode);
    else if (st.baseType === "ln_mixed") type = pickWeightedType(LN_MIX_WEIGHTS, st.keymode);
    else type = st.baseType;

    st.prevType = st.type;
    st.type = type;
    st.currentType = type;
    st.phraseRow = 0;
    st.phraseLen = st.barRows;
    if (type === "ln_hold" || type === "ln_inverse") st.phraseLen *= 2;

    switch (type) {
        case "stream":
        case "jumpstream":
        case "handstream":
        case "chordstream":
        case "roll":
            chooseStreamMode(st, type);
            break;
        case "trill":
            pickTrillPair(st);
            st.trillRowsLeft = st.snap * (st.d < 0.35 ? 1 : st.d < 0.75 ? 2 : 3);
            st.trillRest = st.d < 0.3 ? st.snap : 0;
            st.trillToggle = random() < 0.5 ? 0 : 1;
            break;
        case "bracket":
            pickBracket(st);
            st.bracketToggle = random() < 0.5 ? 0 : 1;
            break;
        case "anchor":
            pickAnchor(st);
            chooseStreamMode(st, "stream");
            break;
        case "jacks":
        case "chordjack":
            chooseStreamMode(st, "stream");
            break;
        case "ln_stream":
        case "ln_roll":
            chooseStreamMode(st, "stream");
            break;
        case "ln_inverse":
            st.invHoldLane = -1;
            st.invHoldUntil = -1;
            break;
        default:
            break;
    }
}

function pickWeightedType(table, keymode) {
    let total = 0;
    for (let i = 0; i < table.length; i++) {
        const min = MIN_KEYMODE[table[i][0]] || 0;
        if (keymode >= min) total += table[i][1];
    }
    if (total <= 0) return table[0][0];
    let r = random() * total;
    let last = table[0][0];
    for (let i = 0; i < table.length; i++) {
        const min = MIN_KEYMODE[table[i][0]] || 0;
        if (keymode < min) continue;
        last = table[i][0];
        r -= table[i][1];
        if (r <= 0) return table[i][0];
    }
    return last;
}

function rowStream(st) {
    const lane = nextStreamLane(st);
    if (addLane(st, lane)) st.mainLane = lane;
}

function rowRoll(st) {
    const lane = nextStreamLane(st);
    if (addLane(st, lane)) st.mainLane = lane;
    if (st.d >= 0.7 && st.phraseRow % st.snap === 0 && random() < 0.2 + 0.2 * st.d) {
        const offset = st.streamDir * (2 + ((random() * 2) | 0));
        const extra = lane + offset;
        if (extra >= 0 && extra < st.keymode && !laneBusy(st, extra)) addLane(st, extra);
    }
}

function rowJumpstream(st) {
    const base = nextStreamLane(st);
    if (!addLane(st, base)) return;
    st.mainLane = base;
    const onBeat = st.phraseRow % st.snap === 0;
    const downbeat = st.phraseRow % st.barRows === 0;
    let chord = 1;
    if (onBeat) {
        let chance = 0.22 + 0.66 * st.d;
        if (downbeat) chance += 0.12;
        if (random() < chance) chord = 2;
    } else if (st.snap >= 2 && st.phraseRow % (st.snap >> 1) === 0 && st.d > 0.5 && random() < 0.1 + 0.25 * st.d) {
        chord = 2;
    }
    if (chord === 2) addChord(st, base, 2, 0.35);
}

function rowHandstream(st) {
    const base = nextStreamLane(st);
    if (!addLane(st, base)) return;
    st.mainLane = base;
    const onBeat = st.phraseRow % st.snap === 0;
    let size = 1;
    if (onBeat) {
        const phase = ((st.phraseRow / st.snap) | 0) & 3;
        if (phase === 0) size = st.d < 0.25 ? 2 : 3;
        else if (phase === 2) size = st.d < 0.15 ? 1 : 2;
        else if (phase === 3 && st.d > 0.7 && random() < 0.5) size = 3;
        if (size > 1 && random() > 0.35 + 0.6 * st.d) size = 1;
    }
    if (size > 2) size = 3;
    if (size > 1) addChord(st, base, size, 0.3);
}

function rowChordstream(st) {
    const base = nextStreamLane(st);
    if (!addLane(st, base)) return;
    st.mainLane = base;
    const onBeat = st.phraseRow % st.snap === 0;
    const downbeat = st.phraseRow % st.barRows === 0;
    let size = 1;
    if (onBeat) {
        size = 2 + (random() < 0.3 + 0.5 * st.d ? 1 : 0);
        if (downbeat && st.d > 0.6 && random() < 0.5) size++;
        // Outside 4K a chordstream chord is normally 3+ notes.
        if (st.keymode > 4 && size < 3) size = 3;
        if (st.d > 0.5) size = Math.max(size, 3);
        if (size > st.keymode) size = st.keymode;
        if (size > 4) size = 4;
    } else if (st.snap >= 2 && st.phraseRow % (st.snap >> 1) === 0 && st.d > 0.55 && random() < 0.2 + 0.3 * st.d) {
        size = 2;
    }
    if (size > 1) addChord(st, base, size, 0.15);
}

function rowJacks(st) {
    if (st.jackLeft > 0) {
        if (addLane(st, st.jackLane)) {
            st.mainLane = st.jackLane;
            st.jackLeft--;
        } else {
            st.jackLeft = 0;
        }
        return;
    }
    if (st.jackCooldown > 0) {
        st.jackCooldown--;
        const lane = nextStreamLane(st);
        if (addLane(st, lane)) st.mainLane = lane;
        return;
    }
    const prevHand = st.jackPrevLane >= 0 ? laneHand(st, st.jackPrevLane) : 2;
    const hand = prevHand === 0 ? 1 : prevHand === 1 ? 0 : (random() < 0.5 ? 0 : 1);
    let lane = pickLaneInHand(st, hand, st.lastLane, st.jackPrevLane);
    if (lane < 0) lane = pickBalancedLane(st, st.lastLane, st.jackPrevLane);
    if (lane < 0) return;
    st.jackLane = lane;
    st.jackPrevLane = lane;
    st.jackLeft = 2 + Math.round(st.d * 3);
    st.jackCooldown = st.d < 0.3 ? 2 : 1;
    if (addLane(st, lane)) {
        st.mainLane = lane;
        st.jackLeft--;
    }
}

function pickChordjack(st, size) {
    const keep = st.cjCount > 0 && random() < 0.55 ? Math.min(st.cjCount, size - 1) : 0;
    let n = 0;
    for (let i = 0; i < keep; i++) {
        const lane = st.cjLanes[i];
        if (st.cjLaneAge[lane] >= 4) continue;
        if (!laneBusy(st, lane) && !hasLane(st, lane) && addLane(st, lane)) {
            st.cjLanes[n++] = lane;
        }
    }
    while (n < size) {
        let lane = n === 0 ? pickBalancedLane(st, st.lastLane, -1) : pickChordLane(st, st.cjLanes[0], n === 1, 0.5);
        if (lane < 0) break;
        if (!addLane(st, lane)) break;
        st.cjLanes[n++] = lane;
    }
    st.cjCount = n;
    if (n > 0) st.mainLane = st.cjLanes[0];
}

function updateChordjackAge(st) {
    for (let lane = 0; lane < st.keymode; lane++) {
        if (hasLane(st, lane)) st.cjLaneAge[lane]++;
        else st.cjLaneAge[lane] = 0;
    }
}

function rowChordjack(st) {
    if (st.cjLeft > 0) {
        let emitted = false;
        for (let i = 0; i < st.cjCount; i++) if (addLane(st, st.cjLanes[i])) emitted = true;
        if (emitted) {
            st.mainLane = st.cjLanes[0];
            st.cjLeft--;
        } else {
            st.cjLeft = 0;
        }
        updateChordjackAge(st);
        return;
    }
    if (st.cjCooldown > 0) {
        st.cjCooldown--;
        const lane = nextStreamLane(st);
        if (addLane(st, lane)) st.mainLane = lane;
        updateChordjackAge(st);
        return;
    }
    const size = st.d < 0.3 ? 2 : st.d < 0.7 ? (random() < 0.5 ? 2 : 3) : 3;
    pickChordjack(st, Math.min(size, st.keymode));
    st.cjLeft = 1 + Math.round(st.d * 1.5);
    st.cjCooldown = st.d < 0.4 ? 2 : 1;
    st.cjLeft--;
    updateChordjackAge(st);
}

function rowTrill(st) {
    if (st.trillRest > 0) {
        st.trillRest--;
        st.allowEmpty = true;
        return;
    }
    if (st.trillRowsLeft <= 0) {
        pickTrillPair(st);
        st.trillRowsLeft = st.snap * (st.d < 0.35 ? 1 : st.d < 0.75 ? 2 : 3);
        st.trillToggle = random() < 0.5 ? 0 : 1;
        if (st.d < 0.3) st.trillRest = st.snap;
    }
    const lane = st.trillToggle ? st.trillA : st.trillB;
    st.trillToggle ^= 1;
    st.trillRowsLeft--;
    if (addLane(st, lane)) {
        st.mainLane = lane;
    } else {
        const alt = lane === st.trillA ? st.trillB : st.trillA;
        if (addLane(st, alt)) st.mainLane = alt;
    }
}

function rowBracket(st) {
    const onBeat = st.phraseRow % st.snap === 0;
    if (st.bracketMode === 0) {
        const l = st.bracketToggle ? st.bracketA2 : st.bracketA1;
        const r = st.bracketToggle ? st.bracketB2 : st.bracketB1;
        st.bracketToggle ^= 1;
        addLane(st, l);
        addLane(st, r);
        st.mainLane = l;
        if (onBeat && st.d > 0.75 && st.keymode % 2 === 1 && random() < 0.3) {
            addLane(st, st.leftCount);
        }
    } else {
        const played = st.bracketToggle ? 1 : 0;
        const a = st.bracketToggle ? st.bracketA1 : st.bracketB1;
        const b = st.bracketToggle ? st.bracketA2 : st.bracketB2;
        st.bracketToggle ^= 1;
        addLane(st, a);
        addLane(st, b);
        st.mainLane = a;
        if (onBeat && st.d > 0.6 && random() < 0.2 + 0.3 * st.d) {
            const extra = pickLaneInHand(st, 1 - played, a, b);
            if (extra >= 0) addLane(st, extra);
        }
    }
}

function rowAnchor(st) {
    const include = st.d >= 0.5 || st.phraseRow % 2 === 0 || random() < 0.6;
    if (include) addLane(st, st.anchorLane);
    let lane = nextStreamLane(st);
    if (lane === st.anchorLane) {
        lane = nextStreamLane(st);
    }
    if (lane >= 0 && lane !== st.anchorLane) {
        addLane(st, lane);
        st.mainLane = lane;
    }
    if (st.phraseRow % st.snap === 0 && st.d > 0.6 && random() < 0.35) {
        const extra = pickChordLane(st, st.mainLane, true, 0.2);
        if (extra >= 0) addLane(st, extra);
    }
}

function rowRandom(st) {
    const restChance = 0.28 * (1 - st.d);
    if (random() < restChance) {
        st.allowEmpty = true;
        return;
    }
    const onBeat = st.phraseRow % st.snap === 0;
    const downbeat = st.phraseRow % st.barRows === 0;
    let size = 1;
    if (onBeat && random() < 0.15 + 0.6 * st.d) size = 2;
    if (downbeat && st.d > 0.55 && random() < 0.35 + 0.4 * st.d) size = 3;
    if (downbeat && st.d > 0.9 && random() < 0.35) size = 4;
    if (size > st.keymode) size = st.keymode;
    const base = pickBalancedLane(st, st.lastLane, -1);
    if (base < 0) {
        st.allowEmpty = true;
        return;
    }
    addLane(st, base);
    st.mainLane = base;
    if (size > 1) addChord(st, base, size, 0.5);
}

function startLnHolds(st) {
    const holdBeats = 2 + ((random() * (2 + st.d * 3)) | 0);
    const holdRows = Math.max(1, Math.round(holdBeats * st.snap));
    const want = st.d < 0.35 ? 1 : random() < 0.35 + 0.4 * st.d ? 2 : 1;
    let n = 0;
    for (let i = 0; i < want && n < 2; i++) {
        const hand = i === 0 ? 0 : 1;
        const lane = pickLaneInHand(st, hand, n > 0 ? st.holdLanes[0] : -1, -1);
        if (lane >= 0) st.holdLanes[n++] = lane;
    }
    if (n === 0) {
        const lane = fallbackLane(st, -1);
        if (lane >= 0) st.holdLanes[n++] = lane;
    }
    st.holdCount = n;
    st.holdStartRow = st.row;
    st.holdUntilRow = st.row + holdRows;
    st.holdSteps = holdRows;
    st.isLongNote = true;
    for (let i = 0; i < n; i++) addLane(st, st.holdLanes[i]);
}

function rowLnHold(st) {
    if (st.holdCount === 0 || st.row >= st.holdUntilRow) startLnHolds(st);
    if (st.row === st.holdStartRow) return;
    let taps = st.d > 0.55 ? (random() < 0.55 ? 1 : 2) : random() < 0.45 ? 1 : 0;
    for (let i = 0; i < taps; i++) {
        const hand = random() < 0.5 ? 0 : 1;
        let lane = pickLaneInHand(st, hand, -1, -1);
        if (lane < 0) lane = pickBalancedLane(st, -1, -1);
        if (lane >= 0) addLane(st, lane);
    }
    if (st.count === 0) st.allowEmpty = true;
}

function rowLnStream(st) {
    const holdRows = Math.max(1, Math.round(st.snap / 2));
    st.holdSteps = holdRows;
    st.isLongNote = true;
    const lane = nextStreamLane(st);
    if (lane >= 0 && addLane(st, lane)) st.mainLane = lane;
    if (st.d > 0.55 && random() < 0.3) {
        const extra = pickLaneInHand(st, random() < 0.5 ? 0 : 1, lane, -1);
        if (extra >= 0) addLane(st, extra);
    }
    if (st.count === 0) {
        st.holdSteps = 0;
        st.isLongNote = false;
        st.allowEmpty = true;
    }
}

function rowLnRoll(st) {
    const holdRows = Math.max(2, Math.round(st.snap * 0.75));
    st.holdSteps = holdRows;
    st.isLongNote = true;
    const lane = nextStreamLane(st);
    if (lane >= 0 && addLane(st, lane)) st.mainLane = lane;
    if (st.count === 0) {
        st.holdSteps = 0;
        st.isLongNote = false;
        st.allowEmpty = true;
    }
}

function startInverseHold(st) {
    const hand = random() < 0.5 ? 0 : 1;
    let lane = pickLaneInHand(st, hand, -1, -1);
    if (lane < 0) lane = fallbackLane(st, -1);
    st.invHoldLane = lane;
    st.invHoldHand = lane >= 0 ? laneHand(st, lane) : 2;
    st.invHoldUntil = st.row + Math.max(1, st.phraseLen - 1);
    st.holdSteps = Math.max(1, st.phraseLen - 1);
    st.isLongNote = true;
    if (lane >= 0) {
        addLane(st, lane);
        st.mainLane = lane;
    } else {
        st.holdSteps = 0;
        st.isLongNote = false;
    }
}

function rowLnInverse(st) {
    if (st.invHoldLane < 0 || st.row >= st.invHoldUntil) {
        startInverseHold(st);
        return;
    }
    // Taps keep moving while one hand is pinned by the long note.
    let hand = st.invHoldHand === 0 ? 1 : 0;
    let lane = -1;
    if (random() < 0.85) lane = pickLaneInHand(st, hand, -1, -1);
    if (lane < 0) lane = pickBalancedLane(st, st.invHoldLane, -1);
    if (lane < 0) {
        st.allowEmpty = true;
        return;
    }
    if (addLane(st, lane)) st.mainLane = lane;
    else st.allowEmpty = true;
}

function generateRow() {
    const st = patternState;
    if (!st) return rowResult;

    if (st.phraseRow >= st.phraseLen) beginPhrase(st);
    st.currentType = st.type;

    st.count = 0;
    st.mainLane = -1;
    st.allowEmpty = false;
    st.holdSteps = 0;
    st.isLongNote = false;

    switch (st.type) {
        case "stream":
            rowStream(st);
            break;
        case "jumpstream":
            rowJumpstream(st);
            break;
        case "handstream":
            rowHandstream(st);
            break;
        case "chordstream":
            rowChordstream(st);
            break;
        case "jacks":
            rowJacks(st);
            break;
        case "chordjack":
            rowChordjack(st);
            break;
        case "trill":
            rowTrill(st);
            break;
        case "roll":
            rowRoll(st);
            break;
        case "bracket":
            rowBracket(st);
            break;
        case "anchor":
            rowAnchor(st);
            break;
        case "ln_hold":
            rowLnHold(st);
            break;
        case "ln_stream":
            rowLnStream(st);
            break;
        case "ln_roll":
            rowLnRoll(st);
            break;
        case "ln_inverse":
            rowLnInverse(st);
            break;
        case "random":
        default:
            rowRandom(st);
            break;
    }

    if (st.count === 0 && !st.allowEmpty) {
        const lane = fallbackLane(st, st.lastLane);
        if (lane >= 0) {
            addLane(st, lane);
            st.mainLane = lane;
        } else {
            st.allowEmpty = true;
        }
    }

    if (st.holdSteps > 0) {
        st.isLongNote = true;
        for (let i = 0; i < st.count; i++) {
            const lane = st.buf[i];
            const until = st.row + st.holdSteps;
            if (until > st.lnFree[lane]) st.lnFree[lane] = until;
        }
    }

    st.handRecent[0] *= 0.78;
    st.handRecent[1] *= 0.78;
    for (let i = 0; i < st.count; i++) {
        const h = laneHand(st, st.buf[i]);
        if (h === 0) st.handRecent[0] += 1;
        else if (h === 1) st.handRecent[1] += 1;
        else {
            st.handRecent[0] += 0.5;
            st.handRecent[1] += 0.5;
        }
    }

    st.prevCount = st.count;
    for (let i = 0; i < st.count; i++) st.prevLanes[i] = st.buf[i];
    if (st.mainLane < 0 && st.count > 0) st.mainLane = st.buf[0];
    if (st.mainLane >= 0) st.lastLane = st.mainLane;

    rowResult.lanes = st.buf;
    rowResult.count = st.count;
    rowResult.isLongNote = st.isLongNote;
    rowResult.type = st.type;
    rowResult.holdSteps = st.isLongNote ? st.holdSteps : 0;

    st.phraseRow++;
    st.row++;
    return rowResult;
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
        step: beat / settings.snap,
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