import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, type LevelData } from '../../../src/game/level';

const levelsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/levels');

export function catalogSize(): number {
    const index = fs.readFileSync(path.join(levelsDir, 'difficulty_index.txt'), 'utf8').trim();
    return index.length;
}

export function loadLevelFile(id: number): LevelData {
    const padded = String(id).padStart(4, '0');
    const raw = JSON.parse(fs.readFileSync(path.join(levelsDir, `level_${padded}.json`), 'utf8')) as {
        id: number;
        pieces: { id: string; points?: { x: number; y: number }[]; cells?: { row: number; col: number }[]; exitDirection?: string }[];
    };
    return parseLevel(raw);
}

export function everyLevelId(): number[] {
    const total = catalogSize();
    return Array.from({ length: total }, (_, i) => i + 1);
}

export function validateLevel(level: LevelData): string[] {
    const errors: string[] = [];
    if (!level.id || level.id < 1) errors.push('missing id');
    if (!level.pieces?.length) errors.push('no pieces');
    const ids = new Set<string>();
    const occupied = new Map<string, string>();
    for (const piece of level.pieces) {
        if (!piece.id) errors.push('piece without id');
        if (ids.has(piece.id)) errors.push(`duplicate piece ${piece.id}`);
        ids.add(piece.id);
        if (!piece.points || piece.points.length < 2) {
            errors.push(`piece ${piece.id} needs ≥2 points`);
            continue;
        }
        for (const point of piece.points) {
            if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
                errors.push(`piece ${piece.id} has non-finite point`);
            }
            const key = `${point.x.toFixed(3)},${point.y.toFixed(3)}`;
            const prior = occupied.get(key);
            if (prior && prior !== piece.id) {
                errors.push(`overlap at ${key} (${prior} vs ${piece.id})`);
            }
            occupied.set(key, piece.id);
        }
    }
    return errors;
}
