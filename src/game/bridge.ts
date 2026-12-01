import { setPlatformMuted, setPlatformPaused } from './audio';
import { flushFromHostPause } from '../platform/save';

const INIT_TIMEOUT_MS = 3000;

interface PlaygamaBridge {
    initialize: () => Promise<void> | void;
    isInitialized?: boolean;
    EVENT_NAME?: {
        PAUSE_STATE_CHANGED?: string;
        AUDIO_STATE_CHANGED?: string;
    };
    platform?: {
        id?: string;
        sendMessage: (name: string, data?: object) => Promise<unknown> | void;
        isAudioEnabled?: boolean;
        isPaused?: boolean;
        language?: string;
        on: (event: string, cb: (value: boolean) => void) => void;
    };
    storage?: {
        get: (keys: string[]) => Promise<unknown[] | null>;
        set: (keys: string[], values: unknown[]) => Promise<void>;
    };
    advertisement?: {
        showInterstitial?: (placement?: string) => Promise<unknown> | void;
    };
}

declare global {
    interface Window {
        bridge?: PlaygamaBridge;
        __gameReadySent?: boolean;
        __bridgeReady?: Promise<unknown>;
    }
}

let ready = false;

/** Platform language. The game stays English; this is read so the host can see we asked. */
export let platformLanguage = 'en';

function settle<T>(value: T | Promise<T> | void): void {
    if (value && typeof (value as Promise<T>).then === 'function') {
        void (value as Promise<T>).catch(() => {
            /* A rejected host call should not break the puzzle. */
        });
    }
}

function wire(bridge: PlaygamaBridge): void {
    const platform = bridge.platform;
    if (platform) {
        platformLanguage = platform.language || 'en';
        if (platform.isAudioEnabled === false) setPlatformMuted(true);
        if (platform.isPaused) setPlatformPaused(true);
        const pauseEvent = bridge.EVENT_NAME?.PAUSE_STATE_CHANGED ?? 'pause_state_changed';
        const audioEvent = bridge.EVENT_NAME?.AUDIO_STATE_CHANGED ?? 'audio_state_changed';
        platform.on(pauseEvent, (isPaused) => {
            const paused = Boolean(isPaused);
            setPlatformPaused(paused);
            flushFromHostPause(paused);
        });
        platform.on(audioEvent, (isEnabled) => setPlatformMuted(!isEnabled));
    }
}

/** Send game_ready once. Safe to call again from scenes. */
export function announceReady(): void {
    document.getElementById('boot')?.remove();
    if (window.__gameReadySent) return;
    try {
        window.bridge!.platform!.sendMessage('game_ready');
        console.log('[bridge] game_ready sent', window.bridge!.platform!.id);
        window.__gameReadySent = true;
    } catch (err) {
        console.warn('[bridge] game_ready failed', err);
    }
}

/** Wait for inline (or local) Bridge init, then wire pause / audio. */
export async function initPlatform(): Promise<void> {
    const bridge = window.bridge;
    if (!bridge) {
        console.error('[bridge] SDK missing');
        return;
    }

    // Prefer the inline index.html initialize() so we don't race a second call.
    const pending = window.__bridgeReady
        ? Promise.resolve(window.__bridgeReady)
        : Promise.resolve(bridge.initialize()).catch((err) => {
            console.warn('[bridge] initialize failed', err);
        });

    const initDone = pending.then(() => {
        ready = true;
        announceReady();
        wire(bridge);
    });

    await Promise.race([
        initDone,
        new Promise<void>((resolve) => window.setTimeout(resolve, INIT_TIMEOUT_MS)),
    ]);

    // If the race timed out before initialize settled, still wire what we can.
    if (!ready) {
        ready = true;
        wire(bridge);
    }
}

export function sendMessage(name: string, data?: Record<string, string>): void {
    const platform = window.bridge?.platform;
    if (!ready || !platform) return;
    try {
        settle(platform.sendMessage(name, data));
    } catch {
        /* The host may reject unknown messages. */
    }
}

export function showInterstitial(placement: string): void {
    const show = window.bridge?.advertisement?.showInterstitial;
    if (!ready || !show) return;
    try {
        settle(show(placement));
    } catch {
        /* Ads are optional. The result card still shows. */
    }
}
