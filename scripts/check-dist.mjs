import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

function fail(message) {
    console.error(`DIST CHECK FAIL: ${message}`);
    process.exit(1);
}

if (!fs.existsSync(path.join(dist, 'index.html'))) fail('dist/index.html missing');

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
if (/type=["']module["']/i.test(html)) fail('type=module still present');
if (/crossorigin/i.test(html)) fail('crossorigin still present');
if (/modulepreload/i.test(html)) fail('modulepreload still present');
if (/bridge\.playgama\.com/i.test(html)) fail('CDN bridge tag present');
if (!html.includes('src="./playgama-bridge.js"')) fail('local playgama-bridge.js tag missing');
if (!/bridge\.initialize\s*\(/.test(html)) fail('inline bridge.initialize missing');
if (!/sendMessage\s*\(\s*['"]game_ready['"]\s*\)/.test(html)) fail('inline game_ready missing');
if (/createElement\s*\(\s*['"]script['"]\s*\)/.test(html) && /assets\/index-/.test(html) === false) {
    /* absolute loader ok if present, but we want classic relative tag */
}
if (!/<script\s+src="\.\/assets\/index-[^"]+\.js"><\/script>/.test(html)) {
    fail('classic ./assets/index-*.js tag missing');
}

const configPath = path.join(dist, 'playgama-bridge-config.json');
if (!fs.existsSync(configPath)) fail('playgama-bridge-config.json missing');
if (!fs.existsSync(path.join(dist, 'playgama-bridge.js'))) fail('playgama-bridge.js missing');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
if (config.forciblySetPlatformId !== undefined) fail('forciblySetPlatformId must not be set');
if (config.sendAnalyticsEvents === false) fail('sendAnalyticsEvents:false is not allowed');

const absRefs = [...html.matchAll(/(?:src|href)=["'](\/[^"']+)["']/gi)].map((m) => m[1]);
if (absRefs.length) fail(`absolute path refs: ${absRefs.join(', ')}`);

const relRefs = [...html.matchAll(/(?:src|href)=["'](\.\/[^"']+)["']/gi)].map((m) => m[1]);
for (const ref of relRefs) {
    const target = path.join(dist, ref.replace(/^\.\//, ''));
    if (!fs.existsSync(target)) fail(`missing referenced file ${ref}`);
}

const forbidden = /admob|console\.debug\s*\(|play\.google\.com|apps\.apple\.com|more games/i;
for (const file of walk(dist)) {
    if (!/\.(js|html|css|json|txt)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (forbidden.test(text) && !file.includes('playgama-bridge.js')) {
        fail(`forbidden content in ${path.relative(dist, file)}`);
    }
}

console.log('DIST CHECK OK');

function walk(dir) {
    const out = [];
    for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) out.push(...walk(full));
        else out.push(full);
    }
    return out;
}
