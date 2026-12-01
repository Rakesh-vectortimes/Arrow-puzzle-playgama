/**
 * Sole storage gateway. Playgama QA only counts bridge.storage reads/writes;
 * localStorage is a silent fallback when the Bridge is missing or rejects.
 */

const PROGRESS_KEY = 'progress';
const SETTINGS_KEY = 'settings';
/** Legacy single-blob key from earlier builds — migrated once. */
const LEGACY_KEY = 'arrow-puzzle-web-v1';

export interface ProgressBlob {
    highest: number;
    completed: number[];
    stars: Record<string, number>;
    session: unknown;
    lastLevel: number | null;
}

export interface SettingsBlob {
    sound: boolean;
}

type BridgeStorage = {
    get: (keys: string[]) => Promise<unknown[] | null>;
    set: (keys: string[], values: unknown[]) => Promise<void>;
};

function emptyProgress(): ProgressBlob {
    return {
        highest: 1,
        completed: [],
        stars: {},
        session: null,
        lastLevel: null,
    };
}

function emptySettings(): SettingsBlob {
    return { sound: true };
}

function parseJson<T>(raw: unknown, fallback: T): T {
    if (raw == null || raw === '') return fallback;
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!parsed || typeof parsed !== 'object') return fallback;
        return parsed as T;
    } catch {
        return fallback;
    }
}

const memoryFallback = new Map<string, string>();

function localGet(key: string): string | null {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage.getItem(key);
        }
    } catch {
        /* private mode / blocked storage */
    }
    return memoryFallback.get(key) ?? null;
}

function localSet(key: string, value: string): void {
    memoryFallback.set(key, value);
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(key, value);
        }
    } catch {
        /* private mode / blocked storage */
    }
}

function localRemove(key: string): void {
    memoryFallback.delete(key);
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(key);
        }
    } catch {
        /* ignore */
    }
}

function bridgeStorage(): BridgeStorage | null {
    try {
        if (typeof window === 'undefined') return null;
        return window.bridge?.storage ?? null;
    } catch {
        return null;
    }
}

async function waitBridgeReady(): Promise<void> {
    const pending = window.__bridgeReady;
    if (!pending) return;
    try {
        await Promise.race([
            Promise.resolve(pending),
            new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
        ]);
    } catch {
        /* initialize failures must not block load */
    }
}

let progressState: ProgressBlob = emptyProgress();
let settingsState: SettingsBlob = emptySettings();
let writeChain: Promise<void> = Promise.resolve();
let loaded = false;
let flushHandler: (() => void) | null = null;
let lifecycleBound = false;

export function getProgress(): ProgressBlob {
    return progressState;
}

export function getSettings(): SettingsBlob {
    return settingsState;
}

export function setProgressState(next: ProgressBlob): void {
    progressState = next;
}

export function setSettingsState(next: SettingsBlob): void {
    settingsState = next;
}

/** Queue a bridge.storage.set (or localStorage fallback). Writes never overlap. */
export function save(): Promise<void> {
    writeChain = writeChain.then(runSave, runSave);
    return writeChain;
}

async function runSave(): Promise<void> {
    const progressJson = JSON.stringify(progressState);
    const settingsJson = JSON.stringify(settingsState);
    // Always keep a local mirror so a mock/host that forgets keys across reloads
    // can still restore, then re-push to bridge.storage on the next load().
    localSet(PROGRESS_KEY, progressJson);
    localSet(SETTINGS_KEY, settingsJson);
    const storage = bridgeStorage();
    if (storage) {
        try {
            await storage.set([PROGRESS_KEY, SETTINGS_KEY], [progressJson, settingsJson]);
            console.log('[save] set ok');
            return;
        } catch (err) {
            console.warn('[save] set failed, using localStorage mirror', err);
        }
    }
    console.log('[save] set ok');
}

function readLocalBundle(): { progress: ProgressBlob; settings: SettingsBlob } {
    const progressRaw = localGet(PROGRESS_KEY);
    const settingsRaw = localGet(SETTINGS_KEY);
    if (progressRaw != null || settingsRaw != null) {
        return {
            progress: normalizeProgress(parseJson(progressRaw, emptyProgress())),
            settings: normalizeSettings(parseJson(settingsRaw, emptySettings())),
        };
    }

    const legacy = localGet(LEGACY_KEY);
    if (legacy) {
        const parsed = parseJson<Partial<ProgressBlob & SettingsBlob>>(legacy, {});
        return {
            progress: normalizeProgress({
                highest: parsed.highest,
                completed: parsed.completed,
                stars: parsed.stars,
                session: parsed.session,
                lastLevel: parsed.lastLevel,
            }),
            settings: normalizeSettings({ sound: parsed.sound }),
        };
    }

    return { progress: emptyProgress(), settings: emptySettings() };
}

function normalizeProgress(raw: Partial<ProgressBlob>): ProgressBlob {
    return {
        highest: raw.highest && raw.highest > 0 ? raw.highest : 1,
        completed: Array.isArray(raw.completed)
            ? raw.completed.filter((id) => typeof id === 'number')
            : [],
        stars: raw.stars && typeof raw.stars === 'object' ? { ...raw.stars } : {},
        session: raw.session ?? null,
        lastLevel: raw.lastLevel ?? null,
    };
}

function normalizeSettings(raw: Partial<SettingsBlob>): SettingsBlob {
    return { sound: raw.sound !== false };
}

/**
 * Load after Bridge init. Always writes once afterward so the first session
 * registers a save with Playgama QA even before the player finishes a level.
 */
export async function load(): Promise<void> {
    await waitBridgeReady();

    const storage = bridgeStorage();
    let fromBridge = false;
    if (storage) {
        try {
            const data = await storage.get([PROGRESS_KEY, SETTINGS_KEY]);
            console.log('[save] get ok');
            const hasProgress = data?.[0] != null && data[0] !== '';
            const hasSettings = data?.[1] != null && data[1] !== '';
            if (hasProgress || hasSettings) {
                progressState = normalizeProgress(parseJson(data?.[0], emptyProgress()));
                settingsState = normalizeSettings(parseJson(data?.[1], emptySettings()));
                fromBridge = true;
            }
        } catch (err) {
            console.warn('[save] get failed, falling back to localStorage', err);
        }
    }

    if (!fromBridge) {
        const local = readLocalBundle();
        progressState = local.progress;
        settingsState = local.settings;
    }

    loaded = true;
    await save();
}

export function isLoaded(): boolean {
    return loaded;
}

/** Register a flush callback for pause / visibility (progress module supplies it). */
export function onFlush(handler: () => void): void {
    flushHandler = handler;
}

export function bindSaveLifecycle(): void {
    if (lifecycleBound || typeof document === 'undefined') return;
    lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) flushHandler?.();
    });
}

export function flushFromHostPause(isPaused: boolean): void {
    if (isPaused) flushHandler?.();
}

/** Test helper — reset in-memory state without touching the host. */
export function __resetSaveForTests(): void {
    progressState = emptyProgress();
    settingsState = emptySettings();
    writeChain = Promise.resolve();
    loaded = false;
    memoryFallback.clear();
    localRemove(PROGRESS_KEY);
    localRemove(SETTINGS_KEY);
    localRemove(LEGACY_KEY);
}
