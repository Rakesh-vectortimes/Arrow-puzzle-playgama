import { CANVAS, WEBGL, type GameObjects } from 'phaser';

type Maskable = GameObjects.GameObject & {
    setMask?: (mask: unknown) => unknown;
    clearMask?: (destroyMask?: boolean) => unknown;
    enableFilters?: () => { filters: { external: { addMask: (mask: GameObjects.GameObject) => unknown; list?: unknown[] }; clearAll?: () => void; removeAll?: () => void } };
    filters?: { external: { addMask: (mask: GameObjects.GameObject) => unknown; list?: unknown[]; removeAll?: () => void }; clearAll?: () => void } | null;
};

/** Clip a display object with a Graphics mask in both WebGL (filter) and Canvas (geometry). */
export function applyClipMask(
    rendererType: number,
    target: Maskable,
    maskGraphics: GameObjects.Graphics,
): void {
    clearClipMask(target);
    if (rendererType === WEBGL) {
        const enabled = target.enableFilters?.() ?? target;
        enabled.filters?.external.addMask(maskGraphics);
        return;
    }
    if (rendererType === CANVAS || typeof target.setMask === 'function') {
        target.setMask?.(maskGraphics.createGeometryMask());
    }
}

export function clearClipMask(target: Maskable | undefined): void {
    if (!target) return;
    try {
        const filters = target.filters;
        if (filters) {
            filters.external?.removeAll?.();
            filters.clearAll?.();
        }
    } catch {
        /* Filters may be unavailable on Canvas. */
    }
    try {
        target.clearMask?.(true);
    } catch {
        /* Geometry masks are Canvas-only in Phaser 4. */
    }
}
