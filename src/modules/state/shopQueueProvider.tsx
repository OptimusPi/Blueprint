import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MAX_SHOP_QUEUE_DEPTH, continueShopQueue } from "../ImmolateWrapper";
import { useCardStore, useShopWindow } from "./store.ts";
import { useSeedResultsContainer } from "./analysisResultProvider.tsx";
import { useSeedOptionsContainer } from "./optionsProvider.tsx";
import type { StreamCursor } from "../ImmolateWrapper";

export interface ShopQueueContextValue {
    /** The selected ante's shop queue, read on past Search Depth when the window needs it. */
    queue: Array<any>;
    /** How many cards are available at the current depth. */
    total: number;
    /** A long read is in flight. */
    loading: boolean;
    /** The cards on screen run past Search Depth, so those are not searchable. */
    isDeep: boolean;
    /** Cards rendered past the window's own size, added as the carousel is scrolled to its end. */
    scrollExtra: number;
    /** Render `count` more cards after the window, for infinite scroll. */
    loadMore: (count: number) => void;
}

const EMPTY: ShopQueueContextValue = {
    queue: [],
    total: 0,
    loading: false,
    isDeep: false,
    scrollExtra: 0,
    loadMore: () => { },
};

export const ShopQueueContext = createContext<ShopQueueContextValue>(EMPTY);

export function useShopQueue() {
    return useContext(ShopQueueContext);
}

/** Cards read on past an ante's base queue, and where the stream stands after them. */
interface Continuation {
    cards: Array<any>;
    cursor: StreamCursor;
}

// Keyed on the analysis's own cursor, so a fresh analysis (a buy, a new seed)
// drops what was read on from the old one, while switching antes keeps it.
const continuations = new WeakMap<StreamCursor, Continuation>();

// Read on in pages at least this big, so small window moves reuse one read.
const CHUNK = 50;

/**
 * Owns the shop queue for the selected ante. The analysis only generates
 * `Search Depth` cards per ante, and saves where every stream stands after them.
 * Past that, the queue is read on from the saved state instead of re-running the
 * engine from card 0, so a page costs the same at any depth and the carousel can
 * scroll without end. Lives in a provider so the window controls (settings panel)
 * and the carousel (main view) share one source.
 */
export function ShopQueueProvider({ children }: { children: React.ReactNode }) {
    const seedResults = useSeedResultsContainer();
    const options = useSeedOptionsContainer();
    const deckCards = useCardStore(state => state.deckState.cards);
    const selectedAnte = useCardStore(state => state.applicationState.selectedAnte);
    const { offset: windowOffset, size: windowSize } = useShopWindow();

    const baseQueue = seedResults?.antes?.[selectedAnte]?.queue ?? EMPTY.queue;
    const baseCursor = seedResults?.antes?.[selectedAnte]?.shopCursor;

    // Infinite scroll grows the rendered slice past the window. The growth is
    // tied to the window it was made in, so moving the window or switching ante
    // starts the slice over at the window's own size. It is derived rather than
    // reset in an effect, so a page asked for in the same render as a window
    // change is not wiped out by the reset.
    const windowKey = `${selectedAnte}:${windowOffset}:${windowSize}`;
    const [growth, setGrowth] = useState<{ key: string; extra: number }>({ key: windowKey, extra: 0 });
    const scrollExtra = growth.key === windowKey ? growth.extra : 0;
    const loadMore = useCallback((count: number) => {
        const add = Math.max(1, Math.floor(count) || 1);
        setGrowth(prev => ({ key: windowKey, extra: (prev.key === windowKey ? prev.extra : 0) + add }));
    }, [windowKey]);

    // A jump is bounded by the backstop; scrolling reads on without one.
    const requiredDepth = Math.min(windowOffset + windowSize, MAX_SHOP_QUEUE_DEPTH) + scrollExtra;

    const [continuation, setContinuation] = useState<Continuation | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!baseCursor) {
            setContinuation(null);
            setLoading(false);
            return;
        }
        const saved = continuations.get(baseCursor) ?? null;
        setContinuation(saved);
        const have = baseQueue.length + (saved?.cards.length ?? 0);
        if (requiredDepth <= have) {
            setLoading(false);
            return;
        }
        const count = Math.max(CHUNK, requiredDepth - have);
        const read = () => {
            const next = continueShopQueue(saved?.cursor ?? baseCursor, count, { ...options, customDeck: deckCards });
            const merged: Continuation = { cards: [...(saved?.cards ?? []), ...next.cards], cursor: next.cursor };
            continuations.set(baseCursor, merged);
            return merged;
        };
        // A few pages take milliseconds, so read them in place; a long jump
        // yields a frame first so the loading state paints.
        if (count <= CHUNK * 4) {
            try {
                setContinuation(read());
            } catch (e) {
                console.error("Failed to read on the shop queue:", e);
            }
            setLoading(false);
            return;
        }
        let cancelled = false;
        setLoading(true);
        const timer = setTimeout(() => {
            if (cancelled) return;
            try {
                const merged = read();
                if (!cancelled) setContinuation(merged);
            } catch (e) {
                console.error("Failed to read on the shop queue:", e);
            } finally {
                if (!cancelled) setLoading(false);
            }
        }, 0);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [baseCursor, baseQueue.length, requiredDepth, options, deckCards]);

    const queue = useMemo(() => {
        // Ignore a continuation left over from another ante or an older analysis.
        if (!continuation || !baseCursor || continuations.get(baseCursor) !== continuation) return baseQueue;
        return [...baseQueue, ...continuation.cards];
    }, [baseQueue, baseCursor, continuation]);

    const isDeep = queue.length > baseQueue.length && requiredDepth > baseQueue.length;

    return (
        <ShopQueueContext.Provider value={{ queue, total: queue.length, loading, isDeep, scrollExtra, loadMore }}>
            {children}
        </ShopQueueContext.Provider>
    )
}
