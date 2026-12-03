#!/usr/bin/env node
// Pattern-generator tests. Run with: node pattern-tests.js
//
// The app is a single index.js with no build step, so the tests pull the
// generator and its validators straight out of that file and exercise them in
// a Node sandbox. They do not touch the DOM.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');

function slice(startText, endText) {
    const start = src.indexOf(startText);
    const end = src.indexOf(endText, start);
    if (start < 0 || end < 0) throw new Error('missing marker: ' + startText + ' / ' + endText);
    return src.slice(start, end);
}

const consts = slice('// Tap pattern types.', '// Judgement names');
const generator = slice('// 7. PATTERN GENERATOR', '// 8. JUDGEMENT');

const sandbox = new Function(
    'settings',
    'random',
    'let patternState = null;\n' +
    consts +
    '\n' + generator + '\n' +
    'return { createPatternState, beginPhrase, generateRow, patternContext, PATTERN_VALIDATORS, RICE_TYPES, typesFor, setPatternState: (s) => { patternState = s; } };'
);

const settings = {
    keymode: 6,
    bpm: 180,
    snap: 4,
    diff: 5,
    type: 'mixed',
    len: 0,
    speed: 24,
    cw: 34,
    skin: 'bar',
    hitpos: 440,
    od: 8,
    offset: 0,
    keys: null,
};

const api = sandbox(settings, Math.random);

const TYPES = ['stream', 'jumpstream', 'handstream', 'chordstream', 'jacks', 'chordjack', 'trill', 'roll', 'bracket', 'anchor'];
const KEYMODES = [4, 5, 6, 7, 10];
const SNAPS = [1, 2, 3, 4, 6, 8, 16];
const TRIALS = 200;

function makePhrase(type, keymode, snap, diff) {
    settings.keymode = keymode;
    settings.snap = snap;
    settings.diff = diff;
    settings.type = type;
    const st = api.createPatternState();
    api.beginPhrase(st);
    if (st.phraseRowCount > st.poolSize) throw new Error('phrase overflow: ' + type + ' ' + keymode + 'K snap' + snap);
    const rows = [];
    for (let i = 0; i < st.phraseRowCount; i++) rows.push({ lanes: st.phraseRows[i].lanes.slice() });
    return { type: st.type, rows, ctx: api.patternContext(st), st };
}

function describe(rows) {
    return rows.map((r) => (r.lanes.length ? r.lanes.join('') : '.')).join(' ');
}

let checks = 0;
let failures = 0;
const failed = new Map();

for (const keymode of KEYMODES) {
    for (const type of TYPES) {
        if (type === 'handstream' && keymode < 6) continue;
        if (!api.typesFor(keymode).some((t) => t[0] === type)) continue;
        for (const snap of SNAPS) {
            for (let diff = 1; diff <= 10; diff++) {
                for (let trial = 0; trial < TRIALS; trial++) {
                    const phrase = makePhrase(type, keymode, snap, diff);
                    const validate = api.PATTERN_VALIDATORS[type];
                    checks++;
                    if (!validate(phrase.rows, phrase.ctx)) {
                        failures++;
                        const key = type + ' ' + keymode + 'K snap' + snap + ' diff' + diff;
                        if (!failed.has(key)) failed.set(key, phrase);
                    }
                }
            }
        }
    }
}

// Mixed phrases must validate as whatever sub-pattern they picked.
for (const keymode of KEYMODES) {
    for (const snap of SNAPS) {
        for (let diff = 1; diff <= 10; diff++) {
            for (let trial = 0; trial < TRIALS; trial++) {
                const phrase = makePhrase('mixed', keymode, snap, diff);
                const validate = api.PATTERN_VALIDATORS[phrase.type];
                if (!validate || phrase.type === 'random') continue;
                checks++;
                if (!validate(phrase.rows, phrase.ctx)) {
                    failures++;
                    const key = 'mixed->' + phrase.type + ' ' + keymode + 'K snap' + snap + ' diff' + diff;
                    if (!failed.has(key)) failed.set(key, phrase);
                }
            }
        }
    }
}

if (failed.size === 0) {
    // End-to-end smoke test: generate rows through the same entry point as the
    // frame loop, including phrase changes, rests and every snap/difficulty.
    for (const keymode of KEYMODES) {
        for (const type of ['mixed', ...TYPES]) {
            if (type === 'handstream' && keymode < 6) continue;
            if (type !== 'mixed' && !api.typesFor(keymode).some((t) => t[0] === type)) continue;
            for (const snap of [1, 3, 4, 8, 16]) {
                for (const diff of [1, 5, 10]) {
                    settings.keymode = keymode;
                    settings.snap = snap;
                    settings.diff = diff;
                    settings.type = type;
                    const st = api.createPatternState();
                    api.setPatternState(st);
                    for (let i = 0; i < 100; i++) {
                        const row = api.generateRow();
                        checks++;
                        if (st.phraseRowCount > st.poolSize) {
                            console.log('FAIL phrase overflow for ' + type + ' ' + keymode + 'K snap' + snap);
                            process.exit(1);
                        }
                        if (row.count < 0 || row.count > keymode) {
                            console.log('FAIL row count ' + row.count + ' for ' + type + ' ' + keymode + 'K');
                            process.exit(1);
                        }
                        const seen = new Set();
                        for (let j = 0; j < row.count; j++) {
                            if (row.lanes[j] < 0 || row.lanes[j] >= keymode || seen.has(row.lanes[j])) {
                                console.log('FAIL bad lane in ' + type + ' ' + keymode + 'K');
                                process.exit(1);
                            }
                            seen.add(row.lanes[j]);
                        }
                        if (row.isLongNote || row.holdSteps) {
                            console.log('FAIL hold note emitted by ' + type);
                            process.exit(1);
                        }
                    }
                }
            }
        }
    }

    console.log('PASS  ' + checks + ' pattern checks validated (phrases + generated rows)');
    process.exit(0);
}

console.log('FAIL  ' + failures + '/' + checks + ' phrases invalid');
for (const [key, phrase] of failed) {
    console.log('\n' + key + '  (' + phrase.type + ')');
    console.log(describe(phrase.rows));
}
process.exit(1);
