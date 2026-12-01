import { describe, expect, it } from 'vitest';
import { solveLevel } from '../../src/game/solver';
import { catalogSize, everyLevelId, loadLevelFile, validateLevel } from './helpers/levels';

describe('level catalog', () => {
    it('has a difficulty index matching level files', () => {
        const total = catalogSize();
        expect(total).toBeGreaterThan(0);
        expect(everyLevelId()).toHaveLength(total);
    });

    it('validates every level schema', () => {
        const failures: string[] = [];
        for (const id of everyLevelId()) {
            const level = loadLevelFile(id);
            expect(level.id).toBe(id);
            const errors = validateLevel(level);
            if (errors.length) failures.push(`level ${id}: ${errors.join('; ')}`);
        }
        expect(failures).toEqual([]);
    });

    it('solves every level', () => {
        const unsolvable: number[] = [];
        const t0 = Date.now();
        for (const id of everyLevelId()) {
            const started = Date.now();
            const moves = solveLevel(loadLevelFile(id));
            const ms = Date.now() - started;
            if (ms > 250) {
                console.log(`slow level ${id}: ${ms}ms`);
            }
            if (!moves || moves.length === 0) unsolvable.push(id);
            if (id % 50 === 0) console.log(`solved through ${id} in ${Date.now() - t0}ms`);
        }
        console.log(`solve-all ${Date.now() - t0}ms, unsolvable=${unsolvable.length}`);
        expect(unsolvable, `unsolvable levels: ${unsolvable.join(', ')}`).toEqual([]);
    });
});
