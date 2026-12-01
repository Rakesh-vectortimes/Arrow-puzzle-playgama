import { initPlatform } from './game/bridge';
import StartGame from './game/main';
import { hydrateProgress } from './game/progress';

void (async () => {
    await initPlatform();
    try {
        // Must finish load (and the first save) before Boot → Home so the menu
        // shows the restored continue level, not a stale Level 1.
        await Promise.race([
            hydrateProgress(),
            new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
        ]);
    } catch {
        /* Restricted storage must not block startup. */
    }
    StartGame('game-container');
})();
