import { AUTO, Game, Scale } from 'phaser';
import { isPlatformMuted, isPlatformPaused, setPlatformMuted, setPlatformPaused } from './audio';
import { progress } from './progress';
import { fitGame, pixelRatio } from './screen';
import { Boot } from './scenes/Boot';
import { HomeScene } from './scenes/HomeScene';
import { LevelsScene } from './scenes/LevelsScene';
import { PlayScene } from './scenes/PlayScene';

const ratio = pixelRatio();

const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    parent: 'game-container',
    backgroundColor: '#f4f7fb',
    banner: false,
    scale: {
        // Manual HiDPI fit in screen.ts — never letterbox/center a smaller canvas.
        mode: Scale.NONE,
        autoCenter: Scale.NO_CENTER,
        width: Math.max(1, Math.round(window.innerWidth * ratio)),
        height: Math.max(1, Math.round(window.innerHeight * ratio)),
        expandParent: false,
    },
    scene: [Boot, HomeScene, LevelsScene, PlayScene],
    input: {
        activePointers: 3,
    },
    render: {
        // Textures (the UI labels) stay on nearest filtering so type stays crisp.
        // antialiasGL keeps the arrow strokes smooth.
        antialias: false,
        antialiasGL: true,
        roundPixels: true,
        powerPreference: 'high-performance',
    },
};

const StartGame = (parent: string) => {
    const game = new Game({ ...config, parent });
    const fit = () => fitGame(game);
    window.__AE = {
        game,
        scene: (key: string) => game.scene.getScene(key),
        startPlay(levelId: number) {
            for (const key of ['Home', 'Levels', 'Play']) {
                if (game.scene.isActive(key) || game.scene.isSleeping(key)) game.scene.stop(key);
            }
            game.scene.start('Play', { levelId, from: 'home' });
        },
        startLevels() {
            for (const key of ['Home', 'Levels', 'Play']) {
                if (game.scene.isActive(key) || game.scene.isSleeping(key)) game.scene.stop(key);
            }
            game.scene.start('Levels');
        },
        playBoard() {
            const play = game.scene.getScene('Play') as PlayScene | null;
            return play?.getBoard() ?? null;
        },
        setHostPaused: setPlatformPaused,
        setHostMuted: setPlatformMuted,
        isHostPaused: isPlatformPaused,
        isHostMuted: isPlatformMuted,
        progress,
    };
    // Defer first fit until the canvas exists; mock Bridge can race Game construction.
    requestAnimationFrame(() => {
        fit();
        game.scale.on('resize', fit);
        window.addEventListener('resize', fit);
        window.addEventListener('orientationchange', fit);
        window.visualViewport?.addEventListener('resize', fit);
        const parentEl = document.getElementById(parent);
        if (parentEl && typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(() => fit());
            observer.observe(parentEl);
        }
    });
    return game;
};

declare global {
    interface Window {
        __AE?: {
            game: Game;
            scene: (key: string) => Phaser.Scene | null;
            startPlay: (levelId: number) => void;
            startLevels: () => void;
            playBoard: () => import('./board').BoardController | null;
            setHostPaused: (paused: boolean) => void;
            setHostMuted: (muted: boolean) => void;
            isHostPaused: () => boolean;
            isHostMuted: () => boolean;
            progress: typeof progress;
        };
    }
}

export default StartGame;
