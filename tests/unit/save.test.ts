import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    __resetSaveForTests,
    getProgress,
    getSettings,
    load,
    save,
    setProgressState,
} from '../../src/platform/save';
import { hydrateProgress, progress } from '../../src/game/progress';

type MockStorage = {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
};

function ensureWindow(): void {
    if (typeof (globalThis as { window?: Window }).window === 'undefined') {
        (globalThis as { window: Window }).window = globalThis as unknown as Window;
    }
}

function installBridge(storage?: MockStorage | null): MockStorage {
    ensureWindow();
    const mock: MockStorage = storage ?? {
        get: vi.fn(async () => [null, null]),
        set: vi.fn(async () => undefined),
    };
    window.bridge = {
        initialize: () => undefined,
        platform: {
            id: 'test',
            sendMessage: () => undefined,
            on: () => undefined,
        },
        storage: mock,
    };
    window.__bridgeReady = Promise.resolve();
    return mock;
}

function clearLocal(): void {
    ensureWindow();
    const store = new Map<string, string>();
    const local = {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
            store.set(key, String(value));
        },
        removeItem: (key: string) => {
            store.delete(key);
        },
        clear: () => store.clear(),
        key: () => null,
        length: 0,
    };
    Object.defineProperty(window, 'localStorage', {
        configurable: true,
        value: local,
    });
}

describe('platform save', () => {
    beforeEach(() => {
        __resetSaveForTests();
        clearLocal();
        delete window.bridge;
        delete window.__bridgeReady;
    });

    afterEach(() => {
        __resetSaveForTests();
        clearLocal();
        delete window.bridge;
        delete window.__bridgeReady;
        vi.restoreAllMocks();
    });

    it('saves through bridge.storage.set with progress and settings keys', async () => {
        const storage = installBridge();
        await load();
        expect(storage.get).toHaveBeenCalledWith(['progress', 'settings']);
        expect(storage.set).toHaveBeenCalled();
        const [keys, values] = storage.set.mock.calls.at(-1)!;
        expect(keys).toEqual(['progress', 'settings']);
        expect(typeof values[0]).toBe('string');
        expect(typeof values[1]).toBe('string');
        JSON.parse(values[0] as string);
        JSON.parse(values[1] as string);
    });

    it('load restores progress after a prior save', async () => {
        const storage = installBridge({
            get: vi.fn(async () => [
                JSON.stringify({
                    highest: 4,
                    completed: [1, 2, 3],
                    stars: { '1': 3, '2': 2, '3': 1 },
                    session: null,
                    lastLevel: 4,
                }),
                JSON.stringify({ sound: false }),
            ]),
            set: vi.fn(async () => undefined),
        });
        await hydrateProgress();
        expect(progress.highest).toBe(4);
        expect(progress.soundEnabled).toBe(false);
        expect(progress.starsFor(2)).toBe(2);
        expect(storage.set).toHaveBeenCalled();
    });

    it('falls back to localStorage when bridge is missing', async () => {
        localStorage.setItem(
            'progress',
            JSON.stringify({
                highest: 5,
                completed: [1],
                stars: { '1': 3 },
                session: null,
                lastLevel: 2,
            }),
        );
        localStorage.setItem('settings', JSON.stringify({ sound: true }));
        await load();
        expect(getProgress().highest).toBe(5);
        expect(getSettings().sound).toBe(true);
        expect(localStorage.getItem('progress')).toBeTruthy();
    });

    it('corrupt JSON yields defaults', async () => {
        installBridge({
            get: vi.fn(async () => ['{not-json', '%%%']),
            set: vi.fn(async () => undefined),
        });
        await load();
        expect(getProgress().highest).toBe(1);
        expect(getSettings().sound).toBe(true);
    });

    it('queues overlapping saves so set is never concurrent', async () => {
        let inflight = 0;
        let maxInflight = 0;
        const storage = installBridge({
            get: vi.fn(async () => [null, null]),
            set: vi.fn(async () => {
                inflight += 1;
                maxInflight = Math.max(maxInflight, inflight);
                await new Promise((r) => setTimeout(r, 20));
                inflight -= 1;
            }),
        });
        await load();
        setProgressState({ ...getProgress(), highest: 2 });
        const a = save();
        setProgressState({ ...getProgress(), highest: 3 });
        const b = save();
        await Promise.all([a, b]);
        expect(maxInflight).toBe(1);
        expect(storage.set.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('markCompleted and resetAll persist through bridge.storage.set', async () => {
        const storage = installBridge();
        await hydrateProgress();
        storage.set.mockClear();
        progress.markCompleted(1, 3);
        await progress.flush();
        expect(storage.set).toHaveBeenCalled();
        expect(progress.highest).toBe(2);
        storage.set.mockClear();
        progress.resetAll();
        await progress.flush();
        expect(progress.highest).toBe(1);
        expect(storage.set).toHaveBeenCalled();
    });
});
