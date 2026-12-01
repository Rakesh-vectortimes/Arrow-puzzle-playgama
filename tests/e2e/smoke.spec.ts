import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const VIEWPORTS = [
    { name: '360x640', width: 360, height: 640 },
    { name: '390x844', width: 390, height: 844 },
    { name: '768x1024', width: 768, height: 1024 },
    { name: '844x390', width: 844, height: 390 },
    { name: '1920x1080', width: 1920, height: 1080 },
] as const;

const screensDir = path.resolve('test-results/screens');

async function collectOwnErrors(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('console', (msg: ConsoleMessage) => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        if (/cloudflare|turnstile|casalemedia|smilewanted|attribution-reporting|browsing-topics/i.test(text)) return;
        if (/setMask is not supported/i.test(text)) errors.push(text);
        if (/Failed to load resource/i.test(text) && /\/game\//i.test(text)) errors.push(text);
        if (/TypeError|ReferenceError/i.test(text)) errors.push(text);
    });
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('requestfailed', (req) => {
        const url = req.url();
        if (url.includes('/game/') && !url.includes('playgama.com/cdn')) {
            errors.push(`requestfailed ${url}`);
        }
    });
    return errors;
}

async function waitReady(page: Page): Promise<void> {
    // Bridge init (≤3s) + progress hydrate (≤2.5s) can delay StartGame past 5s.
    await page.waitForFunction(() => window.__gameReadySent === true && !!window.__AE?.game, null, {
        timeout: 20_000,
    });
    await expect(page.locator('canvas')).toBeVisible();
}

async function waitBoard(page: Page, levelId = 1): Promise<void> {
    await page.evaluate((id) => window.__AE!.startPlay(id), levelId);
    await page.waitForFunction(() => {
        const board = window.__AE?.playBoard?.();
        return !!board && board.state === 'playing' && board.remainingLines > 0;
    }, null, { timeout: 8000 });
}

test.describe('Playgama smoke', () => {
    test('loads with game_ready once and no setMask warning', async ({ page }) => {
        const errors = await collectOwnErrors(page);
        const readyLogs: string[] = [];
        page.on('console', (msg) => {
            if (msg.text().includes('[bridge] game_ready sent')) readyLogs.push(msg.text());
        });
        await page.goto('/game/');
        await waitReady(page);
        expect(readyLogs.length).toBe(1);
        expect(errors.filter((e) => /setMask/i.test(e))).toEqual([]);
    });

    test('sandbox query and blocked CDN still boot', async ({ page, context }) => {
        await context.route('**://bridge.playgama.com/**', (route) => route.abort());
        const errors = await collectOwnErrors(page);
        await page.goto('/game/?platform_id=playgama_sandbox&debug=true');
        await waitReady(page);
        expect(errors.filter((e) => /setMask|TypeError/i.test(e))).toEqual([]);
    });

    test('survives localStorage throws', async ({ page }) => {
        await page.addInitScript(() => {
            const boom = () => {
                throw new Error('blocked storage');
            };
            Object.defineProperty(window, 'localStorage', {
                configurable: true,
                value: {
                    getItem: boom,
                    setItem: boom,
                    removeItem: boom,
                    clear: boom,
                    key: boom,
                    length: 0,
                },
            });
        });
        await page.goto('/game/');
        await waitReady(page);
    });

    test('boots inside a sandboxed iframe', async ({ page }) => {
        await page.setContent(`<!doctype html><iframe id="g" sandbox="allow-scripts allow-same-origin"
            src="http://127.0.0.1:4177/game/" style="width:390px;height:844px;border:0"></iframe>`);
        const frame = page.frameLocator('#g');
        await expect.poll(async () => frame.locator('canvas').count(), { timeout: 8000 }).toBeGreaterThan(0);
    });

    for (const vp of VIEWPORTS) {
        test(`viewport ${vp.name}`, async ({ page }) => {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            const errors = await collectOwnErrors(page);
            await page.goto('/game/');
            await waitReady(page);
            fs.mkdirSync(screensDir, { recursive: true });
            await page.screenshot({ path: path.join(screensDir, `home-${vp.name}.png`), fullPage: true });

            await page.evaluate(() => window.__AE!.startLevels());
            await page.waitForTimeout(400);
            await page.screenshot({ path: path.join(screensDir, `levels-${vp.name}.png`), fullPage: true });

            await waitBoard(page, 1);
            await page.waitForTimeout(300);
            await page.screenshot({ path: path.join(screensDir, `play-${vp.name}.png`), fullPage: true });

            expect(errors.filter((e) => /setMask/i.test(e))).toEqual([]);
            const box = await page.locator('canvas').boundingBox();
            expect(box?.width).toBeGreaterThan(100);
            expect(box?.height).toBeGreaterThan(100);
        });
    }
});

test.describe('gameplay', () => {
    test('solver clears level 1; hint/undo/restart; hearts on block', async ({ page }) => {
        await page.goto('/game/');
        await waitReady(page);
        await waitBoard(page, 1);

        const hintOk = await page.evaluate(() => {
            const board = window.__AE!.playBoard()!;
            return board.showHint();
        });
        expect(hintOk).toBe(true);

        await page.evaluate(() => {
            const board = window.__AE!.playBoard()!;
            const first = board.lines.find((line) => line.isClickable)!;
            board.onTapLine(first.id);
        });
        await page.waitForTimeout(200);
        await page.evaluate(() => window.__AE!.playBoard()!.resetLevel());
        await page.waitForFunction(() => window.__AE!.playBoard()!.remainingLines > 0);

        const cleared = await page.evaluate(async () => {
            const board = window.__AE!.playBoard()!;
            const step = () => {
                const options = board.linesThatCanClear;
                if (!options.length) return false;
                options.sort((a, b) => a.originLength - b.originLength);
                return board.resolveTapInstant(options[0].id) === 'cleared';
            };
            let guard = 20;
            while (board.state === 'playing' && guard-- > 0) {
                if (!step()) break;
            }
            return { state: board.state, remaining: board.remainingLines, stars: board.starsEarned };
        });
        expect(cleared.state).toBe('won');
        expect(cleared.remaining).toBe(0);
        expect(cleared.stars).toBe(3);

        await waitBoard(page, 5);
        const blocked = await page.evaluate(() => {
            const board = window.__AE!.playBoard()!;
            const before = board.hearts;
            const line = board.lines.find((entry) => entry.isClickable && !board.linesThatCanClear.includes(entry));
            if (!line) return { ok: false, before, after: before };
            board.resolveTapInstant(line.id);
            return { ok: true, before, after: board.hearts };
        });
        expect(blocked.ok).toBe(true);
        expect(blocked.after).toBe(blocked.before - 1);
    });

    test('level complete writes progress through bridge.storage.set', async ({ page }) => {
        const setLogs: string[] = [];
        page.on('console', (msg) => {
            if (msg.text().includes('[save] set ok')) setLogs.push(msg.text());
        });
        await page.goto('/game/');
        await waitReady(page);
        const before = setLogs.length;
        await page.evaluate(async () => {
            window.__AE!.progress.markCompleted(1, 3);
            await window.__AE!.progress.flush();
        });
        expect(await page.evaluate(() => window.__AE!.progress.highest)).toBe(2);
        await expect.poll(() => setLogs.length, { timeout: 5000 }).toBeGreaterThan(before);
        const localHighest = await page.evaluate(() => {
            const raw = localStorage.getItem('progress');
            return raw ? JSON.parse(raw).highest : null;
        });
        expect(localHighest).toBe(2);
    });

    test('first boot writes bridge.storage.set', async ({ page }) => {
        const setLogs: string[] = [];
        page.on('console', (msg) => {
            if (msg.text().includes('[save] set ok')) setLogs.push(msg.text());
        });
        await page.goto('/game/');
        await waitReady(page);
        await expect.poll(() => setLogs.length, { timeout: 8000 }).toBeGreaterThan(0);
    });

    test('host pause / mute and visibility update platform flags', async ({ page }) => {
        await page.goto('/game/');
        await waitReady(page);
        await page.evaluate(() => window.__AE!.setHostPaused(true));
        expect(await page.evaluate(() => window.__AE!.isHostPaused())).toBe(true);
        await page.evaluate(() => window.__AE!.setHostPaused(false));
        expect(await page.evaluate(() => window.__AE!.isHostPaused())).toBe(false);

        await page.evaluate(() => window.__AE!.setHostMuted(true));
        expect(await page.evaluate(() => window.__AE!.isHostMuted())).toBe(true);
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(await page.evaluate(() => window.__AE!.isHostPaused())).toBe(true);
        expect(await page.evaluate(() => window.__AE!.isHostMuted())).toBe(true);
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
            document.dispatchEvent(new Event('visibilitychange'));
            window.__AE!.setHostMuted(false);
            window.__AE!.setHostPaused(false);
        });
        expect(await page.evaluate(() => window.__AE!.isHostPaused())).toBe(false);
    });
});
