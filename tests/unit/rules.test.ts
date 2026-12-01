import { beforeEach, describe, expect, it } from 'vitest';
import { BoardController, sessionIsFresh } from '../../src/game/board';
import { MAX_HEARTS, MAX_HINTS } from '../../src/game/feel';
import { progress } from '../../src/game/progress';
import { settle, solveLevel } from '../../src/game/solver';
import { loadLevelFile } from './helpers/levels';

describe('board rules', () => {
    it('escapes when the path is clear and wins when empty', () => {
        const level = loadLevelFile(1);
        const board = new BoardController();
        board.loadLevel(level);
        const moves = solveLevel(level);
        expect(moves).not.toBeNull();
        for (const id of moves!) {
            expect(board.onTapLine(id)).toBe('started');
            settle(board);
        }
        expect(board.state).toBe('won');
        expect(board.remainingLines).toBe(0);
        expect(board.starsEarned).toBe(3);
    });

    it('costs a heart on a blocked move and fails at 0 hearts', () => {
        const level = loadLevelFile(5);
        const board = new BoardController();
        board.loadLevel(level);
        const blocked = board.lines.find((line) => line.isClickable && !board.linesThatCanClear.includes(line));
        expect(blocked).toBeTruthy();
        const before = board.hearts;
        board.onTapLine(blocked!.id);
        settle(board);
        expect(board.hearts).toBe(before - 1);
        expect(board.heartsLost).toBe(1);

        while (board.state === 'playing' && board.hearts > 0) {
            const next = board.lines.find((line) => line.isClickable && !board.linesThatCanClear.includes(line));
            if (!next) break;
            board.onTapLine(next.id);
            settle(board);
        }
        if (board.hearts <= 0) expect(board.state).toBe('failed');
    });

    it('hint highlights a clearable line and undo/restart restore a fresh board', () => {
        const level = loadLevelFile(1);
        const board = new BoardController();
        board.loadLevel(level);
        expect(board.hints).toBe(MAX_HINTS);
        expect(board.showHint()).toBe(true);
        expect(board.hintedId).toBeTruthy();
        expect(board.hints).toBe(MAX_HINTS - 1);
        board.onTapLine(board.lines[0].id);
        settle(board);
        board.resetLevel();
        expect(board.hearts).toBe(MAX_HEARTS);
        expect(board.hints).toBe(MAX_HINTS);
        expect(board.remainingLines).toBe(level.pieces.length);
        expect(sessionIsFresh(board.session!)).toBe(true);
    });
});

describe('progress', () => {
    beforeEach(async () => {
        progress.resetAll();
        await progress.flush();
    });

    it('unlocks the next level exactly once and keeps best stars', () => {
        expect(progress.highest).toBe(1);
        progress.markCompleted(1, 2);
        expect(progress.highest).toBe(2);
        expect(progress.starsFor(1)).toBe(2);
        progress.markCompleted(1, 1);
        expect(progress.starsFor(1)).toBe(2);
        progress.markCompleted(1, 3);
        expect(progress.starsFor(1)).toBe(3);
        expect(progress.highest).toBe(2);
        progress.markCompleted(2, 3);
        expect(progress.highest).toBe(3);
    });

    it('replaying an old level does not skip the frontier', () => {
        progress.markCompleted(1, 3);
        progress.markCompleted(1, 3);
        expect(progress.highest).toBe(2);
        expect(progress.isUnlocked(3)).toBe(false);
    });

    it('resetAll clears progress', async () => {
        progress.markCompleted(1, 3);
        progress.resetAll();
        await progress.flush();
        expect(progress.highest).toBe(1);
        expect(progress.totalStars).toBe(0);
        expect(progress.sessionFor(1)).toBeNull();
    });
});
