import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];

function run(label, command, args) {
    console.log(`\n=== ${label} ===`);
    const started = Date.now();
    const result = spawnSync(command, args, {
        cwd: root,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: process.env,
    });
    const ok = result.status === 0;
    results.push({ label, ok, ms: Date.now() - started });
    if (!ok) {
        printSummary();
        process.exit(result.status || 1);
    }
}

function printSummary() {
    console.log('\n=== VERIFY SUMMARY ===');
    for (const row of results) {
        console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.label}  (${row.ms}ms)`);
    }
}

// Fresh nested serve tree for Playwright baseURL /game/
const e2eRoot = path.join(root, 'dist-e2e');
fs.rmSync(e2eRoot, { recursive: true, force: true });
fs.mkdirSync(path.join(e2eRoot, 'game'), { recursive: true });

run('build', 'npm', ['run', 'build']);
run('unit', 'npx', ['vitest', 'run']);
run('dist-check', 'node', ['scripts/check-dist.mjs']);

for (const name of fs.readdirSync(path.join(root, 'dist'))) {
    fs.cpSync(path.join(root, 'dist', name), path.join(e2eRoot, 'game', name), { recursive: true });
}

run('e2e', 'npx', ['playwright', 'test']);
run('zip', 'npm', ['run', 'zip']);

const zip = path.resolve(root, '..', 'Arrow-Escape.zip');
const sizeMB = (fs.statSync(zip).size / (1024 * 1024)).toFixed(1);
printSummary();
console.log(`zip=${zip}`);
console.log(`sizeMB=${sizeMB}`);
console.log(`screens=${path.join(root, 'test-results', 'screens')}`);
