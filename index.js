const $ = (id) => document.getElementById(id);
const rnd = Math.random;
const D = {
    keymode: 6,
    bpm: 180,
    snap: 4,
    diff: 5,
    type: "mixed",
    len: 0,
    speed: 24,
    cw: 34,
    skin: "bar",
    hitpos: 440,
    od: 8,
    offset: 0,
    keys: null,
};
const KD = {
    4: "dfjk",
    5: "df jk",
    6: "sdfjkl",
    7: "sdf jkl",
    8: "asdfjkl;",
    9: "asdf jkl;",
    10: "asdfvnjkl;",
};
let S = { ...D };
try {
    Object.assign(S, JSON.parse(localStorage.getItem("m6k") || "{}"));
} catch (e) { }
S.keymode = Math.max(4, Math.min(10, parseInt(S.keymode) || 6));
if (!(S.speed >= 5 && S.speed <= 40)) {
    S.speed = D.speed;
}
if (!(S.hitpos >= 240 && S.hitpos <= 480)) {
    S.hitpos = D.hitpos;
}
if (!(S.cw >= 15 && S.cw <= 80)) {
    S.cw = D.cw;
}
if (!(S.od >= 0 && S.od <= 10)) {
    S.od = D.od;
}
if (!Array.isArray(S.keys) || S.keys.length !== S.keymode) {
    S.keys = KD[S.keymode].split("");
}
const save = () => {
    try {
        localStorage.setItem("m6k", JSON.stringify(S));
    } catch (e) { }
};
const RICE = [
    ["mixed", "Mixed (switches)"],
    ["random", "Random"],
    ["stream", "Streams"],
    ["jumpstream", "Jumpstream"],
    ["handstream", "Handstream"],
    ["jacks", "Jacks"],
    ["chordjack", "Chordjacks"],
    ["trill", "Trills"],
    ["roll", "Rolls / stairs"],
    ["bracket", "Brackets"],
    ["anchor", "Anchor"],
];
const LNT = [
    ["ln_mixed", "LN mixed"],
    ["ln_hold", "LN holds"],
    ["ln_stream", "LN streams"],
    ["ln_roll", "LN rolls"],
];
const MIN = { handstream: 6, bracket: 6 };
const typesFor = (km) => [...RICE, ...LNT].filter((t) => !(MIN[t[0]] > km));
const SNAPS = [
    [0.5, "1/2"],
    [1, "1/4"],
    [1.5, "1/6"],
    [2, "1/8"],
    [3, "1/12"],
    [4, "1/16"],
    [6, "1/24"],
    [8, "1/32"],
];
const F = [
    ["Pattern", "keymode", "Key mode", "num", 4, 10],
    ["Pattern", "bpm", "Tempo (BPM)", "num", 40, 400],
    ["Pattern", "snap", "Note spacing", "num", 1, 64],
    ["Pattern", "diff", "Chord chance", "rng", 1, 10],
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
const HELP = {
    keymode: "How many lanes to play. Changing it resets the lane key bindings.",
    bpm: "Tempo in beats per minute.",
    snap: "How many notes fit in one beat. A soft click plays on every division, even if there is no note.",
    diff: "Higher values create more simultaneous notes and denser patterns.",
    type: "The kind of pattern the trainer generates.",
    len: "How long the run lasts. Set 0 for an endless run.",
    speed: "How fast notes travel down the playfield. This does not change BPM.",
    cw: "The visual width of each lane.",
    hitpos:
        "Vertical position of the receptors. Higher number puts them lower on screen.",
    skin: "Choose bars, circles, or arrows for the notes and receptors.",
    od: "Tightens the judgement windows as it goes up.",
    offset:
        "Your input timing adjustment. Use a positive value if you usually tap late.",
};
const NAMES = ["MAX", "300", "200", "100", "50", "Miss"];
const JC = ["#9ff0ff", "#ffe066", "#8fe05a", "#5aa8ff", "#c0a4ff", "#ff6070"];
const WT = [1, 1, 2 / 3, 1 / 3, 1 / 6, 0];
/* lazer: DifficultyRange(od, {22.4,19.4,13.9} ...), then floor(x)+0.5 (ManiaHitWindows.cs:12-17,154-159) */
const WR = [
    [22.4, 19.4, 13.9],
    [64, 49, 34],
    [97, 82, 67],
    [127, 112, 97],
    [151, 136, 121],
    [188, 173, 158],
];
let WINS = [0, 0, 0, 0, 0, 0];
function calcWins() {
    const o = S.od;
    WINS = WR.map(
        (r) =>
            Math.floor(
                o <= 5
                    ? r[0] + (o / 5) * (r[1] - r[0])
                    : r[1] + ((o - 5) / 5) * (r[2] - r[1]),
            ) + 0.5,
    );
}
calcWins();
let J = null;
let G = null;
let CAL = null;
let ac = null;
let rebind = -1;
let lastUI = 0;
let clkOff = 0;
let clkSample = 0;
let lastClock = -1e9;
let uiDirty = true;
let shownType = "";
let PPS = 0;
const L = { lw: 0, km: 6, tot: 0, fx: 0, hy: 0 };
const FONT = { judge: "", ms: "" };

/* ---------- settings UI ---------- */
const grp = {};
const toUI = (k, v) => (k === "snap" ? v * 4 : v);
const fromUI = (k, v) => (k === "snap" ? v / 4 : v);
function showV(k) {
    const v = $("v_" + k);
    if (v) {
        v.textContent = Math.round(11485 / S.speed) + " ms";
    }
    const n = $("n_" + k);
    if (n && document.activeElement !== n) {
        n.value = toUI(k, S[k]);
    }
    const r = $("i_" + k);
    if (r && r.type === "range") {
        r.value = S[k];
    }
}
F.forEach(([gr, k, l, t, a, b]) => {
    let fs = grp[gr];
    if (!fs) {
        fs = grp[gr] = document.createElement("fieldset");
        fs.innerHTML = "<legend>" + gr + "</legend>";
        $("ctl").appendChild(fs);
    }
    const d = document.createElement("div");
    d.className = "r";
    const opts = k === "type" ? typesFor(S.keymode) : a;
    const num = (cls) =>
        "<input id=n_" +
        k +
        " type=number class=" +
        cls +
        " min=" +
        a +
        " max=" +
        b +
        " step=1>";
    d.title = HELP[k];
    d.innerHTML =
        "<label title='" +
        HELP[k] +
        "'>" +
        l +
        "</label><div class=c title='" +
        HELP[k] +
        "'>" +
        (t === "sel"
            ? "<select id=i_" +
            k +
            ">" +
            opts
                .map((o) => "<option value='" + o[0] + "'>" + o[1] + "</option>")
                .join("") +
            "</select>"
            : t === "num"
                ? num("nf")
                : "<input id=i_" +
                k +
                " type=range min=" +
                a +
                " max=" +
                b +
                " step=1>" +
                num("nb") +
                (k === "speed" ? "<span id=v_speed></span>" : "")) +
        "</div>";
    fs.appendChild(d);
    const sl = $("i_" + k);
    const nb = $("n_" + k);
    const set = (v) => {
        S[k] = fromUI(k, v);
        showV(k);
        save();
        if (k === "od") {
            calcWins();
        }
        if (k === "cw" || k === "hitpos" || k === "speed" || k === "keymode") {
            layout();
        }
        k === "keymode" ? applyKm(true) : info();
    };
    if (t === "sel") {
        sl.value = S[k];
        sl.oninput = () => {
            S[k] = sl.value;
            save();
            info();
        };
        sl.onchange = () => sl.blur();
    }
    if (t === "rng") {
        sl.value = S[k];
        sl.oninput = () => set(+sl.value);
        sl.onchange = () => sl.blur();
    }
    if (nb) {
        nb.value = toUI(k, S[k]);
        nb.oninput = () => {
            const n = parseFloat(nb.value);
            if (!isNaN(n) && n >= a && n <= b) {
                set(n);
            }
        };
        nb.onchange = () => {
            const n = parseFloat(nb.value);
            set(isNaN(n) ? toUI(k, D[k]) : Math.max(a, Math.min(b, n)));
            nb.value = toUI(k, S[k]);
        };
        nb.onkeydown = (e) => {
            if (e.key === "Enter") {
                nb.blur();
            }
        };
    }
    showV(k);
});
$("jl").innerHTML = NAMES.map(
    (n, i) =>
        "<div class=row><span style='color:" +
        JC[i] +
        "'>" +
        n +
        "</span><b id=j" +
        i +
        ">0</b></div>",
).join("");
function info() { }
function drawKeys() {
    const e = $("keys");
    e.innerHTML = "";
    e.style.gridTemplateColumns = "repeat(" + S.keymode + ",1fr)";
    S.keys.forEach((k, i) => {
        const b = document.createElement("button");
        b.textContent = i === rebind ? "..." : k === " " ? "\u2423" : k;
        if (i === rebind) {
            b.className = "on";
        }
        b.onclick = () => {
            rebind = i;
            drawKeys();
        };
        e.appendChild(b);
    });
}
function applyKm(reset) {
    if (reset || S.keys.length !== S.keymode) {
        S.keys = KD[S.keymode].split("");
    }
    const sel = $("i_type");
    const o = typesFor(S.keymode);
    sel.innerHTML = o
        .map((x) => "<option value='" + x[0] + "'>" + x[1] + "</option>")
        .join("");
    if (!o.some((x) => x[0] === S.type)) {
        S.type = "mixed";
    }
    sel.value = S.type;
    document.title = S.keymode + "K Finger Trainer";
    drawKeys();
    info();
    save();
    layout();
    uiDirty = true;
    if (!CAL && (!J || J.over) && !(J && J.tot)) {
        idle();
    }
}

/* ---------- audio + smoothed clock ----------
   Song time is an estimate of the audio being heard, anchored to performance.now() and corrected
   from getOutputTimestamp() in ~1 ms steps (never jumps, never goes backwards). Rendering and
   judging read clock(); input handlers only convert their event.timeStamp. */
function audio() {
    if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        seedClock();
    }
    if (ac.state === "suspended") {
        ac.resume();
    }
    return ac;
}
function seedClock() {
    if (!ac) {
        return;
    }
    clkOff = ac.currentTime - performance.now() / 1000;
    clkSample = performance.now();
    lastClock = -1e9;
    try {
        const ts = ac.getOutputTimestamp && ac.getOutputTimestamp();
        if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
            clkOff = ts.contextTime - ts.performanceTime / 1000;
            clkSample = performance.now();
        }
    } catch (e) { }
}
function alignClock() {
    if (!ac) {
        return;
    }
    try {
        const ts = ac.getOutputTimestamp && ac.getOutputTimestamp();
        if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
            clkOff = ts.contextTime - ts.performanceTime / 1000;
            lastClock = -1e9;
            clkSample = performance.now();
        }
    } catch (e) { }
}
function sampleClock(pn) {
    if (!ac || pn - clkSample < 250) {
        return;
    }
    clkSample = pn;
    try {
        const ts = ac.getOutputTimestamp && ac.getOutputTimestamp();
        if (!ts || !(ts.contextTime > 0) || !(ts.performanceTime > 0)) {
            return;
        }
        const d = ts.contextTime - ts.performanceTime / 1000 - clkOff;
        clkOff += Math.max(-0.001, Math.min(0.001, d * 0.1));
    } catch (e) { }
}
function clock() {
    const n = performance.now() / 1000 + clkOff;
    if (n < lastClock) {
        return lastClock;
    }
    lastClock = n;
    return n;
}
function evTime(e) {
    let t = e.timeStamp;
    if (!t) {
        return clock();
    }
    if (t > 1e12) {
        t -= Date.now() - performance.now();
    }
    return t / 1000 + clkOff;
}
function divisionTick(t) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    const dur = 0.04;
    o.type = "sine";
    o.frequency.value = 600;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
}

/* ---------- pattern generator ---------- */
function pick(n, ex = []) {
    const p = [];
    for (let i = 0; i < S.keymode; i++) {
        if (!ex.includes(i)) {
            p.push(i);
        }
    }
    const o = [];
    while (o.length < n && p.length) {
        o.push(p.splice((rnd() * p.length) | 0, 1)[0]);
    }
    return o;
}
const pool = (l) => {
    const a = l.filter((t) => !/mixed/.test(t[0]) && !(MIN[t[0]] > S.keymode));
    return a[(rnd() * a.length) | 0][0];
};
function genRow() {
    const s = G;
    const km = S.keymode;
    const dc = (S.diff - 1) / 9;
    const cp = 0.5 * dc;
    const maxC = Math.min(km, 1 + Math.round(dc * 3));
    let type = S.type;
    if (type === "mixed") {
        if (--s.mix <= 0) {
            s.mix = 8 + ((rnd() * 10) | 0);
            s.mt = pool(RICE);
        }
        type = s.mt;
    } else if (type === "ln_mixed") {
        if (--s.lm <= 0) {
            s.lm = 8 + ((rnd() * 10) | 0);
            s.lt = pool(LNT);
        }
        type = s.lt;
    }
    const pv = s.prev || [];
    const ln = type.startsWith("ln_");
    let r;
    s.cur = type;
    s.alt ^= 1;
    const step = () => {
        const p0 = pv.length ? pv[0] : km >> 1;
        const c = [-2, -1, 1, 2].map((d) => p0 + d).filter((x) => x >= 0 && x < km);
        return [c[(rnd() * c.length) | 0]];
    };
    const roll = (k) => {
        if (s[k] == null || s[k] >= km) {
            s[k] = 0;
            s[k + "d"] = 1;
        }
        const o = [s[k]];
        let n = s[k] + s[k + "d"];
        if (n < 0 || n >= km) {
            s[k + "d"] *= -1;
            n = s[k] + s[k + "d"];
        }
        s[k] = Math.max(0, Math.min(km - 1, n));
        return o;
    };
    switch (type) {
        case "stream":
        case "ln_stream":
            r = step();
            break;
        case "jumpstream":
            r = s.alt && rnd() < 0.4 + 0.6 * dc ? pick(2, pv) : pick(1, pv);
            break;
        case "handstream":
            r =
                s.alt && rnd() < 0.4 + 0.6 * dc
                    ? pick(Math.min(3, km >> 1), pv)
                    : pick(1, pv);
            break;
        case "jacks":
            r =
                pv.length && rnd() < 0.75
                    ? pv.slice()
                    : pick(pv.length || 1 + (rnd() < cp ? 1 : 0));
            break;
        case "chordjack": {
            const z = Math.min(km, 2 + (rnd() < 0.2 + 0.5 * dc ? 1 : 0));
            r = pv.filter(() => rnd() < 0.6).slice(0, z);
            while (r.length < z) {
                r.push(...pick(1, r));
            }
            break;
        }
        case "trill": {
            if (s.tc-- <= 0 || s.a == null || s.a >= km || s.b >= km) {
                s.tc = 8 + ((rnd() * 8) | 0);
                [s.a, s.b] = pick(2);
            }
            r = [s.alt ? s.a : s.b];
            break;
        }
        case "roll":
            r = roll("p1");
            break;
        case "ln_roll":
            r = roll("p2");
            break;
        case "bracket": {
            const h = km >> 1;
            const b = (s.alt ? km - h : 0) + ((rnd() * (h - 1)) | 0);
            r = [b, b + 1];
            break;
        }
        case "anchor": {
            if (s.an == null || s.an >= km || rnd() < 0.02) {
                s.an = (rnd() * km) | 0;
            }
            r = s.alt ? [s.an] : pick(1, [s.an]);
            break;
        }
        case "ln_hold": {
            if (!s.lh || s.lh.some((x) => x >= km) || rnd() < 0.18) {
                s.lh = pick(1 + (rnd() < 0.25 + 0.45 * dc ? 1 : 0));
            }
            r = s.lh.slice();
            break;
        }
        default: {
            let z = 1;
            while (z < maxC && rnd() < cp) {
                z++;
            }
            r = pick(z, pv.length === 1 ? pv : []);
        }
    }
    if (
        !ln &&
        ![
            "jumpstream",
            "handstream",
            "chordjack",
            "jacks",
            "random",
            "bracket",
        ].includes(type) &&
        rnd() < cp &&
        r.length < maxC
    ) {
        r.push(...pick(1, r));
    }
    r = r.filter((x) => x >= 0 && x < km);
    if (!r.length) {
        r = pick(1);
    }
    s.prev = r;
    return { r, ln, type };
}

/* ---------- judgement ---------- */
function reg(i, ms) {
    J.c[i]++;
    J.sum += WT[i];
    J.tot++;
    if (i < 5) {
        J.combo++;
        J.max = Math.max(J.max, J.combo);
    } else {
        J.combo = 0;
    }
    if (ms != null) {
        J.en++;
        J.es += ms;
        J.eq += ms * ms;
        if (ms < 0) {
            J.ee++;
        }
    }
    J.last = { t: NAMES[i], ms, c: JC[i], at: performance.now() };
}
function press(i, when) {
    const now = when != null ? when : clock();
    if (CAL) {
        calTap(now);
        return;
    }
    if (!J || J.over) {
        return;
    }
    const t = now - S.offset / 1000;
    const W = WINS;
    let b = null;
    for (let k = J.head; k < J.notes.length; k++) {
        const n = J.notes[k];
        if (n.l !== i || n.d || n.hh) {
            continue;
        }
        if (n.t - t < W[5] / 1000 && t - n.t <= W[4] / 1000 && (!b || n.t < b.t)) {
            b = n;
        }
    }
    if (!b) {
        return;
    }
    const ms = (t - b.t) * 1000;
    if (ms < -W[4]) {
        reg(5, null);
        if (b.t2) {
            reg(5, null);
        }
        b.d = 2;
        J.live--;
        return;
    }
    let k = 0;
    while (k < 5 && Math.abs(ms) > W[k]) {
        k++;
    }
    reg(k, ms);
    if (b.t2) {
        b.hh = 1;
        b.hold = 1;
    } else {
        b.d = 1;
        J.live--;
    }
}
function release(i, when) {
    if (!J || J.over) {
        return;
    }
    const t = (when != null ? when : clock()) - S.offset / 1000;
    const W = WINS;
    for (let k = J.head; k < J.notes.length; k++) {
        const n = J.notes[k];
        if (n.l !== i || !n.hold) {
            continue;
        }
        n.hold = 0;
        n.d = 1;
        J.live--;
        const ms = (t - n.t2) * 1000;
        if (ms < -W[4] * 1.5) {
            reg(5, null);
        } else {
            let j = 0;
            while (j < 5 && Math.abs(ms) > W[j] * 1.5) {
                j++;
            }
            reg(j, ms);
        }
    }
}

/* ---------- session ---------- */
function card(title, html) {
    $("card").innerHTML =
        "<div class=ct>" + title + "</div><div class=cb>" + html + "</div>";
    $("ov").classList.remove("h");
    const b = $("go");
    if (b) {
        b.onclick = start;
    }
}
function idle() {
    card(
        S.keymode + "K Finger Trainer",
        "<p>Pick a tempo and pattern, then press Start or Enter.</p><button class='btn go' id=go>Start</button>",
    );
}
function start() {
    if (CAL) {
        calEnd();
    }
    audio();
    alignClock();
    const beat = 60 / S.bpm;
    const t0 = clock() + 0.4;
    G = { mix: 0, lm: 0, tc: 0, alt: 0, prev: null, cur: S.type };
    J = {
        t0,
        beat,
        step: beat / S.snap,
        ns: t0 + 4 * beat,
        gi: 0,
        mi: 0,
        notes: [],
        head: 0,
        live: 0,
        lnEnd: new Array(S.keymode).fill(-1),
        c: [0, 0, 0, 0, 0, 0],
        sum: 0,
        tot: 0,
        combo: 0,
        max: 0,
        en: 0,
        es: 0,
        eq: 0,
        ee: 0,
        over: false,
        gen: true,
        last: null,
    };
    $("ov").classList.add("h");
    J.timer = setInterval(() => {
        const nowS = clock();
        const lat = ac.currentTime - nowS;
        while (J.t0 + J.mi * J.step < nowS + 0.15) {
            const target = J.t0 + J.mi * J.step;
            divisionTick(Math.max(ac.currentTime, target + lat));
            J.mi++;
        }
    }, 25);
    uiDirty = true;
    updateLive();
}
function stop() {
    if (!J || J.over) {
        return;
    }
    J.over = true;
    clearInterval(J.timer);
    uiDirty = true;
    updateLive();
    const n = J.tot;
    const m = J.en ? J.es / J.en : 0;
    const ur = J.en ? Math.sqrt(Math.max(0, J.eq / J.en - m * m)) * 10 : 0;
    if (!n) {
        idle();
        return;
    }
    card(
        "Results",
        "<div class=st><span>Accuracy</span><b>" +
        ((J.sum / n) * 100).toFixed(2) +
        "%</b><span>Max combo</span><b>" +
        J.max +
        "</b>" +
        NAMES.map((x, i) => "<span>" + x + "</span><b>" + J.c[i] + "</b>").join(
            "",
        ) +
        "<span>Mean error</span><b>" +
        m.toFixed(1) +
        " ms</b><span>Early / late</span><b>" +
        J.ee +
        " / " +
        (J.en - J.ee) +
        "</b><span>Unstable rate</span><b>" +
        ur.toFixed(0) +
        "</b></div><button class='btn go' id=go>Play again</button>",
    );
}
const TX = {};
function txt(id, v) {
    if (TX[id] !== v) {
        TX[id] = v;
        $(id).textContent = v;
    }
}
function updateLive() {
    const j = J;
    const n = j ? j.tot : 0;
    txt("cb", j && !j.over && j.combo ? String(j.combo) : "-");
    txt("acc", (n ? (j.sum / n) * 100 : 100).toFixed(2) + "%");
    txt("nn", String(n));
    NAMES.forEach((_, i) => txt("j" + i, String(j ? j.c[i] : 0)));
    txt("mx", String(j ? j.max : 0));
    if (j && j.en) {
        const m = j.es / j.en;
        txt("mn", m.toFixed(1) + " ms");
        txt("el", j.ee + " / " + (j.en - j.ee));
        txt("ur", (Math.sqrt(Math.max(0, j.eq / j.en - m * m)) * 10).toFixed(0));
    } else {
        txt("mn", "-");
        txt("el", "-");
        txt("ur", "-");
    }
    const jt = $("jt");
    if (j && !j.over && j.last && performance.now() - j.last.at < 500) {
        const s =
            j.last.t +
            (j.last.ms != null
                ? " " + (j.last.ms > 0 ? "+" : "") + j.last.ms.toFixed(0) + "ms"
                : "");
        txt("jt", s);
        if (TX.jtc !== j.last.c) {
            TX.jtc = j.last.c;
            jt.style.color = j.last.c;
        }
    } else {
        txt("jt", "");
    }
    txt("pt", j && !j.over ? G.cur : "-");
}

/* ---------- calibration ---------- */
function calStart() {
    if (J && !J.over) {
        stop();
    }
    audio();
    alignClock();
    CAL = { t0: clock() + 0.5, beat: 0.6, mb: 0, taps: [], n: 16 };
    CAL.timer = setInterval(() => {
        if (!CAL) {
            return;
        }
        const nowS = clock();
        const lat = ac.currentTime - nowS;
        while (CAL.mb < CAL.n + 2 && CAL.t0 + CAL.mb * CAL.beat < nowS + 0.15) {
            const target = CAL.t0 + CAL.mb * CAL.beat;
            divisionTick(Math.max(ac.currentTime, target + lat));
            CAL.mb++;
        }
    }, 25);
    card(
        "Calibrating",
        "<p>Tap any lane key, Space or click along with the clicks. <b id=cn>0</b> / 16</p><button class=btn id=cx>Cancel</button>",
    );
    $("cx").onclick = calEnd;
}
function calEnd() {
    if (!CAL) {
        return;
    }
    clearInterval(CAL.timer);
    CAL = null;
    idle();
}
function calTap(now) {
    const k = Math.round((now - CAL.t0) / CAL.beat);
    if (k < 0) {
        return;
    }
    CAL.taps.push((now - (CAL.t0 + k * CAL.beat)) * 1000);
    $("cn").textContent = CAL.taps.length;
    if (CAL.taps.length >= CAL.n) {
        const t = CAL.taps.slice(4).sort((a, b) => a - b);
        S.offset = Math.round(t[t.length >> 1]);
        save();
        $("n_offset").value = S.offset;
        calEnd();
        card(
            "Calibrated",
            "<p>Input offset set to " +
            S.offset +
            " ms. Positive means you tap after the click. Run again or fine-tune it in Audio.</p><button class='btn go' id=go>Start</button>",
        );
    }
}

/* ---------- input ---------- */
$("go2").onclick = () => {
    J && !J.over ? stop() : start();
};
$("cal").onclick = calStart;

addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" && e.target.type === "number") {
        if (e.key !== "Escape") {
            return;
        }
    }
    if (rebind >= 0) {
        e.preventDefault();
        const k = e.key.toLowerCase();
        if (e.key !== "Escape" && k.length === 1 && !S.keys.includes(k)) {
            S.keys[rebind] = k;
        }
        rebind = -1;
        save();
        drawKeys();
        return;
    }
    if (e.key === "Escape") {
        CAL ? calEnd() : stop();
        return;
    }
    if (CAL && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        calTap(evTime(e));
        return;
    }
    const i = S.keys.indexOf(e.key.toLowerCase());
    if (i >= 0) {
        e.preventDefault();
        if (!e.repeat) {
            press(i, evTime(e));
        }
        return;
    }
    if (e.key === "Enter" && (!J || J.over) && e.target.tagName !== "BUTTON") {
        e.preventDefault();
        start();
    }
});
addEventListener("keyup", (e) => {
    const i = S.keys.indexOf(e.key.toLowerCase());
    if (i >= 0) {
        e.preventDefault();
        release(i, evTime(e));
    }
});
const ptr = new Map();
const cv = $("cv");
const g = cv.getContext("2d");
cv.addEventListener("pointerdown", (e) => {
    if (CAL) {
        e.preventDefault();
        audio();
        calTap(evTime(e));
        return;
    }
    if (!L.lw) {
        return;
    }
    const i = Math.floor((e.offsetX - L.fx) / L.lw);
    if (i >= 0 && i < S.keymode) {
        e.preventDefault();
        ptr.set(e.pointerId, i);
        cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
        press(i, evTime(e));
    }
});
const pu = (e) => {
    const i = ptr.get(e.pointerId);
    if (i != null) {
        ptr.delete(e.pointerId);
        release(i, evTime(e));
    }
};
cv.addEventListener("pointerup", pu);
cv.addEventListener("pointercancel", pu);

/* ---------- rendering (osu!mania style) ---------- */
let W = 0;
let H = 0;
let dpr = 1;
function resize() {
    dpr = devicePixelRatio || 1;
    const b = cv.parentNode.getBoundingClientRect();
    W = b.width;
    H = b.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
}
/* One layout object and one gradient/font cache, rebuilt only on resize or setting change. */
function layout() {
    if (!W || !H) {
        return;
    }
    const km = S.keymode;
    const lw = Math.min((S.cw * H) / 480, (W - 8) / km);
    const sc = H / 480;
    L.km = km;
    L.lw = lw;
    L.tot = lw * km;
    L.fx = (W - lw * km) / 2;
    L.hy = (H * S.hitpos) / 480;
    /* lazer: 11485/speed ms covers 643.2 units in 768 space = 402 units in our 480 space */
    PPS = (H * S.speed * (402 / 480)) / 11.485;
    FONT.judge = "700 " + Math.round(20 * sc) + "px system-ui,sans-serif";
    FONT.ms = Math.max(11, Math.round(12 * sc)) + "px system-ui,sans-serif";
    uiDirty = true;
}
new ResizeObserver(resize).observe(cv.parentNode);
resize();
function LC(i, km) {
    const m = Math.min(i, km - 1 - i);
    return km % 2 && i === km >> 1 ? "#ffd34a" : m % 2 ? "#4aa8ff" : "#e8ecf8";
}
function ANG(i, km) {
    return [Math.PI, Math.PI / 2, -Math.PI / 2, 0][i % 4];
}
/* yb = bottom edge. mode 0 note, 1 static receptor */
function shape(x, yb, i, lw, mode, al) {
    const c = LC(i, S.keymode);
    const sc = H / 480;
    g.save();
    g.globalAlpha = al;
    g.lineWidth = Math.max(1, 2 * sc);
    g.beginPath();
    if (S.skin === "circle") {
        const r = lw * 0.46;
        const cy = yb - r;
        g.arc(x, cy, r, 0, Math.PI * 2);
        if (mode === 1) {
            g.strokeStyle = "#fff";
            g.lineWidth = Math.max(1, lw * 0.025);
            g.stroke();
        } else {
            g.fillStyle = "#aeb2b5";
            g.fill();
            g.strokeStyle = "#f5f6f7";
            g.lineWidth = Math.max(1, lw * 0.025);
            g.stroke();
        }
    } else if (S.skin === "bar") {
        if (mode === 1) {
            g.fillStyle = "#e8f8ff";
            g.fillRect(
                x - lw / 2,
                yb - Math.max(2 * sc, lw * 0.05),
                lw,
                Math.max(2 * sc, lw * 0.05),
            );
        } else {
            const h = Math.max(8 * sc, lw * 0.5);
            g.rect(x - lw / 2, yb - h, lw, h);
            g.fillStyle = c;
            g.fill();
        }
    } else {
        const s = lw * 0.46;
        g.translate(x, yb - s * 0.98);
        g.rotate(ANG(i, S.keymode));
        g.moveTo(0, -s * 1.05);
        g.lineTo(s * 0.95, s * 0.1);
        g.lineTo(s * 0.4, s * 0.1);
        g.lineTo(s * 0.4, s * 0.92);
        g.lineTo(-s * 0.4, s * 0.92);
        g.lineTo(-s * 0.4, s * 0.1);
        g.lineTo(-s * 0.95, s * 0.1);
        g.closePath();
        if (mode === 1) {
            g.strokeStyle = "#f4f5f7";
            g.lineWidth = Math.max(1, 2 * sc);
            g.stroke();
        } else {
            g.fillStyle = c;
            g.fill();
            g.strokeStyle = "rgba(0,0,0,.75)";
            g.lineWidth = Math.max(1, 2 * sc);
            g.stroke();
        }
    }
    g.restore();
}
function frame() {
    requestAnimationFrame(frame);
    const pn = performance.now();
    sampleClock(pn);
    const now = clock();
    const lw = L.lw;
    const km = L.km;
    const tot = L.tot;
    const fx = L.fx;
    const hy = L.hy;
    const pps = PPS;
    if (G && G.cur !== shownType) {
        shownType = G.cur;
        uiDirty = true;
    }
    if (J && !J.over) {
        const W5 = WINS;
        const look = H / pps + 0.3;
        while (J.gen && J.ns + J.gi * J.step < now + look) {
            const t = J.ns + J.gi * J.step;
            if (S.len && t - J.ns > S.len) {
                J.gen = false;
                break;
            }
            const { r, ln, type } = genRow();
            const k =
                type === "ln_hold"
                    ? 2 + ((rnd() * 3) | 0) + Math.round((S.diff - 1) / 3)
                    : 2;
            const t2 = t + k * J.step - Math.min(J.step * 0.5, 0.05);
            for (const l of r) {
                if (J.lnEnd[l] <= t - 0.001) {
                    J.notes.push(ln ? { l, t, t2, d: 0 } : { l, t, d: 0 });
                    J.lnEnd[l] = ln ? t2 : -1;
                    J.live++;
                }
            }
            J.gi++;
        }
        const t = now - S.offset / 1000;
        for (let k = J.head; k < J.notes.length; k++) {
            const n = J.notes[k];
            if (n.d) {
                continue;
            }
            if (!n.hh) {
                if (t > n.t + W5[4] / 1000) {
                    n.d = 2;
                    J.live--;
                    reg(5, null);
                    if (n.t2) {
                        reg(5, null);
                    }
                }
            } else if (n.hold && t > n.t2 + (W5[4] * 1.5) / 1000) {
                n.hold = 0;
                n.d = 1;
                J.live--;
                reg(5, null);
            }
        }
        while (
            J.head < J.notes.length &&
            J.notes[J.head].d &&
            (J.notes[J.head].t2 || J.notes[J.head].t) < now - 1
        ) {
            J.head++;
        }
        if (J.head > 1024) {
            J.notes.copyWithin(0, J.head);
            J.notes.length -= J.head;
            J.head = 0;
        }
        if (!J.gen && J.live <= 0) {
            stop();
        }
    }
    if (pn - lastUI > 100 && (uiDirty || (J && J.last && pn - J.last.at < 600))) {
        lastUI = pn;
        uiDirty = false;
        updateLive();
    }
    g.fillStyle = "#040509";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#000";
    g.fillRect(fx, 0, tot, H);
    g.fillStyle = "#262938";
    g.fillRect(fx - 2, 0, 2, H);
    g.fillRect(fx + tot, 0, 2, H);
    g.fillStyle = "rgba(255,255,255,.06)";
    for (let i = 1; i < km; i++) {
        g.fillRect(fx + i * lw, 0, 1, H);
    }
    for (let i = 0; i < km; i++) {
        shape(fx + i * lw + lw / 2, hy, i, lw, 1, 1);
    }
    if (J && !J.over) {
        for (let k = J.head; k < J.notes.length; k++) {
            const n = J.notes[k];
            if (n.d === 1) {
                continue;
            }
            const x = fx + n.l * lw + lw / 2;
            const a = n.d === 2 ? 0.25 : 1;
            if (n.t2) {
                const yt = hy - (n.t2 - now) * pps;
                const yh = n.hold ? hy : hy - (n.t - now) * pps;
                if (Math.max(yt, yh) < -60 || Math.min(yt, yh) > H + 60) {
                    continue;
                }
                const bw =
                    lw * (S.skin === "bar" ? 1 : S.skin === "circle" ? 0.58 : 0.56);
                const bh = Math.max(0, yh - yt);
                if (S.skin === "circle") {
                    g.beginPath();
                    if (g.roundRect) {
                        g.roundRect(x - bw / 2, yt, bw, bh, bw / 2);
                    } else {
                        g.rect(x - bw / 2, yt, bw, bh);
                    }
                    g.fillStyle = "#85898c";
                    g.globalAlpha = a * 0.9;
                    g.fill();
                    g.strokeStyle = "#f5f6f7";
                    g.lineWidth = Math.max(1, lw * 0.025);
                    g.globalAlpha = a * 0.75;
                    g.stroke();
                } else {
                    g.fillStyle = LC(n.l, km);
                    g.globalAlpha = a * (S.skin === "bar" ? 0.95 : 0.5);
                    g.fillRect(x - bw / 2, yt, bw, bh);
                }
                g.globalAlpha = 1;
                shape(x, yt, n.l, lw, 0, a * 0.55);
                shape(x, yh, n.l, lw, 0, a);
            } else {
                const y = hy - (n.t - now) * pps;
                if (y < -60 || y > H + 60) {
                    continue;
                }
                shape(x, y, n.l, lw, 0, a);
            }
        }
        if (J.last && pn - J.last.at < 500) {
            const f = 1 - (pn - J.last.at) / 500;
            g.textAlign = "center";
            g.fillStyle = J.last.c;
            g.globalAlpha = f;
            g.font = FONT.judge;
            g.fillText(J.last.t, W / 2, H * 0.35);
            if (J.last.ms != null) {
                g.font = FONT.ms;
                g.fillText(
                    (J.last.ms > 0 ? "+" : "") + J.last.ms.toFixed(0) + " ms",
                    W / 2,
                    H * 0.35 + (18 * H) / 480,
                );
            }
            g.globalAlpha = 1;
        }
    }
}
applyKm(false);
frame();
