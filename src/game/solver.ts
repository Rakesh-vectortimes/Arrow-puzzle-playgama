import { canClearWithoutCollision } from './arrowLine';
import { BoardController } from './board';
import type { LevelData } from './level';

/** Drain animations until the board is idle or the round ends. */
export function settle(controller: BoardController, maxSeconds = 3): void {
    const step = 1 / 30;
    const maxSteps = Math.ceil(maxSeconds / step);
    for (let i = 0; i < maxSteps; i++) {
        if (controller.state !== 'playing') return;
        if (!controller.isBusy && !controller.hasMovingLines) return;
        controller.tick(step);
        controller.updateTimers(step);
    }
}

/**
 * Winning move order (line ids). Clearing an unblocked arrow never blocks a
 * later escape, so a greedy pass is enough for these levels.
 */
export function solveLevel(level: LevelData): string[] | null {
    const controller = new BoardController();
    controller.loadLevel(level);
    const path: string[] = [];
    const maxMoves = Math.max(8, level.pieces.length * 2);

    for (let i = 0; i < maxMoves && controller.state === 'playing'; i++) {
        const candidates = controller.lines
            .filter((line) => line.isClickable)
            .sort((a, b) => a.originLength - b.originLength);
        const next = candidates.find((line) => canClearWithoutCollision(line, controller.lines));
        if (!next) return null;
        if (controller.resolveTapInstant(next.id) !== 'cleared') return null;
        path.push(next.id);
    }

    return controller.state === 'won' ? path : null;
}
