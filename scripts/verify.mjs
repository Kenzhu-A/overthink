// Runs every check at once, one process per part. Usage: npm run verify [levels|ai|rules]
import { spawn } from 'node:child_process';

const CLIMB_PARTS = 4;
const levels = [
  ['verify-levels.ts', 'floors'],
  ['verify-levels.ts', 'worry'],
  ...Array.from({ length: CLIMB_PARTS }, (_, i) => ['verify-levels.ts', 'climbs', `${i}/${CLIMB_PARTS}`]),
];
const ai = [['verify-ai.ts']];
const rules = [['verify-rules.ts']];
const only = process.argv[2];
const jobs = only === 'levels' ? levels : only === 'ai' ? ai : only === 'rules' ? rules : [...rules, ...ai, ...levels];

const run = ([script, ...args]) => new Promise((resolve) => {
  let output = '';
  const child = spawn('npx', ['vite-node', `scripts/${script}`, ...args], { shell: process.platform === 'win32' });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
  child.on('close', (code) => { console.log(`--- ${script} ${args.join(' ')}\n${output}`); resolve(code === 0); });
});

const passed = await Promise.all(jobs.map(run));
if (passed.includes(false)) process.exitCode = 1;
