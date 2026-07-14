export type InputExclusionRelease = () => void;

/**
 * Единый реестр DOM-корней, которые владеют своим вводом и не должны
 * одновременно запускать gameplay/camera input.
 */
export class InputExclusionRegistry {
    private readonly _rootRefs = new Map<HTMLElement, number>();

    register(root: HTMLElement | null | undefined): InputExclusionRelease {
        if (!root) return () => undefined;

        this._rootRefs.set(root, (this._rootRefs.get(root) ?? 0) + 1);
        let released = false;

        return () => {
            if (released) return;
            released = true;

            const refs = this._rootRefs.get(root) ?? 0;
            if (refs <= 1) {
                this._rootRefs.delete(root);
            } else {
                this._rootRefs.set(root, refs - 1);
            }
        };
    }

    contains(target: EventTarget | null | undefined) {
        if (typeof Node === "undefined" || !(target instanceof Node)) return false;

        for (const root of this._rootRefs.keys()) {
            if (root === target || root.contains(target)) return true;
        }
        return false;
    }

    containsEvent(event: Event | null | undefined) {
        if (!event) return false;

        const path = typeof event.composedPath === "function"
            ? event.composedPath()
            : [];
        if (path.length > 0) {
            for (const entry of path) {
                if (this.contains(entry)) return true;
            }
            return false;
        }

        return this.contains(event.target);
    }

    get size() {
        return this._rootRefs.size;
    }
}

export const inputExclusionRegistry = new InputExclusionRegistry();

export default inputExclusionRegistry;
