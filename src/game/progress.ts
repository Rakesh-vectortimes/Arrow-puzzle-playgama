import { totalLevels } from './level';
import { sessionIsFresh, type SessionSnapshot } from './board';
import {
    bindSaveLifecycle,
    getProgress,
    getSettings,
    load as loadSave,
    onFlush,
    save as persistSave,
    setProgressState,
    setSettingsState,
    type ProgressBlob,
} from '../platform/save';

function blob(): ProgressBlob {
    return getProgress();
}

function withProgress(mutate: (data: ProgressBlob) => void): void {
    const data = { ...blob(), stars: { ...blob().stars }, completed: [...blob().completed] };
    mutate(data);
    setProgressState(data);
    void persistSave();
}

/**
 * Load Bridge (or local) save before the first scene, then write once so QA
 * always sees a storage.set on the first session.
 */
export async function hydrateProgress(): Promise<void> {
    onFlush(() => {
        void persistSave();
    });
    bindSaveLifecycle();
    await loadSave();
}

export const progress = {
    get highest(): number {
        return blob().highest;
    },
    get soundEnabled(): boolean {
        return getSettings().sound;
    },
    set soundEnabled(value: boolean) {
        setSettingsState({ ...getSettings(), sound: value });
        void persistSave();
    },
    isUnlocked(id: number): boolean {
        return id <= blob().highest;
    },
    isCompleted(id: number): boolean {
        return blob().completed.includes(id);
    },
    starsFor(id: number): number {
        return blob().stars[String(id)] ?? 0;
    },
    get totalStars(): number {
        return Object.values(blob().stars).reduce((sum, stars) => sum + stars, 0);
    },
    continueLevelId(): number {
        const total = Math.max(1, totalLevels());
        const session = blob().session as SessionSnapshot | null;
        if (session && !sessionIsFresh(session)) {
            return Math.max(1, Math.min(total, session.levelId));
        }
        return Math.max(1, Math.min(total, blob().highest));
    },
    continueIsInProgress(): boolean {
        const id = this.continueLevelId();
        const session = blob().session as SessionSnapshot | null;
        if (!session || session.levelId !== id) return false;
        return !sessionIsFresh(session);
    },
    sessionFor(levelId: number): SessionSnapshot | null {
        const session = blob().session as SessionSnapshot | null;
        if (!session || session.levelId !== levelId) return null;
        if (sessionIsFresh(session)) return null;
        return session;
    },
    rememberLevel(levelId: number): void {
        if (blob().lastLevel === levelId) return;
        withProgress((data) => {
            data.lastLevel = levelId;
        });
    },
    saveSession(session: SessionSnapshot): void {
        if (sessionIsFresh(session)) return;
        withProgress((data) => {
            data.session = session;
            data.lastLevel = session.levelId;
        });
    },
    clearSession(): void {
        withProgress((data) => {
            data.session = null;
        });
    },
    markCompleted(id: number, stars: number): void {
        withProgress((data) => {
            if (!data.completed.includes(id)) data.completed.push(id);
            const clamped = Math.max(1, Math.min(3, stars));
            const key = String(id);
            if (clamped > (data.stars[key] ?? 0)) data.stars[key] = clamped;
            if (id >= data.highest) data.highest = id + 1;
            data.session = null;
            data.lastLevel = id + 1;
        });
    },
    resetAll(): void {
        setProgressState({
            highest: 1,
            completed: [],
            stars: {},
            session: null,
            lastLevel: null,
        });
        setSettingsState({ sound: true });
        void persistSave();
    },
    /** Await the in-flight write queue (tests / pause flush). */
    flush(): Promise<void> {
        return persistSave();
    },
};
