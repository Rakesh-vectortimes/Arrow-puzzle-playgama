import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipReader } from './zip-read.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outZip = path.resolve(root, '..', 'Arrow-Escape.zip');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('dist/index.html missing. Run npm run build first.');
    process.exit(1);
}

if (fs.existsSync(outZip)) {
    fs.unlinkSync(outZip);
}

// Pass dist children explicitly so entries are `index.html`, not `./index.html`.
// (A bare `*` is not expanded by execFileSync without a shell.)
const children = fs.readdirSync(dist);
if (!children.length) {
    console.error('dist/ is empty.');
    process.exit(1);
}

// bsdtar on Windows writes forward-slash zip entries. Compress-Archive does not.
execFileSync('tar', ['-a', '-c', '-f', outZip, '-C', dist, ...children], { stdio: 'inherit' });

const entries = ZipReader.list(outZip);
const badSlash = entries.filter((name) => name.includes('\\'));
const dotted = entries.filter((name) => name === '.' || name.startsWith('./'));
const hasIndex = entries.includes('index.html');

if (badSlash.length) {
    console.error(`Zip has ${badSlash.length} backslash path(s). First: ${badSlash[0]}`);
    process.exit(1);
}

if (dotted.length) {
    console.error(`Zip has ${dotted.length} ./ prefixed entr(y/ies). First: ${dotted[0]}`);
    process.exit(1);
}

if (!hasIndex) {
    console.error('index.html is not at the zip root.');
    process.exit(1);
}

const sample = entries
    .filter((name) => /^(assets\/|levels\/|sfx\/|index\.html|playgama)/.test(name))
    .slice(0, 25);

const sizeMB = fs.statSync(outZip).size / (1024 * 1024);
console.log(`zip=${outZip}`);
console.log(`entries=${entries.length}`);
console.log(`sizeMB=${sizeMB.toFixed(1)}`);
console.log('sample:');
for (const name of sample) console.log(`  ${name}`);
if (sizeMB >= 10) {
    console.error(`Zip is ${sizeMB.toFixed(1)} MB; must be under 10 MB.`);
    process.exit(1);
}
console.log('OK: forward-slash paths, no ./ prefix, index.html at root, under 10 MB');
