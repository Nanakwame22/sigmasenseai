// Type check that allows the errors the app already has, but no new ones.
//
// The app has a few hundred old TypeScript errors. Failing CI on all of them
// would make every run red, and ignoring them lets new ones in. So this
// compares the error count per file with scripts/type-baseline.json:
//   - a file with more errors than its baseline fails the check;
//   - a file with fewer passes, and you are told to lower the baseline.
//
//   node scripts/check-types.mjs            check
//   node scripts/check-types.mjs --update   write the current counts as baseline
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const BASELINE = new URL('./type-baseline.json', import.meta.url);

let output = '';
try {
  execFileSync('npx', ['tsc', '--noEmit', '-p', 'tsconfig.app.json'], { encoding: 'utf8', stdio: 'pipe' });
} catch (e) {
  output = `${e.stdout ?? ''}${e.stderr ?? ''}`;
}

const errors = output.split('\n').filter(l => /error TS\d+/.test(l));
const counts = {};
for (const line of errors) {
  const file = line.split('(')[0].trim();
  counts[file] = (counts[file] ?? 0) + 1;
}
const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));

if (process.argv.includes('--update')) {
  writeFileSync(BASELINE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`Baseline written: ${errors.length} errors in ${Object.keys(sorted).length} files.`);
  process.exit(0);
}

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
const worse = [];
const better = [];
for (const file of new Set([...Object.keys(baseline), ...Object.keys(sorted)])) {
  const now = sorted[file] ?? 0;
  const before = baseline[file] ?? 0;
  if (now > before) worse.push({ file, before, now });
  else if (now < before) better.push({ file, before, now });
}

const total = Object.values(baseline).reduce((a, b) => a + b, 0);
console.log(`TypeScript: ${errors.length} errors (baseline ${total}).`);

if (worse.length) {
  console.log('\nNew type errors:');
  for (const { file, before, now } of worse) {
    console.log(`  ${file}: ${before} → ${now}`);
    for (const line of errors.filter(l => l.startsWith(file))) console.log(`    ${line.slice(file.length)}`);
  }
  console.log('\nFix them, or if they are intended, run: node scripts/check-types.mjs --update');
  process.exit(1);
}
if (better.length) {
  console.log(`\n${better.length} file(s) have fewer errors than the baseline. Run "node scripts/check-types.mjs --update" to lock that in.`);
}
console.log('No new type errors.');
