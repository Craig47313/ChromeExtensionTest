// Runs the browser tests in this folder. See lib.js for what they need.
const fs = require('node:fs');
const path = require('node:path');

// Timecheck's planner tests schedule blocks from "now". Late in the evening those run past a block pinned at 11 PM or wrap past
// midnight, so the result depended on when the run started (CI, in UTC, failed at 21:45). Unless TZ is set, this process and the
// browser it launches (Playwright passes process.env on) run in a fixed-offset zone where it is late morning now: 11:00–11:59.
// Set TZ yourself to test another hour, e.g. TZ=Etc/GMT+5.
function lateMorningZone(utcHour) {
  const off = 11 - utcHour; // −12 … +11: every Etc/GMT zone in that range exists (their sign is reversed: Etc/GMT-7 is UTC+7)
  return off === 0 ? 'Etc/GMT' : off > 0 ? `Etc/GMT-${off}` : `Etc/GMT+${-off}`;
}
if (!process.env.TZ) process.env.TZ = lateMorningZone(new Date().getUTCHours());

(async () => {
  // Any number of name filters: `run.js calc draw` runs the files whose name contains "calc" or "draw". No filter runs everything.
  const filters = process.argv.slice(2);
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.e2e.js') && (!filters.length || filters.some((x) => f.includes(x)))).sort();
  if (!files.length) {
    console.log(`No test file matches: ${filters.join(', ')}`);
    process.exit(1);
  }
  let failed = 0;
  for (const f of files) {
    const t0 = Date.now();
    const tests = require(path.join(__dirname, f));
    for (const [name, fn] of Object.entries(tests)) {
      try {
        await fn();
        console.log(`ok   ${f} · ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      } catch (err) {
        failed++;
        console.log(`FAIL ${f} · ${name}\n     ${String(err.stack || err).split('\n').slice(0, 4).join('\n     ')}`);
      }
    }
  }
  console.log(failed ? `\n${failed} failed` : `\nall passed (${files.length} files: ${files.map((f) => f.replace('.e2e.js', '')).join(', ')})`);
  process.exit(failed ? 1 : 0);
})();
