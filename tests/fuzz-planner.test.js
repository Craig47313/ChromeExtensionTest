// A seeded fuzz of Timecheck's text parsers and backup reader: whatever is typed or imported, they return a result
// (possibly "invalid") and never throw. (Ad hoc runs found nothing; this keeps it that way.)
const test = require('node:test');
const assert = require('node:assert');
require('../timecheck/lib/planner.js');
const P = globalThis.InkPlan;

let seed = 99;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const WORDS = ['A', 'B', 'C', 'D', '8:30', '9:15', '10', '-', '–', 'lunch', 'Free', 'x', ':', '\n', ',', ' ', '12:60', '25:00', 'http://', 'https://youtube.com/watch?v=abcdefg', '..', '%', '[]', '{}', '"', 'null', '0', '-1', '1e9', 'NaN'];
const gen = () => {
  let s = '';
  for (let i = 0, n = 1 + Math.floor(rnd() * 12); i < n; i++) s += pick(WORDS);
  return s;
};

const FNS = {
  parseSchedule: P.parseSchedule,
  parseAllow: P.parseAllow,
  parseBackup: P.parseBackup,
  expandRange: (s) => P.expandRange(s, s),
  domainOf: P.domainOf,
  actKey: P.actKey,
  validCode: P.validCode,
  dateRanges: (s) => P.dateRanges([s]),
  fromKey: P.fromKey,
  minutesOfDay: P.minutesOfDay,
};

for (const [name, fn] of Object.entries(FNS)) {
  test(`${name} never throws on random text`, () => {
    for (let i = 0; i < 2000; i++) {
      const s = gen();
      assert.doesNotThrow(() => fn(s), `${name}(${JSON.stringify(s)})`);
    }
  });
}

test('parseBackup never throws on JSON-shaped junk', () => {
  const VALUES = [null, 0, 'x', [], {}, [1, 2], { a: 1 }, { 'pl:tasks': 'x' }, { 'pl:tasks': [null, {}, 3] }];
  for (let i = 0; i < 2000; i++) {
    const o = {};
    for (const k of ['app', 'version', 'data', 'tasks', 'settings', 'exported', 'pl:tasks', 'pl:settings']) if (rnd() < 0.5) o[k] = pick(VALUES);
    const text = JSON.stringify(o);
    assert.doesNotThrow(() => P.parseBackup(text), text);
  }
});
